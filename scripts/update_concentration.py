#!/usr/bin/env python3
"""Update KOSPI top-5 and Nasdaq-100 top-10 cumulative weights in assets/data/concentration.json."""

import csv
import datetime
import html
import io
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONF = ROOT / "assets" / "data" / "concentration.json"
UA = {"User-Agent": "Mozilla/5.0 (market-dashboard concentration-updater)"}


def http(url, data=None, headers=None, timeout=30):
    h = dict(UA)
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, data=data, headers=h)
    return urllib.request.urlopen(req, timeout=timeout)


def last_bday(d=None):
    d = d or datetime.date.today()
    while d.weekday() >= 5:
        d -= datetime.timedelta(days=1)
    return d


def fetch_kospi_top5():
    """KRX data.krx.co.kr OTP + CSV download of MDCSTAT01501 (전종목시세 KOSPI)."""
    for offset in range(0, 4):
        d = last_bday(datetime.date.today() - datetime.timedelta(days=offset))
        trddd = d.strftime("%Y%m%d")
        form = {
            "locale": "ko_KR",
            "mktId": "STK",  # KOSPI
            "trdDd": trddd,
            "share": "1",
            "money": "1",
            "csvxls_isNo": "false",
            "name": "fileDown",
            "url": "dbms/MDC/STAT/standard/MDCSTAT01501",
        }
        otp = http(
            "http://data.krx.co.kr/comm/fileDn/GenerateOTP/generate.cmd",
            data=urllib.parse.urlencode(form).encode(),
            headers={"Referer": "http://data.krx.co.kr/"},
        ).read().decode()
        raw = http(
            "http://data.krx.co.kr/comm/fileDn/download_csv/download.cmd",
            data=urllib.parse.urlencode({"code": otp}).encode(),
            headers={"Referer": "http://data.krx.co.kr/"},
        ).read().decode("euc-kr", errors="replace")
        rows = list(csv.reader(io.StringIO(raw)))
        if len(rows) < 100:
            continue
        header = rows[0]
        try:
            name_i = header.index("종목명")
            cap_i = header.index("시가총액")
        except ValueError:
            continue
        data = []
        for r in rows[1:]:
            try:
                cap = int(r[cap_i].replace(",", ""))
                if cap > 0:
                    data.append((r[name_i].strip(), cap))
            except (ValueError, IndexError):
                pass
        if len(data) < 100:
            continue
        data.sort(key=lambda x: -x[1])
        top5 = data[:5]
        total = sum(c for _, c in data)
        pct = sum(c for _, c in top5) / total * 100
        return [n for n, _ in top5], round(pct, 2), d.strftime("%Y-%m-%d")
    raise RuntimeError("no KRX CSV parsed after 4 day attempts")


def fetch_kospi_top5_fdr():
    """FinanceDataReader로 KOSPI 종목 리스트 받아 top-5 '회사' 비중 계산 (우선주는 보통주에 합산)."""
    try:
        import FinanceDataReader as fdr  # type: ignore
    except ImportError:
        raise RuntimeError("FinanceDataReader not installed")
    df = fdr.StockListing("KOSPI")
    cap_col = next((c for c in ("Marcap", "MarketCap", "시가총액") if c in df.columns), None)
    name_col = next((c for c in ("Name", "종목명", "name") if c in df.columns), None)
    if cap_col is None or name_col is None:
        raise RuntimeError(f"columns not found: {list(df.columns)[:10]}")
    df = df[df[cap_col] > 0].copy()
    # 우선주를 보통주로 병합: 이름 끝의 "우", "우B", "2우B" 등 떼어내 parent 이름 만들기
    def parent(n: str) -> str:
        n = str(n)
        n = re.sub(r"\s*\d*우[BC]?$", "", n)
        return n
    df["_company"] = df[name_col].map(parent)
    by_company = df.groupby("_company", as_index=False)[cap_col].sum()
    by_company = by_company.sort_values(cap_col, ascending=False)
    top5 = by_company.head(5)
    total = by_company[cap_col].sum()
    top5_sum = top5[cap_col].sum()
    pct = float(top5_sum) / float(total) * 100
    names = [str(n) for n in top5["_company"].tolist()]
    return names, round(pct, 2), datetime.date.today().strftime("%Y-%m-%d")


