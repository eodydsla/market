#!/usr/bin/env python3
"""Z.1 SDMX zip: MMF 관련 시리즈만 추려 찍기."""
import io
import sys
import urllib.request
import xml.etree.ElementTree as ET
import zipfile


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 probe"})
    with urllib.request.urlopen(req, timeout=300) as resp:
        return resp.read()


def main() -> int:
    print("Downloading Z.1 zip (~37MB)...")
    z1 = get("https://www.federalreserve.gov/datadownload/Output.aspx?rel=Z1&filetype=zip")
    print(f"Z.1 zip: {len(z1)} bytes")
    zf = zipfile.ZipFile(io.BytesIO(z1))
    with zf.open("Z1_data.xml") as f:
        print("Parsing Z.1 XML (iterparse for memory)...")
        # 621MB XML: use iterparse
        wanted_prefixes = ("FL634090005", "FL633090005", "FL634090", "FL633090", "LM634090")
        out = []
        count = 0
        for event, elem in ET.iterparse(f, events=("end",)):
            tag = elem.tag.split("}")[-1]
            if tag != "Series":
                continue
            count += 1
            name = elem.attrib.get("SERIES_NAME", "")
            if not name.startswith(wanted_prefixes):
                elem.clear()
                continue
            obs = []
            for child in elem:
                if child.tag.endswith("Obs"):
                    obs.append((child.attrib.get("TIME_PERIOD"), child.attrib.get("OBS_VALUE")))
            if obs:
                out.append({
                    "name": name,
                    "n": len(obs),
                    "first": obs[0],
                    "last": obs[-1],
                    "freq": elem.attrib.get("FREQ"),
                    "unit_mult": elem.attrib.get("UNIT_MULT"),
                })
            elem.clear()
            if count % 2000 == 0:
                print(f"  ...scanned {count}, matched {len(out)}")
        print(f"\nScanned {count} Series. Matched {len(out)}")
        for r in out[:60]:
            print(f"  {r['name']}  n={r['n']}  first={r['first']}  last={r['last']}  freq={r['freq']} mult={r['unit_mult']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
