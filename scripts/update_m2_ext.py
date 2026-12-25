#!/usr/bin/env python3
"""미국 M2 + 기관용 MMF 확장 통화량 시리즈 생성기.

출처:
- M2SL  : FRED, Monthly, 10억 $, SA. M2 통화량. 1959~ active.
- IMFSL : FRED, Monthly, 10억 $, SA. Institutional Money Funds. 1974~2021-01, 단종.
- MMMFFAQ027S : FRED, Quarterly, 100만 $, SA. Money Market Funds; Total Financial Assets, Level.
- RMFSL : FRED, Monthly, 10억 $, SA. Retail Money Market Funds (이미 M2에 포함).

계산:
- 1974-01 ~ 2020-12: M2_ext_month = M2SL + IMFSL
- 2021-01 ~ : M2_ext_month = M2SL + (MMMFFAQ/1000 − RMFSL), 분기 값 forward-fill
- 접합 검증: 2019-01~2020-12 overlap에서 IMFSL 대 (MMMFFAQ/1000 − RMFSL) 비교.
  연평균 차이가 10%를 넘으면 종료 코드 2로 중단.

출력:
- longrun/longrun.json 의 series.us_m2_mmf 업데이트 (연평균, 10억 $).
- sp500/data/sp500.json 에 m2_ext 블록 추가 (최신 월 값, 10억 $).

실행 환경: GitHub Actions 러너 (세션 네트워크는 FRED 접근 안 됨).
"""
import csv
import io
import json
import os
import sys
import urllib.request
from collections import defaultdict
from datetime import date

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))


def fetch_fred(series_id: str) -> list[tuple[str, float]]:
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}"
    raw = None
    last_err = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 market-updater"})
            with urllib.request.urlopen(req, timeout=90) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
            break
        except Exception as e:  # noqa: BLE001
            last_err = e
            print(f"  attempt {attempt + 1}/4 failed: {e}", flush=True)
            import time
            time.sleep(5 * (attempt + 1))
    if raw is None:
        raise RuntimeError(f"FRED {series_id} fetch failed: {last_err}")
    rows = []
    for row in csv.reader(io.StringIO(raw)):
        if not row or row[0] == "observation_date":
            continue
        d, v = row[0], row[1]
        if v in ("", "."):
            continue
        try:
            rows.append((d, float(v)))
        except ValueError:
            pass
    if not rows:
        raise RuntimeError(f"no rows from FRED {series_id}")
    return rows


def ym(d: str) -> str:
    return d[:7]


def quarterly_to_monthly(qs: list[tuple[str, float]]) -> dict[str, float]:
    """분기 값을 월별로 forward-fill. 분기 날짜(YYYY-Q-01) 이후부터 다음 분기 전까지 유지."""
    qs = sorted(qs)
    out = {}
    for i, (d, v) in enumerate(qs):
        start = date.fromisoformat(d)
        end = date.fromisoformat(qs[i + 1][0]) if i + 1 < len(qs) else date.today().replace(day=1)
        cur = start
        while cur <= end:
            out[cur.strftime("%Y-%m")] = v
            y = cur.year + (1 if cur.month == 12 else 0)
            m = 1 if cur.month == 12 else cur.month + 1
            cur = date(y, m, 1)
    return out


