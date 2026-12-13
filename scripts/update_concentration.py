#!/usr/bin/env python3
"""Update KOSPI top-5 and Nasdaq-100 top-10 cumulative weights in assets/data/concentration.json."""

import csv
import datetime
import io
import json
import re
import sys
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
    try:
        names, pct, asof = fetch_kospi_top5()
        cfg["kospi"]["value_pct"] = pct
        cfg["kospi"]["asOf"] = asof
        cfg["kospi"]["top5_names"] = names
        cfg["kospi"]["source"] = "KRX data.krx.co.kr MDCSTAT01501 · 자동 갱신"
        changed = True
        print(f"KOSPI top5 {asof}: {pct}% [{', '.join(names)}]")
    except Exception as e:
        print(f"KOSPI fetch failed: {e}", file=sys.stderr)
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
