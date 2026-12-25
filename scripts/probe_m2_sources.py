#!/usr/bin/env python3
"""GH Actions에서 공개 데이터 소스 접근성 테스트 v3.

- 연준 DDP H.6 SDMX zip
- 연준 DDP Z.1 SDMX zip (가정)
- DBnomics FED 제공자 H6, Z1 데이터셋
"""
import io
import sys
import urllib.request
import zipfile


def probe_bytes(name: str, url: str) -> bytes | None:
    print(f"\n=== {name}\n  {url}")
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 probe"})
        with urllib.request.urlopen(req, timeout=120) as resp:
            body = resp.read()
            print(f"  status={resp.status}  bytes={len(body)}  content-type={resp.headers.get('content-type')}")
            return body
    except Exception as e:  # noqa: BLE001
        print(f"  FAIL: {type(e).__name__}: {e}")
        return None


def show_head(body: bytes, n: int = 20) -> None:
    s = body[:4096].decode("utf-8", errors="replace")
    for line in s.splitlines()[:n]:
        print(f"    {line[:200]}")


def main() -> int:
    # 1) 연준 DDP H.6 SDMX zip (전체)
    h6 = probe_bytes(
        "FRB DDP H.6 full zip",
        "https://www.federalreserve.gov/datadownload/Output.aspx?rel=H6&filetype=zip",
    )
    if h6 and len(h6) > 1000:
        try:
            zf = zipfile.ZipFile(io.BytesIO(h6))
            names = zf.namelist()
            print(f"  zip members ({len(names)}):")
            for n in names[:30]:
                info = zf.getinfo(n)
                print(f"    {info.file_size:>10}  {n}")
            # XML/CSV 파일 내부 열어 보기
            for n in names:
                if n.lower().endswith(".csv") or n.lower().endswith(".xml"):
                    with zf.open(n) as fh:
                        chunk = fh.read(2000)
                    print(f"  head of {n}:")
                    for line in chunk.decode("utf-8", errors="replace").splitlines()[:15]:
                        print(f"    {line[:200]}")
                    break
        except Exception as e:  # noqa: BLE001
            print(f"  zip FAIL: {type(e).__name__}: {e}")

    # 2) Z.1 SDMX zip (가정)
    z1 = probe_bytes(
        "FRB DDP Z.1 full zip",
        "https://www.federalreserve.gov/datadownload/Output.aspx?rel=Z1&filetype=zip",
    )
    if z1 and len(z1) > 1000:
        try:
            zf = zipfile.ZipFile(io.BytesIO(z1))
            names = zf.namelist()
            print(f"  zip members ({len(names)}, first 20):")
            for n in names[:20]:
                info = zf.getinfo(n)
                print(f"    {info.file_size:>10}  {n}")
        except Exception as e:  # noqa: BLE001
            print(f"  zip FAIL: {type(e).__name__}: {e}")

    # 3) DBnomics FED 제공자 데이터셋
    for ds in ("H6", "Z1"):
        body = probe_bytes(
            f"DBnomics FED/{ds} dataset",
            f"https://api.db.nomics.world/v22/datasets/FED/{ds}",
        )
        if body:
            show_head(body)

    return 0


if __name__ == "__main__":
    sys.exit(main())