def main() -> int:
    print("Fetching M2SL...", flush=True)
    m2 = fetch_fred("M2SL")
    print(f"  {len(m2)} rows, last {m2[-1]}", flush=True)
    print("Fetching IMFSL (discontinued)...", flush=True)
    imf = fetch_fred("IMFSL")
    print(f"  {len(imf)} rows, last {imf[-1]}", flush=True)
    print("Fetching RMFSL...", flush=True)
    rmf = fetch_fred("RMFSL")
    print(f"  {len(rmf)} rows, last {rmf[-1]}", flush=True)
    print("Fetching MMMFFAQ027S (quarterly total MMF level)...", flush=True)
    tmf_raw = fetch_fred("MMMFFAQ027S")
    print(f"  {len(tmf_raw)} rows, last {tmf_raw[-1]}", flush=True)

    m2_by = {ym(d): v for d, v in m2}
    imf_by = {ym(d): v for d, v in imf}
    rmf_by = {ym(d): v for d, v in rmf}
    tmf_by = quarterly_to_monthly(tmf_raw)
    # MMMFFAQ는 100만 $, 나머지는 10억 $. 10억으로 통일.
    tmf_by_bil = {k: v / 1000.0 for k, v in tmf_by.items()}

    # 접합 검증: 2019-01 ~ 2020-12 overlap. (MMMFFAQ − RMFSL) vs IMFSL.
    overlap_months = [f"{y}-{m:02d}" for y in (2019, 2020) for m in range(1, 13)]
    diffs = []
    for mo in overlap_months:
        a = imf_by.get(mo)
        b = tmf_by_bil.get(mo)
        c = rmf_by.get(mo)
        if a is None or b is None or c is None:
            continue
        inst_from_q = b - c
        diffs.append((mo, a, inst_from_q, (inst_from_q - a) / a * 100))
    if not diffs:
        print("ERROR: no overlap months with all three series", file=sys.stderr)
        return 2
    print("\n접합 검증 (IMFSL vs MMMFFAQ−RMFSL):")
    for mo, a, b, d in diffs:
        print(f"  {mo}: IMFSL={a:7.1f}  분기재구성={b:7.1f}  diff={d:+5.1f}%")
    avg_diff = sum(abs(d[3]) for d in diffs) / len(diffs)
    y2019 = [d for d in diffs if d[0].startswith("2019")]
    y2020 = [d for d in diffs if d[0].startswith("2020")]
    avg_2019 = sum(abs(d[3]) for d in y2019) / len(y2019) if y2019 else 0
    avg_2020 = sum(abs(d[3]) for d in y2020) / len(y2020) if y2020 else 0
    print(f"\n평균 절대 오차: 전체 {avg_diff:.2f}% · 2019 {avg_2019:.2f}% · 2020 {avg_2020:.2f}%")
    if max(avg_2019, avg_2020) > 10:
        print(f"\nABORT: 접합 단차가 10%를 넘음 (2019 {avg_2019:.2f}%, 2020 {avg_2020:.2f}%).", file=sys.stderr)
        return 2

    # 월별 확장 M2 생성.
    ext_by = {}
    for mo, m2v in m2_by.items():
        if mo < "1974-01":
            continue
        if mo <= "2020-12":
            imf_v = imf_by.get(mo)
            if imf_v is None:
                continue
            ext_by[mo] = m2v + imf_v
        else:
            b = tmf_by_bil.get(mo)
            c = rmf_by.get(mo)
            if b is None or c is None:
                continue
            ext_by[mo] = m2v + max(0.0, b - c)

    if not ext_by:
        print("ERROR: no extended rows built", file=sys.stderr)
        return 2
    last_month = max(ext_by)
    print(f"\n확장 M2 월별 {len(ext_by)}개. 최신 {last_month}: {ext_by[last_month]:.1f} 10억$")

    # 연평균.
    by_year = defaultdict(list)
    for mo, v in ext_by.items():
        by_year[int(mo[:4])].append(v)
    annual = sorted((y, round(sum(xs) / len(xs), 1)) for y, xs in by_year.items() if len(xs) >= 6)

    # longrun.json 업데이트.
    lr_path = os.path.join(ROOT, "longrun", "longrun.json")
    with open(lr_path, encoding="utf-8") as f:
        lr = json.load(f)
    lr.setdefault("series", {})["us_m2_mmf"] = {
        "title": "미국 M2 + 기관용 MMF 연평균",
        "unit": "십억 달러",
        "source": "FRED M2SL + IMFSL(2020-12까지) / (MMMFFAQ027S−RMFSL)(2021-01~)",
        "rows": [[y, v] for y, v in annual],
    }
    with open(lr_path, "w", encoding="utf-8") as f:
        json.dump(lr, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"wrote {lr_path}: {len(annual)} annual rows, last {annual[-1]}")

    # sp500.json 에 m2_ext 업데이트.
    sp_path = os.path.join(ROOT, "sp500", "data", "sp500.json")
    with open(sp_path, encoding="utf-8") as f:
        sp = json.load(f)
    sp["m2_ext"] = {
        "value": round(ext_by[last_month], 1),
        "month": last_month,
        "unit": "십억 달러",
        "source": "FRED M2SL + (MMMFFAQ027S−RMFSL)",
        "method": "M2 + 분기 총 MMF − 소매 MMF, 분기 forward-fill",
    }
    with open(sp_path, "w", encoding="utf-8") as f:
        json.dump(sp, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"wrote {sp_path}: m2_ext {sp['m2_ext']['value']} ({last_month})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
