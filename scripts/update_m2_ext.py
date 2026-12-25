#!/usr/bin/env python3
"""미국 M2 + 기관용 MMF 확장 통화량 시리즈 갱신기.

데이터 소스 (둘 다 공개 SDMX zip, 키 불필요):
- 연준 H.6 zip: M2.M (M2SL), MMFGB.M (RMFSL: retail MMF), MMFIN.M (IMFSL: 기관 MMF, ~2021-01 중단)
- 연준 Z.1 zip: FL634090005.Q (Money Market Funds; Total Financial Assets; Level, 분기, millions $)

계산:
- 1974-01 ~ 2021-01: 기관 MMF = MMFIN.M (10억 $, SA)
- 2021-02 ~       : 기관 MMF = FL634090005.Q/1000 − MMFGB.M (분기값 forward-fill, 10억 $)
- M2 확장 = M2.M + 기관 MMF

접합 검증: 2019-01 ~ 2020-12 overlap. MMFIN.M vs (FL634090005/1000 − MMFGB.M).
  연평균 절대오차 2019/2020 중 하나라도 10% 초과 시 종료 코드 2.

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
    for k in ("M2.M", "MMFGB.M", "MMFIN.M"):
        if k not in h6:
            print(f"ERROR: H.6 missing {k}", file=sys.stderr)
            return 2
        print(f"  H.6 {k}: {len(h6[k])} obs, last={h6[k][-1]}", flush=True)

    z1 = fetch_z1_series({"FL634090005.Q"})
    if "FL634090005.Q" not in z1:
        print("ERROR: Z.1 missing FL634090005.Q", file=sys.stderr)
        return 2
    tmf_q = z1["FL634090005.Q"]
    print(f"  Z.1 FL634090005.Q: {len(tmf_q)} obs, last={tmf_q[-1]}", flush=True)

    m2_by = {ym(d): v for d, v in h6["M2.M"]}
    rmf_by = {ym(d): v for d, v in h6["MMFGB.M"]}
    imf_by = {ym(d): v for d, v in h6["MMFIN.M"]}
    # Z.1 is in millions, convert to billions
    tmf_by_bil = {k: v / 1000.0 for k, v in quarterly_to_monthly(tmf_q).items()}

    # 접합 검증: 2019-01 ~ 2020-12 overlap.
    overlap = [f"{y}-{m:02d}" for y in (2019, 2020) for m in range(1, 13)]
    diffs = []
    for mo in overlap:
        a = imf_by.get(mo)
        b = tmf_by_bil.get(mo)
        c = rmf_by.get(mo)
        if a is None or b is None or c is None:
            continue
        inst_from_q = b - c
        diffs.append((mo, a, inst_from_q, (inst_from_q - a) / a * 100 if a else 0.0))
    if not diffs:
        print("ERROR: no overlap months", file=sys.stderr)
        return 2
    print("\n접합 검증 (MMFIN vs FL634090005/1000 − MMFGB):")
    for mo, a, b, d in diffs:
        print(f"  {mo}: MMFIN={a:7.1f}  Q재구성={b:7.1f}  diff={d:+5.1f}%")
    y2019 = [d for d in diffs if d[0].startswith("2019")]
    y2020 = [d for d in diffs if d[0].startswith("2020")]
    avg_2019 = sum(abs(d[3]) for d in y2019) / len(y2019) if y2019 else 0
    avg_2020 = sum(abs(d[3]) for d in y2020) / len(y2020) if y2020 else 0
    print(f"\n평균 절대 오차: 2019 {avg_2019:.2f}%  ·  2020 {avg_2020:.2f}%")
    if max(avg_2019, avg_2020) > 10:
        print(f"\nABORT: 접합 단차 10% 초과", file=sys.stderr)
        return 2

    # 월별 확장 M2 생성.
    ext_by: dict[str, float] = {}
    for mo, m2v in m2_by.items():
        if mo < "1974-01":
            continue
        if mo <= "2021-01":
            imf = imf_by.get(mo)
            if imf is None:
                continue
            ext_by[mo] = m2v + imf
        else:
            b = tmf_by_bil.get(mo)
            c = rmf_by.get(mo)
            if b is None or c is None:
                continue
            inst = max(0.0, b - c)
            ext_by[mo] = m2v + inst

    if not ext_by:
        print("ERROR: no extended rows built", file=sys.stderr)
        return 2
    last_month = max(ext_by)
    print(f"\n확장 M2 월별 {len(ext_by)}개. 최신 {last_month}: {ext_by[last_month]:.1f} 10억$")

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
        "source": "FRB H.6 (M2+MMFGB+MMFIN) + Z.1 FL634090005.Q",
        "rows": [[y, v] for y, v in annual],
    }
    with open(lr_path, "w", encoding="utf-8") as f:
        json.dump(lr, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"wrote {lr_path}: {len(annual)} annual rows, last {annual[-1]}")

    # sp500.json 에 m2_ext.
    sp_path = os.path.join(ROOT, "sp500", "data", "sp500.json")
    with open(sp_path, encoding="utf-8") as f:
        sp = json.load(f)
    sp["m2_ext"] = {
        "value": round(ext_by[last_month], 1),
        "month": last_month,
        "unit": "십억 달러",
        "source": "FRB H.6 + Z.1",
        "method": "M2 + (≤2021-01) MMFIN or (≥2021-02) Z.1 총MMF − MMFGB (분기 ff)",
    }
    with open(sp_path, "w", encoding="utf-8") as f:
        json.dump(sp, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"wrote {sp_path}: m2_ext {sp['m2_ext']['value']} ({last_month})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
