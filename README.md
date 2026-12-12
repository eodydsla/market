# 마켓 데일리 체크

KOSPI·S&P 500·채권·금·비트코인·달러·나스닥·원유 대시보드와 금융 스트레스 지수를 한곳에 모은 정적 사이트입니다 (GitHub Pages).

- `/` — 모든 대시보드의 현재·단기·장기(3년) 판정을 한눈에 보는 첫 화면
- `gold/` — 금 매수 타이밍 대시보드 (`gold/data/*.json`)
- `btc/` — 비트코인 저평가·고평가 데일리 체크 (`btc/data/*.csv`)
- `kospi/` — KOSPI 종합분석 대시보드 (`kospi/data/store.json`)
- `sp500/` — S&P 500 데일리 체크 (`sp500/data/sp500.json`, 매일 예약 작업이 갱신)
- `nasdaq/` — 나스닥 종합지수 데일리 체크 (`nasdaq/data/nasdaq.json`, S&P 500 예약 작업이 함께 갱신)
- `vix/` — VIX 공포지수: 뜻(30일 예상 변동성, 연율 %)·한 달 환산(VIX÷√12)·구간 (`vix/data/vix.json`)
- `oil/` — WTI 원유 데일리 체크 (`oil/data/wti.json`)
- `stress/` — 금융 스트레스 지수 (세인트루이스 연준 STLFSI4, `stress/data/stlfsi.json`)
- `usd/` — 달러(원/달러) 데일리 체크 (KOSPI 데이터의 환율·BIS 실질실효환율 + 금 데이터의 달러인덱스)
- `bond/` — 채권(국채 금리) 데일리 체크 (KOSPI 데이터의 금리 + 금 데이터의 실질금리)
- `assets/site.css` — 모든 페이지 공통 메뉴·스타일
- `assets/calc.js` — 6개 자산의 단기·장기 3년·초장기 판정 계산 (첫 화면과 각 페이지가 같이 씀)
- `assets/longrun.js`, `longrun/longrun.json` — 초장기(수십 년) 연간 데이터와 추세 계산 (매년 1월 전년 값 추가). 초장기 기본 기간은 최근 20년(`LR.WINDOW`), 각 페이지에 10·15·20·30년·전체 결과를 함께 표시

매일 Claude 예약 작업이 각 `data/` 폴더만 갱신·커밋하면 GitHub Pages가 자동으로 다시 배포합니다.

참고용 정보이며 투자 권유가 아닙니다.
