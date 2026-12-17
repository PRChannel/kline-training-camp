#!/usr/bin/env python3
"""
K线训练营 · 自选股票数据分片生成器

把 cache_sina/ 的全市场前复权日线打包成前端可直接 <script> 加载的分片，
供「自选股票 + 选时间段」功能使用。原始 JSON 有 242MB，直接上线太重。

体积优化（实测约降到 1/3）：
  - 日期不存字符串：全市场共用一张交易日历 cal，个股只存日历下标（省 ~20MB）
  - 价格存整数「分」（×100），前端再除以 100，同时避免浮点误差
  - 按列存（开/收/高/低/量各一个数组），gzip 压缩率比按行存高

输出：
  stocks/s0.js ...   每片 100 只：window.KS_LOAD("s0", [[code,name,[ci],[o],[c],[h],[l],[v]], ...])
  stocks/index.js    window.KS_INDEX = {cal:["2022-05-20",...], s:[[code,name,shard,n,first,last], ...]}

用法:
    .venv/bin/python gen_stocks.py
"""
import glob
import json
import os
import shutil

CACHE = "cache_sina"
OUT = "stocks"
PER = 100            # 每个分片的股票数
MIN_BARS = 90        # 60 根预热 + 至少 30 根训练
MIN_PRICE = 0.01     # 剔除非正价格


def load():
    stocks, cal = [], set()
    for p in sorted(glob.glob(os.path.join(CACHE, "*.json"))):
        try:
            d = json.load(open(p, encoding="utf-8"))
        except Exception:
            continue
        bars = []
        for b in d.get("bars") or []:
            try:
                day = b[0]
                o, c, h, l = (float(b[1]), float(b[2]), float(b[3]), float(b[4]))
                v = int(b[5])
            except (ValueError, IndexError, TypeError):
                continue
            if min(o, c, h, l) < MIN_PRICE or v <= 0:
                continue
            bars.append((day, o, c, h, l, v))
        if len(bars) < MIN_BARS:
            continue
        bars.sort(key=lambda r: r[0])
        stocks.append((d["code"], d.get("name") or d["code"], bars))
        cal.update(r[0] for r in bars)
    return stocks, sorted(cal)


def main():
    stocks, cal = load()
    cal_idx = {d: i for i, d in enumerate(cal)}
    print(f"股票 {len(stocks)} 只 · 交易日 {len(cal)} 天 · {cal[0]} ~ {cal[-1]}")

    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)

    index, total = [], 0
    for si in range(0, len(stocks), PER):
        name = f"s{si // PER}.js"
        payload = []
        for code, nm, bars in stocks[si:si + PER]:
            ci = [cal_idx[r[0]] for r in bars]
            payload.append([
                code, nm, ci,
                [round(r[1] * 100) for r in bars],
                [round(r[2] * 100) for r in bars],
                [round(r[3] * 100) for r in bars],
                [round(r[4] * 100) for r in bars],
                [r[5] for r in bars],
            ])
            index.append([code, nm, si // PER, len(bars), ci[0], ci[-1]])
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
            f.write(f'window.KS_LOAD("{si // PER}",{body});\n')
        total += len(body)

    with open(os.path.join(OUT, "index.js"), "w", encoding="utf-8") as f:
        f.write("window.KS_INDEX=" + json.dumps(
            {"cal": cal, "s": index}, ensure_ascii=False, separators=(",", ":")) + ";\n")

    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f"分片 {len(os.listdir(OUT)) - 1} 个 · 总大小 {size / 1048576:.1f} MB "
          f"· 索引 {os.path.getsize(os.path.join(OUT, 'index.js')) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
