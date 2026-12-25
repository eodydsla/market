#!/usr/bin/env python3
"""미국 M2 + 기관용 MMF 확장 통화량 시리즈 갱신기.

정의 일관성을 위해 **기관용 MMF = Z.1 총 MMF 잔액 − H.6 MMFGB(소매 MMF)** 하나만 쓴다.
MMFIN은 검증용으로만 참고.

데이터 소스 (둘 다 공개 SDMX zip, 키 불필요):
- 연준 H.6 zip: M2.M, MMFGB.M (retail MMF), MMFIN.M (verification only)
- 연준 Z.1 zip: FL634090005.Q (Money Market Funds; Total Financial Assets; Level, 분기, millions $)

검증: 2019~2020 overlap 에서 두 방식 전체 분모 평균 절대오차 > 3% 이면 종료.

출력:
- longrun/longrun.json: series.us_m2_mmf (연평균, 10억 $, 1974~)
- sp500/data/sp500.json: m2_ext 블록 (최신 월, 10억 $)
"""
import io
import json
import os
import sys
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from datetime import date

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
UA = "Mozilla/5.0 market-updater"


def get(url: str, timeout: int = 300) -> bytes:
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as e:  # noqa: BLE001
            print(f"  attempt {attempt + 1}/4 failed: {e}", flush=True)
            import time
            time.sleep(10 * (attempt + 1))
    raise RuntimeError(f"fetch failed: {url}")


def fetch_h6_series(wanted: set[str]) -> dict[str, list[tuple[str, float]]]:
    print("Downloading H.6 zip...", flush=True)
    body = get("https://www.federalreserve.gov/datadownload/Output.aspx?rel=H6&filetype=zip")
    print(f"  {len(body)} bytes", flush=True)
    zf = zipfile.ZipFile(io.BytesIO(body))
    with zf.open("H6_data.xml") as f:
        root = ET.parse(f).getroot()
    out: dict[str, list[tuple[str, float]]] = {}
    for series in root.iter():
        if not series.tag.endswith("Series"):
            continue
        name = series.attrib.get("SERIES_NAME")
        if name not in wanted:
            continue
        obs = []
        for child in series:
            if child.tag.endswith("Obs"):
                tp = child.attrib.get("TIME_PERIOD")
                v = child.attrib.get("OBS_VALUE")
                if tp and v and v != "ND":
                    try:
                        obs.append((tp, float(v)))
                    except ValueError:
                        pass
        if obs:
            out[name] = sorted(obs)
    return out


def fetch_z1_series(wanted: set[str]) -> dict[str, list[tuple[str, float]]]:
    print("Downloading Z.1 zip (~37MB)...", flush=True)
    body = get("https://www.federalreserve.gov/datadownload/Output.aspx?rel=Z1&filetype=zip")
    print(f"  {len(body)} bytes", flush=True)
    zf = zipfile.ZipFile(io.BytesIO(body))
    with zf.open("Z1_data.xml") as f:
        out: dict[str, list[tuple[str, float]]] = {}
        for event, elem in ET.iterparse(f, events=("end",)):
            if not elem.tag.endswith("Series"):
                continue
            name = elem.attrib.get("SERIES_NAME", "")
            if name not in wanted:
                elem.clear()
                continue
            obs = []
            for child in elem:
                if child.tag.endswith("Obs"):
                    tp = child.attrib.get("TIME_PERIOD")
                    v = child.attrib.get("OBS_VALUE")
                    if tp and v and v != "ND":
                        try:
                            obs.append((tp, float(v)))
                        except ValueError:
                            pass
            if obs:
                out[name] = sorted(obs)
            elem.clear()
    return out


def ym(d: str) -> str:
    return d[:7]


def quarterly_to_monthly(qs: list[tuple[str, float]]) -> dict[str, float]:
    """분기말 날짜(YYYY-MM-31)를 월별 값으로 확장 (forward-fill)."""
    qs = sorted(qs)
    out: dict[str, float] = {}
    for i, (d, v) in enumerate(qs):
        y, m, _ = (int(x) for x in d.split("-"))
        start = date(y, m, 1)
        if i + 1 < len(qs):
            ny, nm, _ = (int(x) for x in qs[i + 1][0].split("-"))
            end = date(ny, nm, 1)
        else:
            end = date.today().replace(day=1)
        cur = start
        while cur <= end:
            out[cur.strftime("%Y-%m")] = v
            cur = date(cur.year + (1 if cur.month == 12 else 0), 1 if cur.month == 12 else cur.month + 1, 1)
    return out


