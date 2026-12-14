#!/usr/bin/env python3
"""补拉 cache/ 里缺失的年份，只补缺口，不动已有数据。"""
import glob
import json
import os
import time

import requests

API = "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get"
HEADERS = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"}
CACHE = "cache"


def fetch_year(code, year, retries=6):
    params = {"param": f"{code},day,{year}-01-01,{year}-12-31,320,qfq"}
    for i in range(retries):
        try:
            r = requests.get(API, params=params, headers=HEADERS, timeout=30)
            if r.status_code != 200:
                time.sleep(3 * (i + 1))
                continue
            d = r.json().get("data")
            if not isinstance(d, dict):
                return []
            bars = d.get(code, {}).get("qfqday") or d.get(code, {}).get("day") or []
            return [[b[0], b[1], b[2], b[3], b[4], b[5]] for b in bars]
        except Exception:
            time.sleep(3 * (i + 1))
    return []


def abn(bars):
    cnt = {}
    for b in bars:
        cnt[b[0][:4]] = cnt.get(b[0][:4], 0) + 1
    first = min(int(y) for y in cnt)
    return [y for y in range(first + 1, 2027) if cnt.get(str(y), 0) == 0]


def main():
    for f in sorted(glob.glob(os.path.join(CACHE, "*.json"))):
        with open(f, encoding="utf-8") as fh:
            payload = json.load(fh)
        code, bars = payload["code"], payload["bars"]
        gaps = abn(bars)
        if not gaps:
            continue
        print(f"{code} {payload.get('name')} 缺 {gaps}", flush=True)
        got = {}
        for y in gaps:
            seg = fetch_year(code, y)
            print(f"   {y}: {len(seg)} 根", flush=True)
            if seg:
                got[y] = seg
            time.sleep(1.2)
        if not got:
            print("   ✗ 仍拉不到，保留原缓存", flush=True)
            continue
        for b in bars:
            pass
        seen = {b[0] for b in bars}
        merged = list(bars)
        for seg in got.values():
            for b in seg:
                if b[0] not in seen:
                    seen.add(b[0])
                    merged.append(b)
        merged.sort(key=lambda x: x[0])
        payload["bars"] = merged
        with open(f, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, separators=(",", ":"))
        left = abn(merged)
        print(f"   ✓ 合并后 {len(merged)} 根，剩余缺口 {left or '无'}，"
              f"最新 {merged[-1][0]}", flush=True)


if __name__ == "__main__":
    main()
