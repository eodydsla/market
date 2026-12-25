#!/usr/bin/env python3
"""H.6 SDMX: 시리즈별 첫/마지막 관측값을 뽑아 코드-정의 매핑 확인."""
import io
import sys
import urllib.request
import xml.etree.ElementTree as ET
import zipfile


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 probe"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        return resp.read()


def main() -> int:
    h6 = get("https://www.federalreserve.gov/datadownload/Output.aspx?rel=H6&filetype=zip")
    print(f"H.6 zip: {len(h6)} bytes")
    zf = zipfile.ZipFile(io.BytesIO(h6))
    with zf.open("H6_data.xml") as f:
        data = f.read()
    print(f"H6_data.xml: {len(data)} bytes")
    root = ET.fromstring(data)
    # namespaces
    ns = {
        "msg": "http://www.SDMX.org/resources/SDMXML/schemas/v1_0/message",
        "frb": "http://www.federalreserve.gov/structure/compact/H6_H6",
        "frb_m1": "http://www.federalreserve.gov/structure/compact/H6_H6_M1",
        "frb_m2": "http://www.federalreserve.gov/structure/compact/H6_H6_M2",
        "frb_mem": "http://www.federalreserve.gov/structure/compact/H6_H6_MEMO",
        "frb_m3": "http://www.federalreserve.gov/structure/compact/H6_H6M3_DISCONTINUED",
        "common": "http://www.SDMX.org/resources/SDMXML/schemas/v1_0/common",
    }
    # Iterate over all Series elements under any namespace.
    want = {"M2.M", "M2.WM", "M2_N.M", "MMFGB.M", "MMFGB_N.M", "MMFIN.M", "MMFIN_N.M",
            "H0.MMFIN.M", "H0.MMFIN_N.M", "H0.M3@@M2.M"}
    found = {}
    for series in root.iter():
        if not series.tag.endswith("Series"):
            continue
        attrs = series.attrib
        name = attrs.get("SERIES_NAME") or attrs.get("CURRENCY")  # fallback
        if name not in want:
            continue
        obs = []
        for child in series:
            if child.tag.endswith("Obs"):
                tp = child.attrib.get("TIME_PERIOD")
                v = child.attrib.get("OBS_VALUE")
                obs.append((tp, v))
        if obs:
            found[name] = {
                "n": len(obs),
                "first": obs[0],
                "last": obs[-1],
                "unit": attrs.get("UNIT_MULT") or attrs.get("UNIT"),
                "freq": attrs.get("FREQ"),
                "attrs": {k: v for k, v in attrs.items() if k not in ("SERIES_NAME",)},
            }
    for k in sorted(found):
        s = found[k]
        print(f"\n{k}")
        print(f"  n={s['n']}  first={s['first']}  last={s['last']}")
        print(f"  attrs: {s['attrs']}")
    missing = want - set(found)
    if missing:
        print(f"\nMISSING (no observations): {sorted(missing)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
