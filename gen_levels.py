#!/usr/bin/env python3
"""
K线训练营 · 关卡生成器

从真实 A 股前复权日 K 数据中随机切出片段，生成训练关卡。
每关 = 60 根背景 K 线 + 30 根待预测 K 线。

数据源：腾讯前复权日 K 接口（按年份分段拉取，串行限速）。
原始数据缓存在 cache/ 目录，改参数重新切片时不需要再联网。

用法:
    .venv/bin/python gen_levels.py [关卡数] [--refetch]
"""
import json
import os
import random
import sys
import time
from datetime import datetime

import requests

API = "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get"
QT = "https://qt.gtimg.cn/q="
HEADERS = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"}
CACHE = "cache"

# 覆盖不同板块、不同股性：大盘蓝筹 / 成长白马 / 周期 / 科技 / 中小盘
POOL = [
    # 沪市主板
    "sh600519", "sh600036", "sh600900", "sh601318", "sh600276",
    "sh601899", "sh600030", "sh600887", "sh601012", "sh600309",
    "sh600588", "sh600438", "sh601688", "sh600585", "sh601766",
    # 深市主板
    "sz000001", "sz000858", "sz002594", "sz000333", "sz002415",
    "sz000651", "sz002475", "sz002230", "sz000725", "sz002714",
    # 创业板
    "sz300750", "sz300059", "sz300760", "sz300124", "sz300502",
    "sz300274", "sz300142", "sz300015", "sz300496", "sz300661",
    # 科创板
    "sh688981", "sh688111", "sh688012", "sh688036",
    # 中小盘 / 题材
    "sz002049", "sz300223", "sz002371", "sh603259", "sz300347",
    "sh603501", "sz002812", "sh688599", "sz300782", "sh600745",
]

YEARS = range(2016, 2027)
PRE, TRAIN = 60, 90          # 背景 K 线数 / 待预测 K 线数上限（可分 3 段各 30 天推进）
MIN_PRICE = 3.0              # 剔除低价股（退市/仙股风险）
MAX_JUMP = 0.21              # 相邻交易日收盘涨跌幅上限（剔除异常跳空）


def fetch_year(code, year, retries=3):
    """拉取某只股票某一年的前复权日 K，返回 [[日期,o,c,h,l,v], ...]"""
    params = {"param": f"{code},day,{year}-01-01,{year}-12-31,320,qfq"}
    for i in range(retries):
        try:
            r = requests.get(API, params=params, headers=HEADERS, timeout=25)
            if r.status_code != 200:
                time.sleep(2 * (i + 1))
                continue
            d = r.json().get("data")
            if not isinstance(d, dict):
                return []
            bars = d.get(code, {}).get("qfqday") or d.get(code, {}).get("day") or []
            return [[b[0], b[1], b[2], b[3], b[4], b[5]] for b in bars]
        except Exception:
            time.sleep(2 * (i + 1))
    return []


def fetch_name(code):
    try:
        r = requests.get(QT + code, headers=HEADERS, timeout=15)
        r.encoding = "gbk"
        return r.text.split("~")[1] if "~" in r.text else None
    except Exception:
        return None


def abnormal_gaps(bars):
    """上市之后整年无数据的年份 —— 说明拉取失败，需要重拉。
    注意：某年 K 线偏少不算缺口，那是真实停牌
    （如万华化学 2017-12 停牌重组、2018-06 复牌）。"""
    if not bars:
        return []
    cnt = {}
    for b in bars:
        cnt[b[0][:4]] = cnt.get(b[0][:4], 0) + 1
    first = min(int(y) for y in cnt)
    return [y for y in range(first + 1, 2027) if cnt.get(str(y), 0) == 0]


def load(code, refetch=False):
    """读缓存；缓存有异常缺口、没有缓存或要求刷新时联网全量重拉，
    结果写入 cache/{code}.json"""
    path = os.path.join(CACHE, f"{code}.json")
    if os.path.exists(path) and not refetch:
        with open(path, encoding="utf-8") as f:
            payload = json.load(f)
        if not abnormal_gaps(payload["bars"]):
            return payload
    bars = []
    for year in YEARS:
        bars.extend(fetch_year(code, year))
        time.sleep(0.3)                  # 串行限速，并发会被接口限流
    if not bars:
        return None
    seen, uniq = set(), []
    for b in bars:                      # 按日期去重并排序
        if b[0] not in seen:
            seen.add(b[0])
            uniq.append(b)
    uniq.sort(key=lambda x: x[0])
    payload = {"code": code, "name": fetch_name(code) or "未知", "bars": uniq}
    os.makedirs(CACHE, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))
    return payload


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


