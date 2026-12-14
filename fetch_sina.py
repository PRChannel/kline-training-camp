#!/usr/bin/env python3
"""
K线训练营 · 全市场数据拉取器（新浪源）

数据源：新浪财经
  - K线：quotes.sina.cn/cn/api/jsonp_v2.php/.../CN_MarketDataService.getKLineData
  - 复权因子：finance.sina.com.cn/realstock/company/{code}/qfq.js

为什么换新浪：
  腾讯前复权接口在高分红股上会算出负数价格（算法缺陷），
  且不支持北交所、并发即 501 限流。
  新浪不限流、支持北交所，复权用「原始价 ÷ 因子」，除法不会出负数。

代价：datalen 上限 1023 根 ≈ 4.2 年（腾讯是 11 年）。

用法:
    .venv/bin/python fetch_sina.py              # 拉全市场
    .venv/bin/python fetch_sina.py --limit 100  # 只拉前 100 只（试跑）
"""
import bisect
import json
import os
import random
import re
import sys
import time

import requests

KLINE = ("https://quotes.sina.cn/cn/api/jsonp_v2.php/var%20_x=/"
         "CN_MarketDataService.getKLineData")
FACTOR = "https://finance.sina.com.cn/realstock/company/{code}/qfq.js"
HEADERS = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"}
CACHE = "cache_sina"
DATALEN = 1023          # 新浪上限，约 4.2 年日线
DELAY = 0.12            # 请求间隔（秒）
MIN_BARS = 150          # 关卡生成器需要 PRE(60)+TRAIN(90)=150 根，低于此无法成关


def get_kline(sess, code, retries=3):
    """拉不复权日 K，返回 [{day,open,close,high,low,volume}, ...] 或 None"""
    params = {"symbol": code, "scale": "240", "ma": "no", "datalen": DATALEN}
    for i in range(retries):
        try:
            r = sess.get(KLINE, params=params, timeout=25)
            if r.status_code != 200:
                time.sleep(1.5 * (i + 1))
                continue
            m = re.search(r"=\((\[.*\])\)", r.text, re.S)
            if not m:
                return []
            return json.loads(m.group(1))
        except Exception:
            time.sleep(1.5 * (i + 1))
    return None


def get_factors(sess, code, retries=3):
    """拉前复权因子表，返回 [(日期, 因子), ...] 按日期升序；失败返回 []"""
    for i in range(retries):
        try:
            r = sess.get(FACTOR.format(code=code), timeout=20)
            if r.status_code != 200:
                time.sleep(1.5 * (i + 1))
                continue
            m = re.search(r'data":?\[(.*?)\]', r.text, re.S)
            if not m:
                return []
            data = json.loads("[" + m.group(1) + "]")
            return sorted((x["d"], float(x["f"])) for x in data)
        except Exception:
            time.sleep(1.5 * (i + 1))
    return []


def adjust(bars, factors):
    """前复权：原始价 ÷ 该日期所属区间的因子。
    factors 为升序 [(日期, 因子)]，取「日期 <= 当前」的最近一条。"""
    days = [d for d, _ in factors]
    out = []
    for b in bars:
        i = bisect.bisect_right(days, b["day"]) - 1
        f = factors[i][1] if i >= 0 else 1.0
        if f <= 0:
            f = 1.0
        try:
            o, c = float(b["open"]) / f, float(b["close"]) / f
            h, l = float(b["high"]) / f, float(b["low"]) / f
            v = float(b.get("volume") or 0)
        except (KeyError, ValueError, TypeError):
            continue
        if min(o, c, h, l) <= 0 or v <= 0:
            continue
        out.append([b["day"], round(o, 2), round(c, 2), round(h, 2),
                    round(l, 2), int(v)])
    return out


def load_one(sess, code, name):
    """拉一只票并写缓存。返回 'ok' / 'skip' / 'fail'"""
    path = os.path.join(CACHE, f"{code}.json")
    if os.path.exists(path):
        try:
            with open(path, encoding="utf-8") as f:
                if len(json.load(f)["bars"]) >= MIN_BARS:
                    return "skip"
        except Exception:
            pass                                  # 缓存损坏，重拉

    raw = get_kline(sess, code)
    if raw is None:
        return "fail"
    time.sleep(DELAY)
    facs = get_factors(sess, code)
    bars = adjust(raw, facs)
    time.sleep(DELAY)
    if len(bars) < MIN_BARS:                       # 数据太少（新股/长期停牌）
        return "fail"

    os.makedirs(CACHE, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"code": code, "name": name, "bars": bars},
                  f, separators=(",", ":"))
    return "ok"


def main():
    limit = None
    if "--limit" in sys.argv:
        i = sys.argv.index("--limit")
        if i + 1 < len(sys.argv):
            limit = int(sys.argv[i + 1])

    with open("allstocks_sina.json", encoding="utf-8") as f:
        stocks = json.load(f)
    codes = sorted(stocks)
    random.Random(20261214).shuffle(codes)        # 打乱，避免按板块扎堆中断
    if limit:
        codes = codes[:limit]

    print(f"目标 {len(codes)} 只，每只 {DATALEN} 根 + 复权因子，间隔 {DELAY}s")
    print(f"预计耗时 {len(codes) * 2 * (DELAY + 0.15) / 60:.0f} 分钟\n", flush=True)

    sess = requests.Session()
    sess.headers.update(HEADERS)
    ok = skip = fail = 0
    t0 = time.time()

    for i, code in enumerate(codes, 1):
        r = load_one(sess, code, stocks[code])
        if r == "ok":
            ok += 1
        elif r == "skip":
            skip += 1
        else:
            fail += 1

        if i % 100 == 0 or i == len(codes):
            el = time.time() - t0
            rate = (ok + fail) / el if el > 0 else 0
            left = (len(codes) - i) / rate / 60 if rate > 0 else 0
            print(f"[{i}/{len(codes)}] 新拉 {ok} | 已有 {skip} | 失败 {fail} "
                  f"| 用时 {el/60:.0f} 分 | 剩余约 {left:.0f} 分钟", flush=True)

    print(f"\n完成：新拉 {ok}，已有 {skip}，失败 {fail}")
    if fail:
        print("重跑本脚本会自动补拉失败的部分（已有的跳过）。")


if __name__ == "__main__":
    main()
