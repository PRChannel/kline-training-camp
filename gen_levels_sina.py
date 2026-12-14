#!/usr/bin/env python3
"""
K线训练营 · 关卡生成器（新浪源 / 全市场）

从 cache_sina/ 读取全市场前复权日 K，随机切出训练片段，写成 data.js。
每关 = 60 根背景 K 线 + 90 根待预测 K 线（可分 3 段各 30 天推进）。

数据来源由 fetch_sina.py 负责，本脚本只做切片，不再联网。

用法:
    .venv/bin/python gen_levels_sina.py [每只关卡数] [--per=1]
"""
import glob
import json
import os
import random
import sys
from datetime import datetime

CACHE = "cache_sina"
PRE, TRAIN = 60, 90          # 背景 K 线数 / 待预测 K 线数上限
SEG = 30                     # 每段推进天数
MIN_PRICE = 2.0              # 剔除低价股（复权后价格会变低，阈值放宽）
MAX_JUMP = 0.21              # 相邻交易日收盘涨跌幅上限（剔除异常跳空）
MAX_GAP_DAYS = 15            # 相邻交易日间隔上限，超过说明数据有缺口
STALE = "2026-11-01"         # 最新数据早于此日视为退市/长期停牌
CHUNK = 100                 # 每个分片的关卡数


def clean(bars):
    """转成 (日期, [o,c,h,l,v])，剔除低价与异常数据"""
    out = []
    for b in bars:
        try:
            day = b[0]
            o, c, h, l, v = (float(b[1]), float(b[2]), float(b[3]),
                             float(b[4]), float(b[5]))
        except (ValueError, IndexError):
            continue
        if min(o, c, h, l) < MIN_PRICE or v <= 0:
            continue
        out.append((day, [round(o, 2), round(c, 2), round(h, 2), round(l, 2), int(v)]))
    return out


def valid(seg):
    """片段合法性：日期连续、价格无异常跳空、训练段有波动"""
    for i in range(1, len(seg)):
        prev, cur = seg[i - 1][1][1], seg[i][1][1]
        if prev <= 0 or abs(cur / prev - 1) > MAX_JUMP:
            return False
        d0 = datetime.strptime(seg[i - 1][0], "%Y-%m-%d")
        d1 = datetime.strptime(seg[i][0], "%Y-%m-%d")
        if (d1 - d0).days > MAX_GAP_DAYS:
            return False
    closes = [b[1][1] for b in seg[PRE:]]
    return (max(closes) - min(closes)) / min(closes) > 0.03


def slice_levels(data, want, rng):
    """从一只票里切出不重叠的关卡片段"""
    n = PRE + TRAIN
    if len(data) < n:
        return []
    tries, out, used = 0, [], []
    while len(out) < want and tries < want * 40:
        tries += 1
        s = rng.randint(0, len(data) - n)
        if any(abs(s - u) < n for u in used):
            continue
        seg = data[s:s + n]
        if valid(seg):
            used.append(s)
            out.append(seg)
    return out


def main():
    per = 1
    for a in sys.argv[1:]:
        if a.startswith("--per="):
            per = int(a.split("=")[1])
    rng = random.Random(20261214)

    files = sorted(glob.glob(os.path.join(CACHE, "*.json")))
    if not files:
        print(f"{CACHE}/ 是空的，先跑 fetch_sina.py")
        sys.exit(1)
    print(f"读取 {len(files)} 只股票（每只目标 {per} 关）...")

    levels, ok, skip_st, skip_stale, skip_short = [], 0, 0, 0, 0
    boards = {}
    for i, path in enumerate(files, 1):
        try:
            with open(path, encoding="utf-8") as f:
                payload = json.load(f)
        except Exception:
            continue
        code, name = payload["code"], payload["name"]
        if name and "ST" in name.upper():
            skip_st += 1
            continue
        if payload["bars"][-1][0] < STALE:
            skip_stale += 1
            continue
        data = clean(payload["bars"])
        if len(data) < PRE + TRAIN:
            skip_short += 1
            continue
        segs = slice_levels(data, per, rng)
        if not segs:
            skip_short += 1
            continue
        for seg in segs:
            levels.append({
                "c": code, "n": name,
                "d0": seg[0][0],
                "s": seg[PRE - 1][0],
                "e": [seg[PRE + k - 1][0] for k in (SEG, SEG * 2, SEG * 3)],
                "b": [x[1] for x in seg],
            })
        ok += 1
        boards[code[:2]] = boards.get(code[:2], 0) + 1
        if i % 500 == 0:
            print(f"  ... {i}/{len(files)}  已得 {len(levels)} 关")

    if not levels:
        print("\n没有生成任何关卡，检查 cache_sina/ 数据。")
        sys.exit(1)

    rng.shuffle(levels)

    gains = sorted(round((lv["b"][PRE + SEG - 1][1] / lv["b"][PRE - 1][1] - 1) * 100, 2)
                   for lv in levels)

    # 分片输出：data.js 只放索引（股票名/日期），K线拆成 chunks/cN.js 按需加载。
    # 全市场 5000+ 关单文件 25MB，手机网络下首屏要几十秒，必须拆。
    os.makedirs("chunks", exist_ok=True)
    for old in glob.glob("chunks/*.js"):
        os.remove(old)

    meta, chunks = [], []
    for ci in range(0, len(levels), CHUNK):
        part = levels[ci:ci + CHUNK]
        fname = f"c{ci // CHUNK}.js"
        with open(os.path.join("chunks", fname), "w", encoding="utf-8") as f:
            f.write("window.KCHUNK(")
            json.dump([[lv["b"] for lv in part]], f, separators=(",", ":"))
            f.write(");\n")
        chunks.append({"f": fname, "n": len(part), "o": ci})
        for lv in part:
            meta.append({"c": lv["c"], "n": lv["n"], "d0": lv["d0"],
                         "s": lv["s"], "e": lv["e"]})

    payload = {"pre": PRE, "train": TRAIN, "chunks": chunks,
               "meta": meta, "gains": gains}
    with open("data.js", "w", encoding="utf-8") as f:
        f.write("window.KDATA=")
        json.dump(payload, f, separators=(",", ":"))
        f.write(";\n")

    size = os.path.getsize("data.js") / 1024
    csize = sum(os.path.getsize(p) for p in glob.glob("chunks/*.js")) / 1024 / 1024
    up = sum(1 for g in gains if g > 0)
    print(f"\n成功 {ok} 只，生成 {len(levels)} 关")
    print(f"板块分布: {dict(sorted(boards.items(), key=lambda x: -x[1]))}")
    print(f"跳过: ST股 {skip_st} | 退市/停牌 {skip_stale} | 数据不足 {skip_short}")
    print(f"首段(30天)涨幅: 上涨 {up} 关 / 下跌 {len(gains) - up} 关 "
          f"(中位数 {gains[len(gains)//2]:+.1f}%)")
    print(f"data.js 索引 {size:.0f} KB（首屏加载）")
    print(f"chunks/ {len(chunks)} 片共 {csize:.1f} MB（按需加载，每片约 "
          f"{csize / len(chunks) * 1024:.0f} KB）")


if __name__ == "__main__":
    main()
