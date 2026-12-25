#!/usr/bin/env python3
"""H.6 SDMX zip 안의 시리즈 코드 조사."""
import io
import re
import sys
import urllib.request
import zipfile


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 probe"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        return resp.read()


def main() -> int:
    print("Downloading H.6 zip...")
    h6 = get("https://www.federalreserve.gov/datadownload/Output.aspx?rel=H6&filetype=zip")
    print(f"  {len(h6)} bytes")
    zf = zipfile.ZipFile(io.BytesIO(h6))
    with zf.open("H6_struct.xml") as f:
        struct = f.read().decode("utf-8", errors="replace")
    # SDMX series codes: look for SERIES_NAME, SeriesKey, or similar
    # SDMX 1.0 (frb) lists series as dimension combinations. Extract series names/labels.
    print("\nstruct.xml: 총 bytes", len(struct))
    # 일반적으로 Code 요소에 코드 들어있음
    codes = re.findall(r'<Code value="([^"]{2,30})"', struct)
    print(f"Code elements: {len(codes)} (unique: {len(set(codes))})")
    # 특정 시리즈 명을 찾을 수 있는지
    for key in ("M2SL", "M2NS", "RMFSL", "RMFNS", "IMFSL", "IMFNS"):
        found = key in struct
        print(f"  {key} in struct: {found}")

    # H6_data.xml 에서 Series 요소 샘플
    with zf.open("H6_data.xml") as f:
        head = f.read(20000).decode("utf-8", errors="replace")
    series_decls = re.findall(r'<frb:Series\s[^>]*>', head)
    print(f"\nFirst 5 Series declarations in H6_data.xml:")
    for s in series_decls[:5]:
        print(f"  {s[:300]}")

    # Full scan: SERIES_NAME attribute values
    with zf.open("H6_data.xml") as f:
        all_data = f.read().decode("utf-8", errors="replace")
    series_names = re.findall(r'SERIES_NAME="([^"]+)"', all_data)
    uniq = sorted(set(series_names))
    print(f"\nTotal SERIES_NAME attributes: {len(series_names)}, unique: {len(uniq)}")
    want = [n for n in uniq if any(k in n for k in ("M2", "MMF", "RMF", "IMF"))]
    print("series names containing M2/MMF/RMF/IMF (top 40):")
    for n in want[:40]:
        print(f"  {n}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
