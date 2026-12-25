#!/usr/bin/env python3
"""GH Actions에서 공개 데이터 소스 접근성 테스트.

세션에서는 FRED/DBnomics 모두 차단됨. GH Actions 러너에서 다음 소스들
접근성과 반환 샘플을 찍어 본다. 성공한 소스를 다음 단계에서 사용.

소스:
A. DBnomics v22 API: FRED 미러. 무키.
B. 연준 Data Download Program (H.6, Z.1): 공식, 무키, CSV.
C. FRED fredgraph.csv: 이미 timeout 걸림.

출력: 각 소스 성공/실패 + 상위 샘플.
"""
import json
import sys
import urllib.request
from urllib.error import URLError


def probe(name: str, url: str, headers: dict = None) -> None:
    print(f"\n=== {name}\n  {url}")
    try:
        req = urllib.request.Request(url, headers=headers or {"User-Agent": "Mozilla/5.0 probe"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = resp.read()
            print(f"  status={resp.status}  bytes={len(body)}  content-type={resp.headers.get('content-type')}")
            s = body.decode("utf-8", errors="replace")
            print("  head:")
            for line in s.splitlines()[:15]:
                print(f"    {line[:200]}")
    except Exception as e:  # noqa: BLE001
        print(f"  FAIL: {type(e).__name__}: {e}")


def main() -> int:
    # A. DBnomics (need correct dataset code; try search first)
    probe(
        "DBnomics search M2SL",
        "https://api.db.nomics.world/v22/search?q=M2SL",
    )
    probe(
        "DBnomics providers",
        "https://api.db.nomics.world/v22/providers",
    )

    # B. Federal Reserve DDP - full H.6 CSV bundle (no series id needed)
    probe(
        "FRB DDP H.6 full CSV",
        "https://www.federalreserve.gov/datadownload/Output.aspx?rel=H6&filetype=csv&label=include&layout=seriescolumn",
    )

    # C. FRED direct CSV (already known to timeout but confirm)
    probe(
        "FRED fredgraph.csv IMFSL",
        "https://fred.stlouisfed.org/graph/fredgraph.csv?id=IMFSL",
    )

    return 0


if __name__ == "__main__":
    sys.exit(main())