def main() -> int:
    h6 = fetch_h6_series({"M2.M", "MMFGB.M", "MMFIN.M"})
    for k in ("M2.M", "MMFGB.M"):
        if k not in h6:
            print(f"ERROR: H.6 missing {k}", file=sys.stderr)
            return 2
        print(f"  H.6 {k}: {len(h6[k])} obs, last={h6[k][-1]}", flush=True)
    has_mmfin = "MMFIN.M" in h6
    if has_mmfin:
        print(f"  H.6 MMFIN.M: {len(h6['MMFIN.M'])} obs, last={h6['MMFIN.M'][-1]}", flush=True)

    z1 = fetch_z1_series({"FL634090005.Q"})
    if "FL634090005.Q" not in z1:
        print("ERROR: Z.1 missing FL634090005.Q", file=sys.stderr)
        return 2
    tmf_q = z1["FL634090005.Q"]
    print(f"  Z.1 FL634090005.Q: {len(tmf_q)} obs, last={tmf_q[-1]}", flush=True)
    tmf_q_asof = tmf_q[-1][0]

    m2_by = {ym(d): v for d, v in h6["M2.M"]}
    rmf_by = {ym(d): v for d, v in h6["MMFGB.M"]}
    imf_by = {ym(d): v for d, v in h6["MMFIN.M"]} if has_mmfin else {}
    tmf_by_bil = {k: v / 1000.0 for k, v in quarterly_to_monthly(tmf_q).items()}

    # 검증: 2019~2020 overlap, 전체 분모 기준 차이 (방식 A = Z.1−MMFGB, 방식 B = MMFIN).
    overlap = [f"{y}-{m:02d}" for y in (2019, 2020) for m in range(1, 13)]
    detail = []
    for mo in overlap:
        m2v = m2_by.get(mo); rv = rmf_by.get(mo); iv = imf_by.get(mo); tv = tmf_by_bil.get(mo)
        if None in (m2v, rv, iv, tv):
            continue
        inst_A = tv - rv
        denom_A = m2v + max(0.0, inst_A)
        denom_B = m2v + iv
        diff = (denom_A - denom_B) / denom_B * 100
        detail.append((mo, denom_A, denom_B, diff, inst_A, iv))
    if not detail:
        print("ERROR: no overlap months with all four series", file=sys.stderr)
        return 2
    print("\n전체 분모(M2+기관 MMF) 비교 — 방식 A(Z.1−MMFGB) vs 방식 B(MMFIN):")
    for mo, A, B, d, iA, iB in detail:
        print(f"  {mo}: A={A:7.0f}  B={B:7.0f}  diff={d:+5.2f}%  (기관MMF A={iA:5.0f}  B={iB:5.0f})")
    avg_diff = sum(abs(x[3]) for x in detail) / len(detail)
    max_diff = max(abs(x[3]) for x in detail)
    y2019 = [x for x in detail if x[0].startswith("2019")]
    y2020 = [x for x in detail if x[0].startswith("2020")]
    avg_2019 = sum(abs(x[3]) for x in y2019) / len(y2019) if y2019 else 0
    avg_2020 = sum(abs(x[3]) for x in y2020) / len(y2020) if y2020 else 0
    print(f"\n전체 분모 절대 오차 평균: 2019 {avg_2019:.2f}%  ·  2020 {avg_2020:.2f}%  ·  전체 평균 {avg_diff:.2f}%  ·  최대 {max_diff:.2f}%")
    if max(avg_2019, avg_2020) > 3:
        print(f"\nABORT: 전체 분모 기준 접합 단차가 3% 초과", file=sys.stderr)
        return 2

    # 월별 확장 M2 생성 — 전체 기간 단일 정의 (Z.1 − MMFGB).
    ext_by: dict[str, float] = {}
    skipped_neg = 0
    for mo, m2v in m2_by.items():
        rv = rmf_by.get(mo)
        tv = tmf_by_bil.get(mo)
        if rv is None or tv is None:
            continue
        inst = tv - rv
        if inst < 0:
            skipped_neg += 1
            continue
        ext_by[mo] = m2v + inst

    if not ext_by:
        print("ERROR: no extended rows built", file=sys.stderr)
        return 2
    first_month = min(ext_by)
    last_month = max(ext_by)
    print(f"\n확장 M2 월별 {len(ext_by)}개. 범위 {first_month} ~ {last_month}. 음수 스킵 {skipped_neg}")
    print(f"  최신 {last_month}: {ext_by[last_month]:.1f} 10억$ (M2={m2_by[last_month]:.1f}, 기관MMF={ext_by[last_month]-m2_by[last_month]:.1f})")

    # 연평균 (6개월 이상 있는 해만).
    by_year: dict[int, list[float]] = defaultdict(list)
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
        "note": "기관 MMF = 연준 Z.1 총 MMF 잔액 − H.6 소매 MMF · M2 밖 일부 MMF도 포함될 수 있음",
        "source": f"FRB H.6 (M2.M, MMFGB.M) + Z.1 FL634090005.Q (기준 분기 {tmf_q_asof})",
        "rows": [[y, v] for y, v in annual],
    }
    with open(lr_path, "w", encoding="utf-8") as f:
        json.dump(lr, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"wrote {lr_path}: {len(annual)} annual rows, first {annual[0]}, last {annual[-1]}")

    # sp500.json 에 m2_ext.
    sp_path = os.path.join(ROOT, "sp500", "data", "sp500.json")
    with open(sp_path, encoding="utf-8") as f:
        sp = json.load(f)
    sp["m2_ext"] = {
        "value": round(ext_by[last_month], 1),
        "month": last_month,
        "unit": "십억 달러",
        "source": f"FRB H.6 (M2+MMFGB) + Z.1 FL634090005.Q (기준 분기 {tmf_q_asof})",
        "method": "M2 + (Z.1 총 MMF − H.6 소매 MMF, 분기 forward-fill)",
        "note": "M2 밖 일부 MMF도 포함될 수 있음",
    }
    with open(sp_path, "w", encoding="utf-8") as f:
        json.dump(sp, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"wrote {sp_path}: m2_ext {sp['m2_ext']['value']} ({last_month})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