def fetch_kospi_top5_naver():
    """네이버금융 KOSPI 시가총액 상위 페이지 긁어서 top-5 비중 계산 (총 시총은 상위 400종 합산 ~ 전체의 99%+)."""
    all_rows = []  # (name, cap_eok)
    headers = {"Referer": "https://finance.naver.com/"}
    for page in range(1, 11):  # 10 pages × 50 stocks = 500
        url = f"https://finance.naver.com/sise/sise_market_sum.naver?sosok=0&page={page}"
        raw = http(url, headers=headers).read().decode("euc-kr", errors="replace")
        matches = re.findall(
            r'<a[^>]*class="tltle"[^>]*>([^<]+)</a>(.*?)</tr>',
            raw,
            re.S,
        )
        for name_raw, tail in matches:
            name = html.unescape(name_raw.strip())
            nums = re.findall(r'<td[^>]*class="number"[^>]*>\s*([^<]+?)\s*</td>', tail)
            if len(nums) < 6:
                continue
            cap_str = re.sub(r"[,\s]", "", nums[5])
            try:
                cap = int(cap_str)
                if cap > 0:
                    all_rows.append((name, cap))
            except ValueError:
                continue
        time.sleep(0.3)
    if len(all_rows) < 100:
        raise RuntimeError(f"naver only parsed {len(all_rows)} rows")
    all_rows.sort(key=lambda x: -x[1])
    top5 = all_rows[:5]
    total = sum(c for _, c in all_rows)
    pct = sum(c for _, c in top5) / total * 100
    return [n for n, _ in top5], round(pct, 2), datetime.date.today().strftime("%Y-%m-%d")


def fetch_nasdaq_top10():
    """slickcharts.com/nasdaq100 HTML parse: cumulative top-10 weight."""
    html = http("https://www.slickcharts.com/nasdaq100").read().decode("utf-8", errors="replace")
    body = re.search(r"<tbody.*?</tbody>", html, re.S)
    if not body:
        raise RuntimeError("no tbody")
    rows = re.findall(r"<tr[^>]*>(.*?)</tr>", body.group(0), re.S)
    weights = []
    for row in rows:
        cells = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)
        if len(cells) < 4:
            continue
        txt = re.sub(r"<[^>]+>", "", cells[3])
        m = re.search(r"([\d.]+)", txt)
        if m:
            try:
                weights.append(float(m.group(1)))
            except ValueError:
                pass
    if len(weights) < 10:
        raise RuntimeError(f"found only {len(weights)} weights")
    top10 = sum(weights[:10])
    return round(top10, 2), datetime.date.today().strftime("%Y-%m-%d")


def main():
    cfg = json.loads(CONF.read_text(encoding="utf-8"))
    changed = False
    fetched = None
    for fn, src in (
        (fetch_kospi_top5_fdr, "FinanceDataReader KOSPI listing · 자동 갱신"),
        (fetch_kospi_top5, "KRX data.krx.co.kr MDCSTAT01501 · 자동 갱신"),
        (fetch_kospi_top5_naver, "네이버금융 KOSPI 시가총액 · 자동 갱신"),
    ):
        try:
            fetched = (fn(), src)
            break
        except Exception as e:
            print(f"{fn.__name__} failed: {e}", file=sys.stderr)
    if fetched:
        (names, pct, asof), src = fetched
        cfg["kospi"]["value_pct"] = pct
        cfg["kospi"]["asOf"] = asof
        cfg["kospi"]["top5_names"] = names
        cfg["kospi"]["source"] = src
        changed = True
        print(f"KOSPI top5 {asof}: {pct}% [{', '.join(names)}] via {src}")
    else:
        print("KOSPI all fetchers failed, keeping prior value", file=sys.stderr)
    try:
        pct, asof = fetch_nasdaq_top10()
        cfg["nasdaq"]["value_pct"] = pct
        cfg["nasdaq"]["asOf"] = asof
        cfg["nasdaq"]["source"] = "slickcharts.com/nasdaq100 · 자동 갱신"
        changed = True
        print(f"NDX top10 {asof}: {pct}%")
    except Exception as e:
        print(f"NDX fetch failed: {e}", file=sys.stderr)
    if changed:
        CONF.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("concentration.json updated")
    else:
        print("no updates")
    return 0


if __name__ == "__main__":
    sys.exit(main())