MAX_GAP_DAYS = 15           # 相邻交易日间隔上限，超过说明数据有缺口


def valid(seg):
    """片段合法性检查：日期连续、价格无异常跳空、训练段有波动。
    seg 为 [(日期,[o,c,h,l,v]), ...]"""
    for i in range(1, len(seg)):
        prev, cur = seg[i - 1][1][1], seg[i][1][1]
        if prev <= 0 or abs(cur / prev - 1) > MAX_JUMP:
            return False
        # 跨缺口的片段必须剔除：跳空检查挡不住价格变化不大的情况
        d0 = datetime.strptime(seg[i - 1][0], "%Y-%m-%d")
        d1 = datetime.strptime(seg[i][0], "%Y-%m-%d")
        if (d1 - d0).days > MAX_GAP_DAYS:
            return False
    closes = [b[1][1] for b in seg[PRE:]]
    return (max(closes) - min(closes)) / min(closes) > 0.03


def slice_levels(data, want, rng):
    """从一只票里切出不重叠的关卡片段"""
    n = PRE + TRAIN
    if len(data) < n + 20:
        return []
    tries, out, used = 0, [], []
    while len(out) < want and tries < want * 30:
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
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    refetch = "--refetch" in sys.argv
    want = int(args[0]) if args else 240
    rng = random.Random(20261214)
    per = max(3, want // len(POOL) + 1)

    print(f"加载 {len(POOL)} 只股票前复权日K (2016 ~ 2026)"
          f"{'，强制重新拉取' if refetch else '，优先读缓存'} ...")
    results = []
    for i, c in enumerate(POOL, 1):
        results.append(load(c, refetch))
        if i % 10 == 0:
            print(f"  ... {i}/{len(POOL)}")

    levels, ok, gappy, stale = [], 0, 0, []
    for code, payload in zip(POOL, results):
        if not payload:
            print(f"  ✗ {code} 拉取失败")
            continue
        if payload["name"] and "ST" in payload["name"].upper():
            print(f"  ✗ {code} {payload['name']}  风险警示股，跳过")
            continue
        if payload["bars"][-1][0] < "2026-11-01":
            stale.append(f"{code} {payload['name']}（最新 {payload['bars'][-1][0]}）")
            continue                      # 退市或长期停牌，不进训练池
        data = clean(payload["bars"])
        gaps = abnormal_gaps(payload["bars"])
        if gaps:
            gappy += 1
        segs = slice_levels(data, per, rng)
        for seg in segs:
            levels.append({
                "c": code, "n": payload["name"],
                "d0": seg[0][0],                      # 背景起点
                "s": seg[PRE - 1][0],                 # 训练起点（基准价所在日）
                "e": [seg[PRE + k - 1][0] for k in (30, 60, 90)],   # 各段结束日
                "b": [x[1] for x in seg],
            })
        ok += 1
        warn = f"  ⚠ 缺 {gaps} 年" if gaps else ""
        print(f"  ✓ {code} {payload['name']}  {len(data)} 根 → {len(segs)} 关{warn}")

    rng.shuffle(levels)
    levels = levels[:want]

    if not levels:
        print("\n没有生成任何关卡，接口可能变了，检查上面的拉取结果。")
        sys.exit(1)

    # 统计首段（30 天）涨幅分布，用于结算时估算"击败多少玩家"
    gains = sorted(round((lv["b"][PRE + 29][1] / lv["b"][PRE - 1][1] - 1) * 100, 2)
                   for lv in levels)

    payload = {"pre": PRE, "train": TRAIN, "levels": levels, "gains": gains}
    with open("data.js", "w", encoding="utf-8") as f:
        f.write("window.KDATA=")
        json.dump(payload, f, separators=(",", ":"))
        f.write(";\n")

    size = os.path.getsize("data.js") / 1024
    up = sum(1 for g in gains if g > 0)
    print(f"\n成功 {ok}/{len(POOL)} 只，生成 {len(levels)} 关")
    if stale:
        print(f"已剔除 {len(stale)} 只退市/长期停牌: {', '.join(stale)}")
    if gappy:
        print(f"⚠ {gappy} 只票上市后仍缺整年数据，接口可能漏数据，"
              f"可重跑 --refetch 再试。关卡已保证不跨缺口。")
    print(f"首段(30天)涨幅: 上涨 {up} 关 / 下跌 {len(gains) - up} 关 "
          f"(中位数 {gains[len(gains)//2]:+.1f}%)")
    print(f"data.js  {size:.0f} KB")


if __name__ == "__main__":
    main()
