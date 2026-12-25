/* 마켓 데일리 체크 — 모든 자산을 같은 틀로 판정
   단기(몇 주~몇 달): 단기에 영향을 주는 요인을 하나씩 유리/중립/불리로
   장기(3~5년):   가격 위치 + 현실 지표, 최근 5년 기준
   초장기(10~15년): 가격 위치(로그 추세) + 현실 지표, 최근 15년 기준
   점수는 모두 0~100 (높을수록 지금 사기에 싼 쪽). 필요: assets/longrun.js 먼저 */
(function () {
  const MK = {};
  const BASE = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/assets\/calc\.js.*$/, '') : '../';
  const get = (p, kind) => fetch(BASE + p + '?t=' + Date.now(), { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(p); return kind === 'text' ? r.text() : r.json(); });
  const clip = (v) => Math.max(0, Math.min(100, v));
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const pct = (a, v) => a.filter((x) => x < v).length / a.length * 100;
  const kDate = (s) => { const p = String(s).slice(0, 10).split('-'); return p.length === 3 ? `${+p[1]}월 ${+p[2]}일` : String(s); };
  const won = (v) => v.toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const usd = (v, d = 0) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v, d = 0) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(d);
  MK.kDate = kDate;
  MK.LONG_YEARS = 5;
  const YEAR = new Date().getUTCFullYear();

  // ---------- 공통 판정 규칙
  const LONG = (s) => s >= 80 ? ['크게 저평가', 'ok'] : s >= 60 ? ['저평가', 'ok'] : s >= 40 ? ['적정', 'neu'] : s >= 20 ? ['고평가', 'warn'] : ['크게 고평가', 'bad'];
  const ULTRA = LONG;
  const SHORT = (s) => s >= 80 ? ['강한 상승세', 'ok'] : s >= 60 ? ['상승세', 'ok'] : s >= 40 ? ['중립', 'neu'] : s >= 20 ? ['하락세', 'warn'] : ['강한 하락세', 'bad'];
  const CHEAP = (s) => s >= 60 ? ['저평가', 'ok'] : s >= 40 ? ['적정', 'neu'] : ['고평가', 'bad'];
  MK.LONG = LONG; MK.ULTRA = ULTRA; MK.SHORT = SHORT;
  const devScore = (dev) => clip(50 - dev * 5 / 6);          // 기준 대비 ±60% → 0/100
  const ratioScore = (dev) => clip(50 - dev * 5 / 3);        // 기준 대비 ±30% → 0/100
  const Tyrs = (pts, now, date, yrs) => { const tn = LR.yearFrac(date), use = pts.filter((p) => p[0] >= tn - yrs && p[0] <= tn && p[1] > 0), f = LR.fitLog(use), base = f.at(tn); return { dev: (now / base - 1) * 100, base, cagr: f.cagr }; };
  const T5 = (pts, now, date) => Tyrs(pts, now, date, MK.LONG_YEARS);
  const T10 = (pts, now, date) => Tyrs(pts, now, date, 10);
  const trendRow = (t, fmt) => R('최근 5년 로그 추세선 대비', `${sg(t.dev)}%`, `5년 추세 연 ${sg(t.cagr * 100, 1)}% · 추세가 ${fmt(t.base)}`, devScore(t.dev), '5년 평균 흐름 대비');
  const trendRow10 = (t, fmt) => R('최근 10년 로그 추세선 대비', `${sg(t.dev)}%`, `10년 추세 연 ${sg(t.cagr * 100, 1)}% · 추세가 ${fmt(t.base)}`, devScore(t.dev), '10년 평균 흐름 대비');
  const meanRow = (now, avg, txt, score, note) => R('최근 5년 평균 대비', txt, `5년 평균 ${avg}`, score, note);
  const oversold = (now, ma, thr, maName, fmt) => { if (ma == null) return null; const g = (now / ma - 1) * 100;
    return S('과매도 · 반등 여지', `${maName}보다 ${sg(g, 1)}%${fmt ? ' (' + fmt(ma) + ')' : ''}`, g <= thr ? 'ok' : 'neu',
      g <= thr ? `${maName}보다 ${Math.abs(thr)}% 넘게 빠짐 · 많이 빠진 뒤엔 되돌림 반등이 잦아요` : g <= thr / 2 ? '꽤 빠졌지만 아직 과매도는 아님' : '과매도 아님'); };
  // 초장기 = 10년·15년 두 기준의 평균 (기준 시작점 하나에 휘둘리지 않게)
  const U2 = (fn) => { const a = fn(10), b = fn(15); return { a, b, dev: (a.dev + b.dev) / 2, base: (a.base + b.base) / 2 }; };
  const u2txt = (u, unit) => `10년 기준 ${sg(u.a.dev)}%${unit || ''} · 15년 기준 ${sg(u.b.dev)}%${unit || ''}의 평균`;
  const trendU = (u, fmt) => R('최근 10~15년 로그 추세선 대비', `${sg(u.dev)}%`, `${u2txt(u)} · 추세가 약 ${fmt(u.base)}`, devScore(u.dev), '10·15년 추세 평균');
  // PER 점수: 기준 대비 20% 싸면 80점, 20% 비싸면 20점 · 한 지표가 극단(0·100)으로 치우치지 않게 10~90점으로 제한
  const peScore = (base, pe) => Math.max(10, Math.min(90, 50 + (base / pe - 1) * 150));
  // 가장 긴 기록 전체로 그은 로그 추세선 대비 (수십 년 동안 매년 비슷한 비율로 오르는 자산에만)
  const allTrend = (cl, fmt, note) => { const w = (r) => R(`장기 로그 추세선 대비 (${cl.start}년~ 전체)`, `${sg(cl.dev)}%`, `${cl.start}년~ 추세 연 ${sg(cl.cagr * 100, 1)}% · 추세가 약 ${fmt(cl.base)}`, devScore(cl.dev), note || '가장 긴 기록으로 그은 추세선'); return w(); };
  const toneScore = { ok: 100, neu: 50, warn: 0, bad: 0 };
  const S = (name, value, tone, note) => ({ name, value, tone, verdict: tone === 'ok' ? '유리' : tone === 'neu' ? '중립' : '불리', note });
  const R = (name, value, base, score, note) => { const c = LONG(score); return { name, value, base, score: Math.round(score), verdict: c[0], tone: c[1], note }; };
  const lens = (key, rows) => { const W = rows.reduce((s, r) => s + (r.w || 1), 0); return { key, title: key === 'price' ? '가격 위치' : '현실 지표', rows, score: Math.round(rows.reduce((s, r) => s + r.score * (r.w || 1), 0) / W) }; };
  // 꾸준히 오르는 비율(시가총액÷GDP 등)은 고정 평균만 보면 늘 비싸 보여서, 10~15년 평균과 10~15년 로그 추세선을 반씩 봄
  const avgTrend = (pts, now, t) => { const one = (w) => { const u = pts.filter((p) => p[0] > t - w && p[0] <= t), f = LR.fitLog(u); return { a: (now / mean(u.map((p) => p[1])) - 1) * 100, t: (now / f.at(t) - 1) * 100, base: mean(u.map((p) => p[1])), tb: f.at(t) }; };
    const x = one(10), y = one(15), devA = (x.a + y.a) / 2, devT = (x.t + y.t) / 2; return { devA, devT, avg: (x.base + y.base) / 2, trend: (x.tb + y.tb) / 2, score: (ratioScore(devA) + ratioScore(devT)) / 2 }; };
  const atRow = (name, nowTxt, at, fmt, note, w) => { const r = R(name, nowTxt || `평균 대비 ${sg(at.devA)}% · 추세 대비 ${sg(at.devT)}%`, fmt ? `10~15년 평균 ${fmt(at.avg)} 대비 ${sg(at.devA)}% · 상승 추세선 ${fmt(at.trend)} 대비 ${sg(at.devT)}% (둘을 반씩)` : `10~15년 평균 대비 ${sg(at.devA)}% · 10~15년 상승 추세선 대비 ${sg(at.devT)}% (둘을 반씩 반영)`, at.score, note); if (w) r.w = w; return r; };
  const ratioPts = (rowsA, rowsB, scale) => { const m = new Map(rowsB); return rowsA.filter((r) => m.has(r[0])).map((r) => [r[0] + 0.5, r[1] * scale / m.get(r[0])]); };
  // 과거 전체 분포 대비 현재 수준의 백분위 (낮은 분위 = 자산이 통화량 대비 싸다 = 저평가)
  const absLevel = (pts, now) => { const vals = pts.map((p) => p[1]).sort((a, b) => a - b); if (!vals.length) return { rank: 50, score: 50 }; let i = 0; while (i < vals.length && vals[i] < now) i++; const rank = vals.length > 1 ? Math.min(100, i / (vals.length - 1) * 100) : 50; return { rank, score: clip(100 - rank) }; };
  // 초장기용: 10~15년 추세선 대비 + 과거 전체 분포 대비 절대 수준, 둘을 반씩 반영한 지표 1개
  const atRowAbs = (name, pts, now, t, fmt, note, w) => { const f = LR.fitLog(pts); const devT = (now / f.at(t) - 1) * 100; const trendScore = ratioScore(devT); const lv = absLevel(pts, now); const score = (trendScore + lv.score) / 2; const start = Math.floor(pts[0][0]); const r = R(name, `${start}년~ 추세 대비 ${sg(devT)}% · 분포 하위 ${Math.round(lv.rank)}%`, `${start}년~ 로그 추세선 ${fmt ? fmt(f.at(t)) : f.at(t).toFixed(2)} · 과거 분포 ${Math.round(lv.rank)}%분위 (둘을 반씩)`, score, note); if (w) r.w = w; return r; };
  // 장기용: 최근 10년 로그 추세선 대비 비율
  const trend10Row = (name, pts, now, t, fmt, note, w) => { const u = pts.filter((p) => p[0] > t - 10 && p[0] <= t); if (u.length < 3) return null; const f = LR.fitLog(u); const dev = (now / f.at(t) - 1) * 100; const r = R(name, `10년 추세 대비 ${sg(dev)}%`, `10년 추세선 ${fmt ? fmt(f.at(t)) : f.at(t).toFixed(2)}`, devScore(dev), note); if (w) r.w = w; return r; };
  // 확장 M2(기관 MMF 포함) 시리즈 선택: 있으면 us_m2_mmf, 없으면 us_m2
  const m2ExtRows = (D) => (D.L.series.us_m2_mmf && D.L.series.us_m2_mmf.rows) || D.L.series.us_m2.rows;
  const m2ExtNow = (D) => (D.SP && D.SP.m2_ext && D.SP.m2_ext.value) || (D.SP && D.SP.m2 && D.SP.m2.value) || null;
  const m2ExtMonth = (D) => (D.SP && D.SP.m2_ext && D.SP.m2_ext.month) || (D.SP && D.SP.m2 && D.SP.m2.month) || '';
  // 종합 점수 = 모든 지표 점수의 평균(비중 반영). 관점(가격 위치·현실 지표)별 점수는 참고로만 보여줌
  const horizon = (lenses, map) => { lenses = lenses.filter((l) => l.rows.length); let s = 0, W = 0; for (const l of lenses) for (const r of l.rows) { const w = r.w || 1; s += r.score * w; W += w; }
    const score = Math.round(s / W), v = map(score); return { lenses, score, label: v[0], tone: v[1], weight: W }; };
  const shortOf = (rows, lead) => { const sc = Math.round(mean(rows.map((r) => toneScore[r.tone]))), v = SHORT(sc); return { rows, score: sc, label: v[0], tone: v[1], lead }; };
  const trendTone = (now, m50, m200, up) => {
    if (m50 == null || m200 == null) return ['—', 'neu'];
    const above = now > m50 && now > m200, below = now < m50 && now < m200;
    if (above) return [up ? '상승 추세' : '금리 상승 추세', up ? 'ok' : 'warn'];
    if (below) return [up ? '하락 추세' : '금리 하락 추세', up ? 'warn' : 'ok'];
    return ['방향 탐색', 'neu']; };
  const ratioVs = (rowsA, rowsB, scale, nowA, nowB, years) => {
    const m = new Map(rowsB), use = rowsA.filter((r) => m.has(r[0]) && (!years || r[0] >= YEAR - years)).map((r) => r[1] * scale / m.get(r[0]));
    const avg = mean(use), cur = nowA / nowB; return { avg, cur, dev: (cur / avg - 1) * 100 }; };
  const daily = (St, col, keys) => { const out = []; for (const body of Object.values((St && St[col]) || {})) for (const [d, v] of Object.entries(body || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && v) { const r = { d }; let any = false; for (const k of keys) { r[k] = typeof v[k] === 'number' ? v[k] : null; if (r[k] != null) any = true; } if (any) out.push(r); } return out.sort((a, b) => (a.d < b.d ? -1 : 1)); };
  const back = (a, d, days) => a.filter((r) => r.d <= new Date(new Date(d).getTime() - days * 864e5).toISOString().slice(0, 10)).pop();
  const since = (a, d, years) => a.filter((r) => r.d >= new Date(new Date(d).getTime() - years * 365.25 * 864e5).toISOString().slice(0, 10));
  const maOf = (a, k, n) => a.length >= n ? mean(a.slice(-n).map((r) => r[k])) : null;

  MK.load = (need) => {
    const want = new Set((need || ['gold', 'btc', 'kospi', 'sp500', 'usd', 'bond', 'nasdaq', 'wti', 'stress']).map((x) => x.startsWith('bond') ? 'bond' : x));
    const n = (k) => want.has(k);
    const store = (n('kospi') || n('usd') || n('bond') || n('sp500') || n('nasdaq')) ? get('kospi/data/store.json').catch(() => null) : Promise.resolve(null);
    const goldF = (n('gold') || n('bond') || n('usd') || n('sp500') || n('btc') || n('nasdaq') || n('wti')) ? Promise.all(['indicators', 'bottom', 'history', 'brief'].map((f) => get(`gold/data/${f}.json`))).catch(() => null) : Promise.resolve(null);
    const btcF = n('btc') ? Promise.all([get('btc/data/loss_history.csv', 'text'), get('btc/data/onchain.json').catch(() => null)]).catch(() => null) : Promise.resolve(null);
    const spF = (n('sp500') || n('gold') || n('btc') || n('bond') || n('nasdaq')) ? get('sp500/data/sp500.json').catch(() => null) : Promise.resolve(null);
    const ndF = n('nasdaq') ? get('nasdaq/data/nasdaq.json').catch(() => null) : Promise.resolve(null);
    const marginF = (n('nasdaq') || n('sp500')) ? get('nasdaq/data/finra_margin.json').catch(() => null) : Promise.resolve(null);
    const concF = (n('nasdaq') || n('kospi')) ? get('assets/data/concentration.json').catch(() => null) : Promise.resolve(null);
    const vxF = (n('sp500') || n('nasdaq') || n('vix') || n('wti')) ? get('vix/data/vix.json').catch(() => null) : Promise.resolve(null);
    const wtF = n('wti') ? get('oil/data/wti.json').catch(() => null) : Promise.resolve(null);
    const fsF = n('stress') ? get('stress/data/stlfsi.json').catch(() => null) : Promise.resolve(null);
    return Promise.all([LR.load(), store, goldF, btcF, spF, ndF, vxF, wtF, fsF, marginF, concF]).then(([L, St, G, B, SP, ND, VX, WT, FS, FM, CC]) => ({ L, S: St, G: G && { ind: G[0], bot: G[1], hist: G[2], brief: G[3] }, B: B && B[0], OC: B && B[1], SP, ND, FM, CC, VX, WT, FS }));
  };
  const gRow = (D, id) => D.G && (D.G.ind.rows || []).find((r) => r.id === id);
  // 비선형 금리 점수: 2% 이하 100 · 3.5% 50 · 5% 20 · 10% 이상 0
  const rateScore = (y) => { if (y <= 2) return 100; if (y <= 3.5) return 100 - (y - 2) * 100 / 3; if (y <= 5) return 50 - (y - 3.5) * 20; if (y <= 10) return 20 - (y - 5) * 4; return 0; };
  // 한국 국고채 비선형: 1.5% 이하 100 · 2.5% 50 · 3.5% 20 · 6% 이상 0
  const krRateScore = (y) => { if (y <= 1.5) return 100; if (y <= 2.5) return 100 - (y - 1.5) * 50; if (y <= 3.5) return 50 - (y - 2.5) * 30; if (y <= 6) return 20 - (y - 3.5) * 8; return 0; };
  const concRow = (D, key) => { const C = D.CC && D.CC[key]; if (!C) return null;
    const v = C.value_pct, th = C.thresholds, lo = th.low, mid = th.mid, hi = th.high;
    const score = v <= lo ? 100 : v <= mid ? 100 - (v - lo) * 50 / (mid - lo) : v <= hi ? 50 - (v - mid) * 50 / (hi - mid) : 0;
    return R(C.label, `${v.toFixed(1)}% (${C.asOf})`, `평상시 ${mid}% · ${hi}%↑ 0점`, clip(score), '쏠릴수록 소수 종목이 지수를 좌우');
  };
  const usMarginRow = (D) => { const FM = D.FM; if (!FM || !FM.monthly || FM.monthly.length < 13) return null;
    const m = FM.monthly, last = m[m.length - 1], prev = m[m.length - 13], yoy = (last[1] / prev[1] - 1) * 100;
    return R('미국 신용융자 잔고 (FINRA) · 전년 대비', `${sg(yoy, 1)}%`, `${last[0]} $${(last[1]/1000).toFixed(2)}T · +30%↑ 과열 · −20%↓ 해소`, clip(50 - yoy * 50 / 30), '빚투 전년비 · 많이 늘수록 과열'); };
  // VIX: vix.json(매일 갱신) 우선, 없으면 금 데이터의 공포지수 행
  const vixOf = (D) => D.VX && typeof D.VX.value === 'number' ? { value: D.VX.value, display: `${D.VX.value.toFixed(2)} (${kDate(D.VX.asOf)})` } : gRow(D, 'risk');
  const vixRow = (D, note) => { const v = vixOf(D); return v && S('공포지수 (VIX)', `${v.display} · 한 달 약 ±${(v.value / Math.sqrt(12)).toFixed(1)}% 예상`, v.value >= 30 ? 'warn' : v.value >= 20 ? 'neu' : 'ok', note || '20 미만 안정 · 20~30 경계 · 30 넘으면 불안'); };
  // 월평균 + 아직 월평균이 없는 달은 그달 종가 평균
  const monthsOf = (P) => { const byM = new Map(P.monthly.map((r) => [r[0], r[1]])), dm = {}; for (const [d, x] of P.daily || []) (dm[d.slice(0, 7)] = dm[d.slice(0, 7)] || []).push(x);
    for (const [m, x] of Object.entries(dm)) if (!byM.has(m)) byM.set(m, mean(x)); return [...byM.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)); };
  MK.monthsOf = monthsOf;

  const A = {};
  // ---------------- 금
  A.gold = (D) => {
    const I = D.G.ind.rows || [], Bt = D.G.bot.rows || [], H = D.G.hist.rows || [], br = (D.G.brief.rows || [])[0];
    const price = H[H.length - 1].gold_close, pr = I.find((r) => r.id === 'price'), asOf = (pr && pr.asOf) || (br && br.date);
    const RECORD = 5594.8, dd = (price / RECORD - 1) * 100;
    const b = (id) => Bt.find((r) => r.id === id) || {}, gi = (id) => I.find((r) => r.id === id) || {};
    const t4 = (r) => r.score >= 60 ? 'ok' : r.score >= 30 ? 'neu' : 'warn', s5 = (r) => r.score > 0 ? 'ok' : r.score < 0 ? 'warn' : 'neu';
    const shortRows = [
      S('가격 추세 (이동평균선)', b('price_turn').display, t4(b('price_turn')), '50·100·200일선 위로 올라서야 반전'),
      H.length >= 10 && oversold(price, mean(H.slice(-10).map((r) => r.gold_close)), -10, '10개월 평균'),
      (() => { const dt = b('dxy_turn'), lv = (gi('dxy').value) || 0, high = lv >= 105, tone = dt.score >= 60 ? 'ok' : dt.score >= 30 ? 'neu' : (high ? 'neu' : 'warn'); return S('달러 방향', dt.display + (high ? ` · 수준 ${lv.toFixed(1)} (높음)` : ''), tone, high ? '수준이 이미 높아 꺾이면 금에 가장 유리' : '달러가 꺾이면 금에 유리'); })(),
      S('실질금리 방향', b('ry_turn').display, t4(b('ry_turn')), '실질금리가 꺾이면 금에 유리'),
      S('연준 금리 기대', b('fed_turn').display || gi('fed').display, b('fed_turn').score != null ? t4(b('fed_turn')) : s5(gi('fed')), '인하 기대가 커지면 금에 유리'),
      S('투자 자금 (금 ETF)', gi('etf').display, s5(gi('etf')), '자금이 다시 들어오면 유리'),
      S('투기 포지션 (CFTC)', gi('cot').display, s5(gi('cot')), '투기 매수가 많이 줄어 있으면 유리'),
      S('중앙은행 매입', gi('cb').display, s5(gi('cb')), '중앙은행 매입은 하단을 받쳐줌')].filter(Boolean);
    const m2eNow = m2ExtNow(D), m2eRows = m2ExtRows(D), m2eMonth = m2ExtMonth(D), ry = gi('real_yield');
    const goldRatioPts = m2eNow ? ratioPts(D.L.series.gold.rows, m2eRows, 1) : null;
    const goldRatioNow = m2eNow ? price / m2eNow : null;
    const tq = LR.yearFrac(asOf);
    const cb = gi('cb'), cbRow = cb.display ? R('중앙은행 금 매입 (구조적 수요)', cb.display, cb.change || '', clip(50 + (cb.score || 0) * 20), '중앙은행 꾸준한 매입은 고가 지지') : null;
    const dxy = gi('dxy'), dxyRow = dxy.value ? R('달러인덱스 (DXY · 절대 수준)', `${dxy.value.toFixed(2)}`, '90↓ 0점 · 100 50점 · 110↑ 100점', clip(50 + (dxy.value - 100) * 5), '달러 강할수록 금값 눌림 · 반대로 장기 저평가') : null;
    const goldLong10 = goldRatioPts && trend10Row('금값 ÷ 미국 확장 통화량 (M2+기관MMF)', goldRatioPts, goldRatioNow, tq, null, '10년 추세선 대비 비율');
    const long = horizon([
      lens('price', (() => { const pts = D.L.series.gold.rows.map((r) => [r[0] + 0.5, r[1]]).concat([[LR.yearFrac(H[0].month + '-01') + H.length / 24, mean(H.map((r) => r.gold_close))]]); return [trendRow(T5(pts, price, asOf), (v) => usd(v)), trendRow10(T10(pts, price, asOf), (v) => usd(v))]; })()),
      lens('real', [
        dxyRow, goldLong10, cbRow].filter(Boolean))], LONG);
    const pc = LR.calc.gold(D.L, price, asOf);
    const rAvgG = (mean(D.L.series.us_real10.rows.filter((r) => r[0] >= YEAR - 10).map((r) => r[1])) + mean(D.L.series.us_real10.rows.filter((r) => r[0] >= YEAR - 15).map((r) => r[1]))) / 2;
    const goldUltra = goldRatioPts && atRowAbs('금값 ÷ 미국 확장 통화량 (M2+기관MMF)', goldRatioPts, goldRatioNow, tq, null, `연준 Z.1 기준 · M2 밖 일부 MMF 포함 · ${m2eMonth}`);
    const ultra = horizon([
      lens('price', [trendU(U2((w) => LR.calc.gold(D.L, price, asOf, w)), (v) => usd(v)), allTrend(LR.calc.gold(D.L, price, asOf, 0), (v) => usd(v), '금 태환이 끝난 1971년 이후 전체 추세 (명목 가격)')]),
      lens('real', [goldUltra, cbRow].filter(Boolean))], ULTRA);
    return { id: 'gold', name: '금', href: 'gold/', asOf, price, chart: pc, sens: LR.sens((w) => LR.calc.gold(D.L, price, asOf, w)),
      now: { text: usd(price, 1), sub: `사상 최고가 대비 ${sg(dd)}%` },
      short: shortOf(shortRows), long, ultra,
      headline: br ? br.headline : '', spark: H.slice(-12).map((r) => r.gold_close), sparkCap: '금값 최근 12개월' };
  };
  // ---------------- 비트코인
  A.btc = (D) => {
    const rows = D.B.trim().split('\n').slice(1).map((l) => l.split(',')).filter((c) => c[0] && isFinite(parseFloat(c[1]))).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const last = rows[rows.length - 1], loss = parseFloat(last[1]);
    const P = rows.filter((r) => r[2]).map((r) => ({ d: r[0], p: +r[2] })), LP = P[P.length - 1];
    const cutoff = new Date(new Date(last[0]).getTime() - 7 * 864e5).toISOString().slice(0, 10), wk = [...rows].reverse().find((r) => r[0] <= cutoff), d7 = wk ? loss - parseFloat(wk[1]) : null;
    const dP = P.filter((r) => r.d >= '2024-11-20'), m50 = dP.length >= 50 ? mean(dP.slice(-50).map((r) => r.p)) : null, m200 = dP.length >= 200 ? mean(dP.slice(-200).map((r) => r.p)) : null;
    const tt = trendTone(LP.p, m50, m200, true), p30 = back(P, LP.d, 30), ch30 = p30 ? (LP.p / p30.p - 1) * 100 : null;
    const shortRows = [
      S('가격 추세 (50·200일선)', m50 ? `${usd(LP.p)} · 50일선 ${usd(m50)} · 200일선 ${m200 ? usd(m200) : '—'}` : usd(LP.p), tt[1], tt[0]),
      S('30일 가격 변화', ch30 == null ? '—' : `${sg(ch30, 1)}%`, ch30 == null ? 'neu' : ch30 > 5 ? 'ok' : ch30 < -5 ? 'warn' : 'neu', '최근 한 달 흐름'),
      oversold(LP.p, m200, -25, '200일선'),
      S('손실 비율 1주 변화', d7 == null ? '—' : `${sg(d7, 1)}%p`, d7 == null ? 'neu' : d7 > 2 ? 'warn' : d7 < -2 ? 'ok' : 'neu', '오르면 물린 사람이 늘어나는 중 · 내리면 회복 중')];
    const fed = gRow(D, 'fed'); if (fed) shortRows.push(S('연준 금리 기대', fed.display, fed.score > 0 ? 'ok' : fed.score < 0 ? 'warn' : 'neu', '돈이 풀릴 기대가 커지면 위험자산에 유리'));
    const gb = (id) => D.G && (D.G.bot.rows || []).find((r) => r.id === id), t4 = (r) => r.score >= 60 ? 'ok' : r.score >= 30 ? 'neu' : 'warn';
    const dT = gb('dxy_turn'), rT = gb('ry_turn'), vx = gRow(D, 'risk');
    if (dT) shortRows.push(S('달러 방향 (DXY)', dT.display, t4(dT), '달러가 꺾이면 위험자산·비트코인에 유리'));
    if (rT) shortRows.push(S('실질금리 방향', rT.display, t4(rT), '실질금리가 내려가면 유동성 자산에 유리'));
    if (vx) shortRows.push(S('공포지수 (VIX)', vx.display, vx.value >= 30 ? 'warn' : vx.value >= 20 ? 'neu' : 'ok', '위험회피가 커지면 비트코인도 같이 빠지는 경우가 많아요'));
    const EF = D.OC && D.OC.etf_flow, ed = EF ? Object.entries(EF.daily || {}).sort((p, q) => (p[0] < q[0] ? -1 : 1)) : [];
    if (ed.length) { const l5 = ed.slice(-5), s5 = l5.reduce((t, r) => t + r[1], 0), mk = ed[ed.length - 1][0].slice(0, 7), mtd = ed.filter((r) => r[0].startsWith(mk)).reduce((t, r) => t + r[1], 0), b = (v) => `${v >= 0 ? '+' : '−'}$${Math.abs(v) >= 1000 ? (Math.abs(v) / 1000).toFixed(2) + 'B' : Math.round(Math.abs(v)) + 'M'}`;
      shortRows.push(S('현물 ETF 순유입 (미국)', `최근 5거래일 ${b(s5)} (${kDate(l5[0][0])}~${kDate(l5[l5.length - 1][0])}) · ${+mk.slice(5)}월 누적 ${b(mtd)}`, s5 >= 500 ? 'ok' : s5 <= -500 ? 'warn' : 'neu', '기관·개인 자금이 ETF로 들어오면 현물 매수 · 5거래일 ±5억 달러가 기준')); }
    const FR = D.OC && D.OC.funding;
    if (FR && typeof FR.value === 'number') { const ann = FR.value * 3 * 365;
      shortRows.push(S('선물 펀딩비', `${FR.value >= 0 ? '+' : ''}${FR.value.toFixed(4)}% / 8시간 (연 ${sg(ann, 1)}%) · ${kDate(FR.date)}`, FR.value >= 0.03 ? 'warn' : FR.value < 0 ? 'ok' : 'neu',
        FR.value >= 0.03 ? '롱이 큰 비용을 내며 몰림 = 과열 · 청산 연쇄 위험' : FR.value < 0 ? '숏이 돈을 내는 상태 = 비관 우세 · 숏 청산 반등 여지' : '보통 수준 (+0.01%/8시간 안팎이 평상시)')); }
    const SC = D.OC && D.OC.stablecoin;
    if (SC && typeof SC.value === 'number') { const c90 = SC.ch90_pct, c30 = SC.ch30_pct;
      shortRows.push(S('스테이블코인 시가총액 (중기 · 대기 자금)', `$${SC.value.toFixed(1)}B (${kDate(SC.asOf)}) · 30일 ${sg(c30, 1)}% · 90일 ${sg(c90, 1)}%`, c90 >= 3 ? 'ok' : c90 <= -3 ? 'warn' : 'neu',
        c90 >= 3 ? '코인 시장에 들어올 대기 자금이 늘어나는 중 = 몇 달 단위로 매수 여력 증가' : c90 <= -3 ? '대기 자금이 빠져나가는 중 = 몇 달 단위로 매수 여력 감소' : '대기 자금 변화가 크지 않음 · 90일 ±3%가 기준')); }
    const p5 = since(P, LP.d, MK.LONG_YEARS), ath = Math.max(...p5.map((r) => r.p)), athR = p5.find((r) => r.p === ath), dd = (LP.p / ath - 1) * 100;
    const byY = {}; for (const r of P) (byY[+r.d.slice(0, 4)] = byY[+r.d.slice(0, 4)] || []).push(r.p);
    const btcYR = Object.entries(byY).filter(([y]) => +y < YEAR).map(([y, x]) => [+y, mean(x)]);
    const btcM2eNow = m2ExtNow(D), btcM2eMonth = m2ExtMonth(D);
    const btcRatioPts = btcM2eNow ? ratioPts(btcYR, m2ExtRows(D), 1) : null;
    const btcRatioNow = btcM2eNow ? LP.p / btcM2eNow : null;
    const btcTq = LR.yearFrac(LP.d);
    const P14 = P.filter((r) => r.d >= new Date(new Date(LP.d).getTime() - 1400 * 864e5).toISOString().slice(0, 10)), wkB = {};
    for (const r of P14) { const k = Math.floor(new Date(r.d).getTime() / (7 * 864e5)); (wkB[k] = wkB[k] || []).push(r.p); }
    const w200 = Object.keys(wkB).length >= 150 ? mean(Object.values(wkB).map(mean)) : null, wRatio = w200 ? LP.p / w200 : null;
    const wRow = w200 && R('200주 이동평균 대비', `${wRatio.toFixed(2)}배`, `200주 평균 약 ${usd(w200)} · 바닥 1배, 고점 3~5배`, clip(100 - (wRatio - 0.8) / 2.2 * 100), '반감기 한 바퀴 평균');
    const mv = D.OC && D.OC.mvrv, mvRow = mv && R('MVRV (시가총액 ÷ 실현가치)', `${mv.value}`, `${mv.date} · 실현가격 약 ${usd(LP.p / mv.value)}`, clip(100 - (mv.value - 0.8) / 2.7 * 100), '1 미만=전체 평균 손실 · 고점 3.5+');
    const lossScore = loss <= 55 ? clip(loss / 55 * 60) : clip(60 + (loss - 55) / 15 * 40);
    const btcLong10 = btcRatioPts && trend10Row('비트코인 ÷ 미국 확장 통화량 (M2+기관MMF)', btcRatioPts, btcRatioNow, btcTq, null, '10년 추세선 대비');
    const long = horizon([
      lens('price', (() => { const pts = P.map((r) => [LR.yearFrac(r.d), r.p]); return [trendRow(T5(pts, LP.p, LP.d), (v) => usd(v)), trendRow10(T10(pts, LP.p, LP.d), (v) => usd(v))]; })()),
      lens('real', [mvRow, wRow, btcLong10].filter(Boolean).concat([R('UTXO 손실 비율 (보유자 단가 대비)', `${loss.toFixed(1)}%`, '55%↑ 역사적 바닥권', lossScore, '산 가격 미만으로 든 비율')]
))], LONG);
    const pw = LR.btcPower(P.map((r) => [r.d, r.p])), fair = pw.fair(LP.d), dev = (LP.p / fair - 1) * 100;
    const all = rows.filter((r) => r[0] >= `${YEAR - LR.WINDOW}`).map((r) => parseFloat(r[1])), lp = pct(all, loss);
    const ultra = horizon([
      lens('price', [R('장기 로그 추세선(파워 법칙) 대비', `${sg(dev)}%`, `추세가 약 ${usd(fair)} · 2013년~`, devScore(dev))]),
      lens('real', [mvRow, wRow].filter(Boolean).concat(btcRatioPts ? [atRowAbs('비트코인 ÷ 미국 확장 통화량 (M2+기관MMF)', btcRatioPts, btcRatioNow, btcTq, null, `연준 Z.1 기준 · M2 밖 일부 MMF 포함 · ${btcM2eMonth}`)] : []).concat([R(`UTXO 손실 비율 · 최근 ${LR.WINDOW}년 중 위치`, `${loss.toFixed(1)}%`, `${rows.find((r) => r[0] >= `${YEAR - LR.WINDOW}`)[0].slice(0, 4)}년~ 중 낮았던 때 ${Math.round(lp)}%`, lp)]))], ULTRA);
    return { id: 'btc', name: '비트코인', href: 'btc/', asOf: last[0], price: LP.p, power: pw, fair,
      now: { text: usd(LP.p), sub: `손실 상태 UTXO ${loss.toFixed(1)}%` },
      short: shortOf(shortRows), long, ultra,
      headline: `UTXO 중 ${loss.toFixed(1)}%가 산 가격보다 싼 손실 상태예요.`, spark: rows.slice(-90).map((r) => parseFloat(r[1])), sparkCap: '손실 비율 최근 90개 기록' };
  };
  // ---------------- KOSPI
  A.kospi = (D) => {
    const KRm0 = () => (D.S.macro || {}).kr || {};
    const St = D.S, keys = Object.keys(St.assess || {}), km = keys.filter((k) => k.startsWith('M-')).sort().pop(), kd = keys.filter((k) => k.startsWith('D-')).sort().pop();
    const a = St.assess[kd] || St.assess[km] || {}, v = a.valuation || (St.assess[km] || {}).valuation || {};
    const K = []; for (const body of Object.values(St.kospi || {})) for (const [d, x] of Object.entries(body || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && x && typeof x.c === 'number') K.push({ d, c: x.c });
    K.sort((p, q) => (p.d < q.d ? -1 : 1)); const LK = K[K.length - 1];
    const m50 = maOf(K, 'c', 50), m200 = maOf(K, 'c', 200), tt = trendTone(LK.c, m50, m200, true), f = (x) => Math.round(x).toLocaleString('ko-KR');
    const fM = keys.filter((k) => k.startsWith('M-')).sort().reverse().map((k) => St.assess[k].forecast).find((x) => x && x.rows);
    const shortRows = [S('KOSPI 추세 (50·200일선)', `${f(LK.c)} · 50일선 ${m50 ? f(m50) : '—'} · 200일선 ${m200 ? f(m200) : '—'}`, tt[1], tt[0]), oversold(LK.c, m200, -15, '200일선')].filter(Boolean)
      .concat(fM ? fM.rows.filter((r) => r.name !== '수출액').slice(0, 6).map((r) => S(r.name, String(r.value || '').replace(/\s*\(.*\)$/, ''), r.tone === 'ok' ? 'ok' : r.tone === 'bad' ? 'warn' : 'neu', r.verdict)) : []);
    // 신용융자 잔고 (빚투): 고점 근처에서 늘면 과열, 고점에서 크게 줄고 한 달 새 급감하면 반대매매가 지나간 바닥 신호
    const CR = St.credit && St.credit.daily ? Object.entries(St.credit.daily).filter(([d, x]) => x && typeof x.total === 'number').map(([d, x]) => ({ d, v: x.total })).sort((p, q) => (p.d < q.d ? -1 : 1)) : [];
    if (CR.length) { const c = CR[CR.length - 1], pk = St.credit.peak || CR.reduce((m, r) => (r.v > m.v ? r : m)), pv = pk.total || pk.v, m1 = back(CR, c.d, 28), ch = m1 ? (c.v / m1.v - 1) * 100 : null, fromPk = (c.v / pv - 1) * 100;
      const km = Object.keys(KRm0()).filter((m) => KRm0()[m] && typeof KRm0()[m].mcap === 'number' && typeof KRm0()[m].kospi === 'number').sort().pop(), cap = km ? KRm0()[km].mcap * LK.c / KRm0()[km].kospi : null;
      const tone = fromPk > -10 && ch != null && ch > 5 ? 'warn' : fromPk <= -25 && ch != null && ch <= -5 ? 'ok' : fromPk <= -25 ? 'neu' : fromPk > -10 ? 'warn' : 'neu';
      shortRows.push(S('신용융자 잔고 (빚투)', `${c.v.toFixed(1)}조원 (${kDate(c.d)}) · 고점 대비 ${sg(fromPk)}%${ch != null ? ` · 한 달 ${sg(ch, 1)}%` : ''}${cap ? ` · 시총의 ${(c.v / cap * 100).toFixed(2)}%` : ''}`, tone,
        tone === 'ok' ? `고점(${kDate(pk.date)} ${pv.toFixed(1)}조)에서 크게 줄고 한 달 새 급감 · 반대매매가 한 차례 지나간 뒤라 바닥 근처 신호인 경우가 많아요` : tone === 'warn' ? '빚내서 산 돈이 고점 근처에서 늘어나는 중 · 급락 때 반대매매 물량이 커질 수 있어요' : '고점에서 많이 줄었지만 한 달 새 급감은 아님 · 과열도 바닥 신호도 아님')); }
    // 외국인 순매수 (코스피, 이번 달 누적)
    const FO = St.foreign && St.foreign.month ? St.foreign : null, fmK = FO ? Object.keys(FO.month).sort() : [];
    if (fmK.length) { const cm = fmK[fmK.length - 1], cur = FO.month[cm], pm = fmK.length > 1 ? FO.month[fmK[fmK.length - 2]] : null, jo = (x) => `${x > 0 ? '+' : '−'}${(Math.abs(x) / 10000).toFixed(1)}조`;
      const lastD = Object.keys(FO.daily || {}).sort().pop(), ld = lastD ? FO.daily[lastD] : null;
      shortRows.push(S('외국인 순매수 (코스피)', `${+cm.slice(5)}월 누적 ${jo(cur.net)}원${cur.through ? ` (${kDate(cur.through)}까지)` : ''}${ld != null ? ` · ${kDate(lastD)} 하루 ${jo(ld)}` : ''}${pm ? ` · 전달 ${jo(pm.net)}` : ''}`,
        cur.net >= 10000 ? 'ok' : cur.net <= -10000 ? 'warn' : 'neu', '외국인이 사면 지수를 끌어올리고, 대량 매도가 이어지면 하락 압력 · 이번 달 ±1조원이 기준')); }
    const mon = Object.entries((St.macro || {}).kr || {}).filter(([m, x]) => /^\d{4}-\d{2}$/.test(m) && x && typeof x.kospi === 'number').map(([m, x]) => ({ d: m + '-28', c: x.kospi }));
    const ser = mon.concat(K).sort((p, q) => (p.d < q.d ? -1 : 1)), s5 = since(ser, LK.d, MK.LONG_YEARS), hi = Math.max(...s5.map((r) => r.c)), dd = (LK.c / hi - 1) * 100;
    const vt = (t) => t === 'ok' ? 80 : t === 'bad' ? 15 : 50;
    const valRows = (v.items || []).map((r) => R(r.name, String(r.value || '').replace(/\s*\(.*\)$/, ''), r.base || '', vt(r.tone)));
    const KRm = (St.macro || {}).kr || {}, pm = Object.keys(KRm).filter((m) => /^\d{4}-\d{2}$/.test(m) && KRm[m] && typeof KRm[m].per === 'number' && typeof KRm[m].kospi === 'number').sort();
    const perRow = (yrs) => { if (!pm.length) return null; const lm = pm[pm.length - 1], perNow = KRm[lm].per * LK.c / KRm[lm].kospi, use = pm.filter((m) => !yrs || m >= `${YEAR - yrs}`), avg = mean(use.map((m) => KRm[m].per));
      return R('PER (이익 대비 주가)', `${perNow.toFixed(1)}배`, `${use[0].slice(0, 4)}년~ 평균 ${avg.toFixed(1)}배`, peScore(avg, perNow), '평균 아래면 저평가'); };
    const per5 = perRow(MK.LONG_YEARS), perAll = perRow(0);
    // 수출 대비 KOSPI (경기 사이클 · 3~5년 이익 프록시) → 장기
    const expRow = valRows.find((r) => /수출/.test(r.name));
    // 국고채 10년 절대 수준: 2% 이하 100점 · 3% 50점 · 4% 이상 0점
    const km10 = Object.keys(KRm).filter((m) => /^\d{4}-\d{2}$/.test(m) && KRm[m] && typeof KRm[m].k10 === 'number').sort();
    const kErpRow = km10.length ? (() => { const lm = km10[km10.length - 1], k10 = KRm[lm].k10;
      return R('국고채 10년 금리 (절대 수준)', `${k10.toFixed(2)}%`, `${lm} · 1.5%↓ 100 · 2.5% 50 · 3.5% 20 · 6%↑ 0`, krRateScore(k10), '금리 낮을수록 주식 유리'); })() : null;
    // 최근 5년 월평균 분포 중 위치
    const m5 = mon.filter((r) => r.d >= `${YEAR - 5}`), m5v = m5.map((r) => r.c), p5K = m5v.length ? pct(m5v, LK.c) : 50;
    const pctRow = m5v.length ? R('최근 5년 가격 분포 중 위치', `하위 ${Math.round(p5K)}%`, `5년 월평균 ${m5v.length}개 중 지금보다 쌌던 달 ${Math.round(p5K)}%`, 100 - p5K, '낮을수록 최근 5년 중 싼 편') : null;
    const long = horizon([
      lens('price', (() => { const pts = mon.map((r) => [LR.yearFrac(r.d), r.c]); return [trendRow(T5(pts, LK.c, LK.d), f), trendRow10(T10(pts, LK.c, LK.d), f)]; })()),
      lens('real', [per5, kErpRow, expRow, concRow(D, 'kospi')].filter(Boolean))], LONG);
    const yr = {}; for (const r of mon) (yr[+r.d.slice(0, 4)] = yr[+r.d.slice(0, 4)] || []).push(r.c);
    const oe = new Map(D.L.series.kr_share.rows), ratios = Object.entries(yr).filter(([y, x]) => x.length === 12 && oe.has(+y)).map(([y, x]) => mean(x) / oe.get(+y)), scale = ratios.length ? mean(ratios) : 20;
    const pc = LR.calc.kospi(D.L, LK.c, LK.d, scale);
    // KOSPI PBR: 한국거래소 PBR 기준점 사이를 로그 보간한 주당순자산으로 월말·오늘 PBR 추정 (KOSPI 페이지 PBR 밴드와 같은 방식)
    const AN = Object.entries(((St.macro || {}).val || {}).anchors || {}).filter(([d, x]) => x && x.pbr > 0 && x.k > 0).map(([d, x]) => ({ t: Date.parse(d), lb: Math.log(x.k / x.pbr), d, pbr: x.pbr })).sort((p, q) => p.t - q.t);
    const bookAt = (t) => { if (t <= AN[0].t) return Math.exp(AN[0].lb); const L = AN[AN.length - 1]; if (t >= L.t) return Math.exp(L.lb); for (let i = 1; i < AN.length; i++) { const p = AN[i - 1], q = AN[i]; if (t <= q.t) return Math.exp(p.lb + (q.lb - p.lb) * (t - p.t) / (q.t - p.t)); } };
    const pbrRow = AN.length >= 2 ? (() => { const hist = Object.keys(KRm).filter((m) => m >= '2017-01' && KRm[m] && typeof KRm[m].kospi === 'number').sort().map((m) => KRm[m].kospi / bookAt(Date.parse(m + '-28'))), now = LK.c / bookAt(Date.parse(LK.d));
      const sorted = [...hist].sort((p, q) => p - q), med = sorted[Math.floor(sorted.length / 2)], rank = hist.filter((x) => x < now).length / hist.length * 100, below1 = hist.filter((x) => x < 1).length / hist.length * 100;
      return R('KOSPI PBR (순자산 대비 주가)', `${now.toFixed(2)}배`, `2017년~ 중간값 ${med.toFixed(2)}배 · 지금보다 낮았던 달 ${Math.round(rank)}%`, clip(100 - rank), '1배 아래면 청산가치 미만'); })() : null;
    const ultra = horizon([
      lens('price', [trendU(U2((w) => LR.calc.kospi(D.L, LK.c, LK.d, scale, w)), f), allTrend(LR.calc.kospi(D.L, LK.c, LK.d, scale, 0), f)]),
      lens('real', (valRows.length ? valRows.filter((r) => !/수출/.test(r.name)).map((r) => Object.assign({}, r, { note: '2017년~ 기준' })) : [R('밸류에이션', '—', '', 50)]).concat([pbrRow].filter(Boolean)))], ULTRA);
    return { id: 'kospi', name: 'KOSPI', href: 'kospi/', asOf: LK.d, price: LK.c, chart: pc, sens: LR.sens((w) => LR.calc.kospi(D.L, LK.c, LK.d, scale, w)),
      now: { text: f(LK.c), sub: `${kDate(LK.d)} 종가` },
      short: shortOf(shortRows), long, ultra,
      headline: v.comment || a.headline || '', spark: K.slice(-120).map((r) => r.c), sparkCap: 'KOSPI 최근 120거래일' };
  };
  // ---------------- S&P 500
  A.sp500 = (D) => {
    const P = D.SP, close = P.close, rec = P.record, dd = (close / rec.value - 1) * 100;
    const U = daily(D.S, 'ust', ['y10']).filter((r) => r.y10 != null), y10 = U.length ? U[U.length - 1].y10 : null;
    const pe = P.fwd_pe, ey = 100 / pe.value, erp = y10 != null ? ey - y10 : null;
    const byM = new Map(P.monthly.map((r) => [r[0], r[1]])), dm = {}; for (const [d, x] of P.daily || []) (dm[d.slice(0, 7)] = dm[d.slice(0, 7)] || []).push(x);
    for (const [m, x] of Object.entries(dm)) if (!byM.has(m)) byM.set(m, mean(x));
    const M = [...byM.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)), ma10 = M.length >= 10 ? mean(M.slice(-10).map((r) => r[1])) : null;
    const fed = gRow(D, 'fed'), pcr = P.putcall;
    const shortRows = [
      S('지수 추세 (10개월선)', ma10 ? `${Math.round(close).toLocaleString('en-US')} · 10개월선 ${Math.round(ma10).toLocaleString('en-US')}` : '—', !ma10 ? 'neu' : close > ma10 ? 'ok' : 'warn', !ma10 ? '' : close > ma10 ? '10개월선 위 = 상승 추세 유지' : '10개월선 아래 = 하락 추세'),
      ma10 && oversold(close, ma10, -10, '10개월선'),
      S('국채 대비 주식 보상 (위험 프리미엄)', erp == null ? '—' : `${sg(erp, 2)}%p`, erp == null ? 'neu' : erp >= 3 ? 'ok' : erp >= 1 ? 'neu' : 'warn', `이익수익률 ${ey.toFixed(2)}% − 미 10년 ${y10 != null ? y10.toFixed(2) : '—'}%`),
      fed && S('연준 금리 기대', fed.display, fed.score > 0 ? 'ok' : fed.score < 0 ? 'warn' : 'neu', '인하 기대가 커지면 주식에 유리'),
      vixRow(D),
      pcr && S('풋/콜 비율 (주식 옵션)', `${pcr.equity.toFixed(2)}${pcr.total ? ' · 전체 ' + pcr.total.toFixed(2) : ''} (${kDate(pcr.asOf)})`, pcr.equity >= 0.8 ? 'ok' : pcr.equity <= 0.5 ? 'warn' : 'neu',
        pcr.equity >= 0.8 ? '하락에 거는 풋이 많음 = 공포 과다 · 거꾸로 반등 여지' : pcr.equity <= 0.5 ? '콜만 몰림 = 낙관 과열 · 거꾸로 조심' : '0.5~0.8 보통 · 0.8 넘으면 공포 과다(반등 여지), 0.5 아래면 낙관 과열')].filter(Boolean);
    const sc = P.annual_avg['2025'] / D.L.series.us_share.rows.find((r) => r[0] === 2025)[1];
    const rv = (yrs) => ({ g: P.gdp ? ratioVs(D.L.series.us_share.rows, D.L.series.us_gdp.rows, sc, close, P.gdp.value, yrs) : null, m: P.m2 ? ratioVs(D.L.series.us_share.rows, D.L.series.us_m2.rows, sc, close, P.m2.value, yrs) : null });
    const r5 = rv(MK.LONG_YEARS), ra = rv(10), rb = rv(15), r15 = { g: ra.g && rb.g ? { dev: (ra.g.dev + rb.g.dev) / 2 } : null, m: ra.m && rb.m ? { dev: (ra.m.dev + rb.m.dev) / 2 } : null };
    const spM2eNow = m2ExtNow(D), spM2eMonth = m2ExtMonth(D), spTq = LR.yearFrac(P.asOf);
    const spRatioPts = spM2eNow ? ratioPts(D.L.series.us_share.rows, m2ExtRows(D), sc) : null;
    const spRatioNow = spM2eNow ? close / spM2eNow : null;
    const spLong10 = spRatioPts && trend10Row('지수 ÷ 미국 확장 통화량 (M2+기관MMF)', spRatioPts, spRatioNow, spTq, null, '10년 추세선 대비');
    const long = horizon([
      lens('price', (() => { const pts = M.map((r) => [LR.yearFrac(r[0] + '-15'), r[1]]), fm = (v) => Math.round(v).toLocaleString('en-US');
        return [trendRow(T5(pts, close, P.asOf), fm), trendRow10(T10(pts, close, P.asOf), fm)]; })()),
      lens('real', [R('선행 PER (이익 대비)', `${pe.value}배`, `최근 25년 평균 ${pe.avg25}배 · 10년 평균 ${pe.avg10}배`, peScore(pe.avg25, pe.value), '앞 12개월 예상 이익 기준'),
        y10 != null && R('미국 10년 국채 금리 (절대 수준)', `${y10.toFixed(2)}%`, `2%↓ 100 · 3.5% 50 · 5% 20 · 10%↑ 0 · 비선형`, rateScore(y10), '금리 낮을수록 주식 유리'),
        usMarginRow(D),
        spLong10,
      ].filter(Boolean))], LONG);
    const pc = LR.calc.sp500price(D.L, close, P.asOf, sc);
    const BQ = P.buffett && P.buffett.quarterly || [], bf = BQ.length && P.buffett.sp_at_q ? (() => { const L = BQ[BQ.length - 1], now = L[1] * close / P.buffett.sp_at_q.value, y = +L[0].slice(0, 4),
      avg = (yrs) => mean(BQ.filter((r) => +r[0].slice(0, 4) > y - yrs).map((r) => r[1])), a10 = avg(10), a15 = avg(15); return { now, q: L[0], qv: L[1], a10, a15, dev: ((now / a10 - 1) * 100 + (now / a15 - 1) * 100) / 2 }; })() : null;
    // 버핏지수 계열: 원조(GDP)와 보완 지표 4개를 모두 보여주되, 합쳐서 지표 1개 비중
    const tq = LR.yearFrac(P.asOf), qx = (q) => +q.slice(0, 4) + (+q.slice(-1) - 1) / 4 + 0.125;
    const fam = []; if (bf) { const BV = P.buffett.variants || {}, mul = close / P.buffett.sp_at_q.value, last = (k) => BQ.length && (k === 'gdp' ? BQ : BV[k]);
      const defs = [['gdp', '버핏지수 (시가총액 ÷ GDP)', (v) => `${Math.round(v)}%`, '경제 규모에 비해 미국 주식 전체가 얼마나 비싼가'],
        ['gnp', '시가총액 ÷ GNP (버핏 원래 방식)', (v) => `${Math.round(v)}%`, '해외에서 번 소득까지 포함 · 버핏이 2001년에 처음 쓴 기준'],
        ['fed', '시가총액 ÷ (GDP + 연준 자산)', (v) => `${Math.round(v)}%`, '연준이 푼 유동성만큼 주가가 높아진 몫을 걸러냄'],
        ['gva', '시가총액 ÷ 기업 부가가치 (허스먼)', (v) => `${v.toFixed(2)}배`, '비금융 기업이 실제로 만든 부가가치 대비 · 해외 매출 왜곡을 줄임'],
        ['tobin', '토빈 Q (시가총액 ÷ 기업 순자산)', (v) => `${v.toFixed(2)}배`, '기업 자산을 새로 사는 값(대체 원가) 대비 · 1을 넘으면 비쌈']];
      const ok = defs.filter((d) => last(d[0]) && last(d[0]).length > 40);
      for (const [k, name, fmt, note] of ok) { const Q = last(k), L = Q[Q.length - 1], now = L[1] * mul, at = avgTrend(Q.map((r) => [qx(r[0]), r[1]]), now, tq);
        fam.push(atRow(name, fmt(now), at, fmt, `${note} · ${L[0]} ${fmt(L[1])}에 그 뒤 S&P 변동을 곱한 추정 · ${ok.length}개가 합쳐서 지표 1개 비중`, 1 / ok.length)); } }
    const spM2eUltra = spRatioPts && atRowAbs('지수 ÷ 미국 확장 통화량 (M2+기관MMF)', spRatioPts, spRatioNow, spTq, null, `연준 Z.1 기준 · M2 밖 일부 MMF 포함 · ${spM2eMonth}`);
    const peU = pe.avg10 && pe.avg15 ? (pe.avg10 + pe.avg15) / 2 : null;
    const ultra = horizon([
      lens('price', [trendU(U2((w) => LR.calc.sp500price(D.L, close, P.asOf, sc, w)), (v) => Math.round(v).toLocaleString('en-US')), allTrend(LR.calc.sp500price(D.L, close, P.asOf, sc, 0), (v) => Math.round(v).toLocaleString('en-US'))]),
      lens('real', fam.concat([spM2eUltra]).filter(Boolean))], ULTRA);
    return { id: 'sp500', name: 'S&P 500', href: 'sp500/', asOf: P.asOf, price: close, chart: pc, sens: LR.sens((w) => LR.calc.sp500price(D.L, close, P.asOf, sc, w)), erp, y10, ey,
      now: { text: Math.round(close).toLocaleString('en-US'), sub: `최고점 대비 ${sg(dd, 1)}% · 올해 ${sg(P.ytd_pct, 1)}%` },
      short: shortOf(shortRows), long, ultra,
      headline: `선행 PER ${pe.value}배로 이익 대비로는 10년 평균보다 싸지만, 경제 규모(GDP)·통화량(M2) 대비로는 비싼 편이에요.`,
      spark: M.slice(-24).map((r) => r[1]), sparkCap: 'S&P 500 월평균 최근 2년' };
  };
  // ---------------- 나스닥 종합지수
  A.nasdaq = (D) => {
    const P = D.ND, SP = D.SP, close = P.close, rec = P.record, dd = (close / rec.value - 1) * 100, M = monthsOf(P), ma10 = M.length >= 10 ? mean(M.slice(-10).map((r) => r[1])) : null;
    const f = (v) => Math.round(v).toLocaleString('en-US'), fed = gRow(D, 'fed');
    let rel = null; if (SP) { const SM = new Map(monthsOf(SP)), k = M.map((r) => r[0]).filter((m) => SM.has(m)); if (k.length >= 4) { const a = k[k.length - 1], b = k[k.length - 4], NM = new Map(M); rel = ((NM.get(a) / SM.get(a)) / (NM.get(b) / SM.get(b)) - 1) * 100; } }
    const shortRows = [
      S('지수 추세 (10개월선)', ma10 ? `${f(close)} · 10개월선 ${f(ma10)}` : '—', !ma10 ? 'neu' : close > ma10 ? 'ok' : 'warn', !ma10 ? '' : close > ma10 ? '10개월선 위 = 상승 추세 유지' : '10개월선 아래 = 하락 추세'),
      ma10 && oversold(close, ma10, -12, '10개월선'),
      S('최고점 대비', `${sg(dd, 1)}% (최고 ${f(rec.value)}, ${kDate(rec.date)})`, dd <= -20 ? 'ok' : dd <= -10 ? 'neu' : 'neu', dd <= -20 ? '20% 넘게 빠진 약세장 구간 · 과거엔 나눠 사기 좋은 때가 많았어요' : dd <= -10 ? '10% 넘게 빠진 조정 구간' : '고점 근처'),
      rel != null && S('S&P 500 대비 상대 강도 (3개월)', `${sg(rel, 1)}%`, rel > 2 ? 'ok' : rel < -2 ? 'warn' : 'neu', '기술주가 시장보다 강한지 · 약해지면 기술주 쏠림이 풀리는 중'),
      vixRow(D, '나스닥은 변동성이 커서 VIX가 오를 때 더 크게 빠지는 편'),
      fed && S('연준 금리 기대', fed.display, fed.score > 0 ? 'ok' : fed.score < 0 ? 'warn' : 'neu', '금리 인하 기대는 성장주(기술주)에 특히 유리')].filter(Boolean);
    const rv = (yrs) => ({ g: SP && SP.gdp ? ratioVs(D.L.series.nasdaq.rows, D.L.series.us_gdp.rows, 1, close, SP.gdp.value, yrs) : null, m: SP && SP.m2 ? ratioVs(D.L.series.nasdaq.rows, D.L.series.us_m2.rows, 1, close, SP.m2.value, yrs) : null });
    const r5 = rv(MK.LONG_YEARS), ra = rv(10), rb = rv(15), r15 = { g: ra.g && rb.g ? { dev: (ra.g.dev + rb.g.dev) / 2 } : null, m: ra.m && rb.m ? { dev: (ra.m.dev + rb.m.dev) / 2 } : null };
    const FP = P.fwd_pe, peN = FP ? FP.value * close / FP.close_at : null;
    const U10 = daily(D.S, 'ust', ['y10']).filter((r) => r.y10 != null), y10 = U10.length ? U10[U10.length - 1].y10 : null, erpN = peN && y10 != null ? 100 / peN - y10 : null;
    const TP = P.trailing_pe, peT = TP ? TP.value * close / TP.close_at : null;
    const peRow = peN && (() => { const sF = peScore(FP.median, peN), sT = peT ? peScore(TP.median, peT) : null, sc = sT == null ? sF : (sF + sT) / 2;
      return R('나스닥100 선행 PER · 최근 25년(2001년~) 중앙값 대비', `선행 ${peN.toFixed(1)}배${peT ? ` · 후행 ${peT.toFixed(1)}배` : ''}`,
        `선행 중앙값 ${FP.median}배${peT ? ` · 후행 중앙값 ${TP.median}배` : ''}`, sc, '선행=예상 이익, 후행=실제 이익 · 10~90점'); })();
    const erpRow = y10 != null && R('미국 10년 국채 금리 (절대 수준)', `${y10.toFixed(2)}%`, `2%↓ 100 · 3.5% 50 · 5% 20 · 10%↑ 0 · 비선형`, rateScore(y10), '성장주는 금리에 특히 민감');
    const marginRow = usMarginRow(D);
    const ndTq = LR.yearFrac(P.asOf);
    const ndM2eNow = m2ExtNow(D), ndM2eMonth = m2ExtMonth(D);
    const ndRatioPts = ndM2eNow ? ratioPts(D.L.series.nasdaq.rows, m2ExtRows(D), 1) : null;
    const ndRatioNow = ndM2eNow ? close / ndM2eNow : null;
    const ndLong10 = ndRatioPts && trend10Row('지수 ÷ 미국 확장 통화량 (M2+기관MMF)', ndRatioPts, ndRatioNow, ndTq, null, '10년 추세선 대비');
    const long = horizon([
      lens('price', (() => { const pts = M.map((r) => [LR.yearFrac(r[0] + '-15'), r[1]]); return [trendRow(T5(pts, close, P.asOf), f), trendRow10(T10(pts, close, P.asOf), f)]; })()),
      lens('real', [peRow, erpRow, marginRow, concRow(D, 'nasdaq'), ndLong10].filter(Boolean))], LONG);
    const pc = LR.calc.nasdaq(D.L, close, P.asOf);
    const Ud = U2((w) => LR.calc.nasdaq(D.L, close, P.asOf, w));
    const gat = SP && SP.gdp && avgTrend(ratioPts(D.L.series.nasdaq.rows, D.L.series.us_gdp.rows, 1), close / SP.gdp.value, ndTq);
    const ndM2eUltra = ndRatioPts && atRowAbs('지수 ÷ 미국 확장 통화량 (M2+기관MMF)', ndRatioPts, ndRatioNow, ndTq, null, `연준 Z.1 기준 · M2 밖 일부 MMF 포함 · ${ndM2eMonth}`);
    const ultra = horizon([
      lens('price', [trendU(Ud, f), allTrend(LR.calc.nasdaq(D.L, close, P.asOf, 0), f, '기록이 있는 1972년 이후 전체 추세 · 닷컴 거품기도 포함')]),
      lens('real', [gat && atRow('지수 ÷ 미국 명목 GDP (나스닥판 버핏지수)', null, gat, null, '경제 규모 대비 · 기술주 비중이 꾸준히 커져 와서 상승 추세선도 함께 봄'),
        ndM2eUltra,
        ].filter(Boolean))], ULTRA);
    return { id: 'nasdaq', name: '나스닥', href: 'nasdaq/', asOf: P.asOf, price: close, chart: pc, sens: LR.sens((w) => LR.calc.nasdaq(D.L, close, P.asOf, w)), dd, rel, M,
      now: { text: f(close), sub: `최고점 대비 ${sg(dd, 1)}% · 올해 ${sg(P.ytd_pct, 1)}%` },
      short: shortOf(shortRows), long, ultra,
      headline: `최고점보다 ${Math.abs(dd).toFixed(1)}% ${dd < 0 ? '아래' : '위'}예요. 10~15년 상승 추세선보다 ${Math.abs(Math.round(Ud.dev))}% ${Ud.dev < 0 ? '아래라 가격만 보면 싼 편이지만' : '위라 가격도 비싼 편이고'}, 경제 규모(GDP)·통화량(M2)에 비해서는 ${gat && gat.score < 40 ? '여전히 비싼 편이에요' : '평균 근처예요'}.${peN ? ` 이익 대비(선행 PER 약 ${peN.toFixed(1)}배)로는 2001년 이후 중앙값(${FP.median}배)보다 조금 싸요.` : ''}`,
      spark: M.slice(-24).map((r) => r[1]), sparkCap: '나스닥 월평균 최근 2년' };
  };
  // ---------------- WTI 원유 (원유를 사는 입장: 쌀수록 높은 점수)
  // 가격 위치 = 명목 가격의 평균·분포 대비 / 현실 지표 = 물가를 뺀 실질 가격, 생산 원가(셰일 손익분기). 재고는 단기 수급 요인.
  A.wti = (D) => {
    const P = D.WT, close = P.close, M = monthsOf(P), ma10 = M.length >= 10 ? mean(M.slice(-10).map((r) => r[1])) : null, f = (v) => '$' + v.toFixed(2), f0 = (v) => '$' + Math.round(v);
    const Dd = (P.daily || []).map((r) => ({ d: r[0], p: r[1] })), m1 = back(Dd, P.asOf, 30), ch = m1 ? (close / m1.p - 1) * 100 : null;
    const gH = D.G && D.G.hist.rows, gold = gH && gH.length ? gH[gH.length - 1].gold_close : null;
    const inv = P.inventory, be = P.breakeven;
    const shortRows = [
      S('가격 추세 (10개월선)', ma10 ? `${f(close)} · 10개월선 ${f(ma10)}` : '—', !ma10 ? 'neu' : close > ma10 ? 'ok' : 'warn', !ma10 ? '' : close > ma10 ? '10개월선 위 = 오름세' : '10개월선 아래 = 내림세'),
      ch != null && S('1개월 변화', `${sg(ch, 1)}% (${kDate(m1.d)} ${f(m1.p)} 대비)`, ch > 5 ? 'ok' : ch < -5 ? 'warn' : 'neu', '최근 한 달 흐름'),
      ma10 && oversold(close, ma10, -15, '10개월선'),
      inv && S('미국 원유 재고 (5년 평균 대비)', `${inv.value.toFixed(1)}백만 배럴 · ${sg(inv.vs5y_pct, 1)}% (${kDate(inv.week)} 주)`, inv.vs5y_pct <= -3 ? 'ok' : inv.vs5y_pct >= 3 ? 'warn' : 'neu', '재고가 평균보다 적으면 공급이 빠듯해 가격을 받쳐 주고, 많으면 누름 · ±3%가 기준'),
      vixRow(D, '위험회피가 커지면 경기 둔화 우려로 유가도 같이 빠지는 편')].filter(Boolean);
    const fromM = (yrs) => `${+P.asOf.slice(0, 4) - yrs}${P.asOf.slice(4, 7)}`;
    const use5 = M.filter((r) => r[0] > fromM(MK.LONG_YEARS)).map((r) => r[1]), a5 = mean(use5), dev5 = (close / a5 - 1) * 100, p5 = pct(use5, close);
    // 실질 가격: 연평균 가격을 지금 물가(최신 CPI)로 환산
    const C = new Map(D.L.series.us_cpi.rows), cpiNow = P.cpi ? P.cpi.value : D.L.series.us_cpi.rows[D.L.series.us_cpi.rows.length - 1][1];
    const realRows = D.L.series.wti.rows.filter((r) => C.has(r[0])).map((r) => [r[0], r[1] * cpiNow / C.get(r[0])]);
    const ravg = (yrs) => { const y1 = +P.asOf.slice(0, 4), u = realRows.filter((r) => !yrs || r[0] >= y1 - yrs).map((r) => r[1]); return mean(u); };
    const r10 = ravg(10), r15 = ravg(15), rAll = ravg(0), rDev = ((close / r10 - 1) * 100 + (close / r15 - 1) * 100) / 2, rAllDev = (close / rAll - 1) * 100, rPct = pct(realRows.map((r) => r[1]), close);
    const beRow = be && R('셰일 손익분기 대비', `손익분기의 ${(close / be.value).toFixed(2)}배`, `손익분기 약 $${be.value} · 1배 100점 · 1.25배 50점 · 1.5배 0점`,
      clip(50 - (close / (be.value * 1.25) - 1) * 250), '손익분기 근처면 바닥 · 크게 넘으면 증산 유인');
    const long = horizon([
      lens('price', [R('최근 5년 평균 대비', `${sg(dev5)}%`, `5년 월평균 ${f(a5)}`, devScore(dev5), '원유는 평균 회귀 성향')]),
      lens('real', [beRow].filter(Boolean))], LONG);
    const U = U2((w) => LR.calc.wti(D.L, close, P.asOf, w)), pc = LR.calc.wti(D.L, close, P.asOf);
    const ultra = horizon([
      lens('price', [R('최근 10~15년 평균 대비', `${sg(U.dev)}%`, `${u2txt(U)} · 평균 약 ${f(U.base)}`, devScore(U.dev), '10·15년 평균과 비교')]),
      lens('real', [R('실질 가격 · 10~15년 평균 대비', `${sg(rDev)}%`, `10년 평균 ${f0(r10)} · 15년 평균 ${f0(r15)}`, devScore(rDev), '물가 반영 실질 가격'),
        R('실질 가격 · 1986년~ 장기', `${sg(rAllDev)}%`, `1986~ 평균 ${f0(rAll)} · 지금보다 쌌던 해 ${Math.round(rPct)}%`, devScore(rAllDev), '40년 실질 평균')].filter(Boolean))], ULTRA);
    const og = gold ? ratioVs(D.L.series.wti.rows, D.L.series.gold.rows, 1, close, gold, MK.LONG_YEARS) : null;
    return { id: 'wti', name: 'WTI 원유', href: 'oil/', asOf: P.asOf, price: close, chart: pc, sens: LR.sens((w) => LR.calc.wti(D.L, close, P.asOf, w)), M, ch, gold, og, real: { r10, r15, rAll, rDev, rAllDev },
      now: { text: f(close), sub: `배럴당 · ${ch != null ? `한 달 ${sg(ch, 1)}%` : ''}` },
      short: shortOf(shortRows), long, ultra,
      headline: (() => { const y1 = Dd.filter((r) => r.d >= `${+P.asOf.slice(0, 4) - 1}${P.asOf.slice(4)}`), hi = y1.length ? y1.reduce((m, r) => (r.p > m.p ? r : m)) : null;
        return `배럴당 ${f(close)}로 5년 평균(${f(a5)})보다 ${Math.abs(Math.round(dev5))}% ${dev5 >= 0 ? '높고' : '낮고'}, 물가를 감안하면 10~15년 평균보다 ${Math.abs(Math.round(rDev))}% ${rDev >= 0 ? '비싸요' : '싸요'}.${hi && hi.p > close * 1.05 ? ` 최근 고점(${kDate(hi.d)} ${f(hi.p)})보다는 ${Math.round((1 - close / hi.p) * 100)}% 내려왔어요.` : ''}${be ? ` 셰일 손익분기(약 $${be.value})보다는 ${Math.round((close / be.value - 1) * 100)}% 높아요.` : ''}`; })(),
      spark: M.slice(-24).map((r) => r[1]), sparkCap: 'WTI 월평균 최근 2년' };
  };
  // ---------------- 달러 (원화로 달러를 사는 입장)
  A.usd = (D) => {
    const St = D.S, FX = daily(St, 'fx', ['usd']).filter((r) => r.usd != null), L = FX[FX.length - 1];
    const m50 = maOf(FX, 'usd', 50), m200 = maOf(FX, 'usd', 200), tt = trendTone(L.usd, m50, m200, true), u1 = back(FX, L.d, 30), ch = u1 ? (L.usd / u1.usd - 1) * 100 : null;
    const dxy = gRow(D, 'dxy');
    const T = daily(St, 'months', ['kr', 'us']); let lk = null, lu = null; const SP = T.map((r) => { if (r.kr != null) lk = r.kr; if (r.us != null) lu = r.us; return { d: r.d, s: lk != null && lu != null ? lu - lk : null }; }).filter((r) => r.s != null);
    const sN = SP[SP.length - 1], s1 = sN && back(SP, sN.d, 30), dS = s1 ? (sN.s - s1.s) * 100 : null;
    const shortRows = [
      S('환율 추세 (50·200일선)', `${won(L.usd)}원 · 50일선 ${won(m50)} · 200일선 ${won(m200)}`, tt[1], tt[0].replace('상승', '달러 상승').replace('하락', '달러 하락')),
      S('1개월 변화', ch == null ? '—' : `${sg(ch, 1)}%`, ch == null ? 'neu' : ch > 1 ? 'ok' : ch < -1 ? 'warn' : 'neu', '달러 값의 최근 한 달 흐름'),
      dxy && S('달러인덱스 (DXY) 흐름', `${dxy.display}${dxy.change ? ' · ' + dxy.change : ''}`, dxy.score < 0 ? 'ok' : dxy.score > 0 ? 'warn' : 'neu', '달러가 전 세계적으로 강하면 원/달러도 오르기 쉬움'),
      dS != null && S('한미 30년 금리차 변화 (미국 − 한국)', `${Math.round(sN.s * 100)}bp · 1개월 ${sg(dS)}bp`, dS > 5 ? 'ok' : dS < -5 ? 'warn' : 'neu', '미국 금리가 더 높아질수록 달러에 힘')].filter(Boolean);
    const f5 = since(FX, L.d, MK.LONG_YEARS), v5 = f5.map((r) => r.usd), mx = Math.max(...v5), mn = Math.min(...v5), avg5 = mean(v5);
    const Rr = (St.reer || {}).kr || {}, rk = Object.keys(Rr).filter((k) => /^\d{4}-\d{2}$/.test(k)).sort(), rk5 = rk.filter((k) => k >= `${YEAR - MK.LONG_YEARS}`), reL = Rr[rk[rk.length - 1]], re5 = mean(rk5.map((k) => Rr[k])), reAll = mean(rk.map((k) => Rr[k]));
    const reDev5 = (reL / re5 - 1) * 100, reDevAll = (reL / reAll - 1) * 100;
    const KRu = (St.macro || {}).kr || {}, tm = Object.keys(KRu).filter((m) => /^\d{4}-\d{2}$/.test(m) && KRu[m] && typeof KRu[m].exp === 'number' && typeof KRu[m].imp === 'number').sort();
    const TB = tm.slice(11).map((m, i) => ({ m, v: tm.slice(i, i + 12).reduce((x, k) => x + KRu[k].exp - KRu[k].imp, 0) }));
    const tbRow = (yrs) => { if (!TB.length) return null; const now = TB[TB.length - 1], use = TB.filter((r) => !yrs || r.m >= `${YEAR - yrs}`), avg = mean(use.map((r) => r.v));
      return R('무역수지 (최근 12개월 합계)', `${Math.round(now.v).toLocaleString('ko-KR')}억 달러`, `${now.m}까지 · ${use[0].m.slice(0, 4)}년~ 평균 ${Math.round(avg).toLocaleString('ko-KR')}억 달러`, clip(50 - (now.v - avg) / 500 * 25), '무역수지 흑자 많으면 원화 강세'); };
    const gapH = SP.length ? SP : [], gk = new Map(D.L.series.kr30.rows), gapA = D.L.series.us30.rows.filter((r) => gk.has(r[0])).map((r) => ({ y: r[0], s: r[1] - gk.get(r[0]) }));
    const gapRow = (yrs) => { if (!gapH.length) return null; const now = gapH[gapH.length - 1].s, avg = yrs === MK.LONG_YEARS ? mean(since(gapH, gapH[gapH.length - 1].d, yrs).map((r) => r.s)) : mean(gapA.filter((r) => r.y >= YEAR - yrs).map((r) => r.s)), from = yrs === MK.LONG_YEARS ? '5년' : `${gapA.filter((r) => r.y >= YEAR - yrs)[0].y}년~`;
      return R('한미 30년 금리차 (미국 − 한국)', `${sg(now, 2)}%p`, `${from} 평균 ${sg(avg, 2)}%p`, clip(50 + (now - avg) * 25), '미 금리 가산 → 달러 유리'); };
    const long = horizon([
      lens('price', [meanRow(L.usd, won(avg5) + '원', `${won(L.usd)}원 (${sg((L.usd / avg5 - 1) * 100, 1)}%)`, devScore((L.usd / avg5 - 1) * 200), `환율은 오르는 자산이 아니라 평균과 비교 · 5년 범위 ${won(mn)}~${won(mx)}원`)]),
      lens('real', [R('원화 실질가치 (BIS 실질실효환율)', `${reL.toFixed(1)}`, `5년 평균 ${re5.toFixed(1)} 대비 ${sg(reDev5, 1)}%`, clip(50 + reDev5 * 5), '원화가 실질적으로 강할수록 달러가 쌈'), tbRow(MK.LONG_YEARS), gapRow(MK.LONG_YEARS)].filter(Boolean))], LONG);
    const pc = LR.calc.usdkrw(D.L, L.usd, L.d);
    const ultra = horizon([
      lens('price', [(() => { const u = U2((w) => LR.calc.usdkrw(D.L, L.usd, L.d, w)); return R('최근 10~15년 평균 대비', `${sg(u.dev)}%`, `${u2txt(u)} · 평균 약 ${Math.round(u.base).toLocaleString('ko-KR')}원`, devScore(u.dev * 2), '환율은 평균 회귀'); })()]),
      lens('real', [R('원화 실질가치 (BIS 실질실효환율)', `${reL.toFixed(1)}`, `${rk[0].slice(0, 4)}년~ 평균 ${reAll.toFixed(1)} 대비 ${sg(reDevAll, 1)}%`, clip(50 + reDevAll * 5), '2017년~ 평균과 비교'), tbRow(0), gapRow(LR.WINDOW)].filter(Boolean))], ULTRA);
    return { id: 'usd', name: '달러', href: 'usd/', asOf: L.d, price: L.usd, chart: pc, sens: LR.sens((w) => LR.calc.usdkrw(D.L, L.usd, L.d, w)),
      now: { text: won(L.usd) + '원', sub: '원/달러 매매기준율' },
      short: shortOf(shortRows), long, ultra,
      headline: `원/달러 ${won(L.usd)}원. 최근 5년 범위(${won(mn)}~${won(mx)}원) 안에서의 위치와 원화 실질가치를 함께 봐요.`,
      spark: FX.slice(-250).map((r) => r.usd), sparkCap: '원/달러 최근 1년' };
  };
  // ---------------- 채권 (장기채 30년물)
  const bondCommon = (D, key) => {
    const T = daily(D.S, 'months', [key]).filter((r) => r[key] != null), L = T[T.length - 1];
    const m50 = maOf(T, key, 50), m200 = maOf(T, key, 200), tt = trendTone(L[key], m50, m200, false), b1 = back(T, L.d, 30), ch = b1 ? (L[key] - b1[key]) * 100 : null;
    const t5 = since(T, L.d, MK.LONG_YEARS).map((r) => r[key]), p5 = pct(t5, L[key]);
    return { T, L, y: L[key], m50, m200, tt, ch, p5, avg5: mean(t5) };
  };
  A.bond_us = (D) => {
    const c = bondCommon(D, 'us'), fed = gRow(D, 'fed'), bei = gRow(D, 'breakeven'), ry = gRow(D, 'real_yield');
    const U10 = daily(D.S, 'ust', ['y10']).filter((r) => r.y10 != null), m10 = new Map(U10.map((r) => [r.d, r.y10])), TS = c.T.filter((r) => m10.has(r.d)).map((r) => ({ d: r.d, s: r.us - m10.get(r.d) }));
    const a10 = new Map(D.L.series.us10.rows), tsL = D.L.series.us30.rows.filter((r) => r[0] >= YEAR - LR.WINDOW && a10.has(r[0])).map((r) => r[1] - a10.get(r[0]));
    const U3 = daily(D.S, 'ust', ['m3']).filter((r) => r.m3 != null), m3m = new Map(U3.map((r) => [r.d, r.m3])), CS = c.T.filter((r) => m3m.has(r.d)).map((r) => ({ d: r.d, s: r.us - m3m.get(r.d), m3: m3m.get(r.d) }));
    const cs = CS.length ? { now: CS[CS.length - 1].s, m3: CS[CS.length - 1].m3, avg5: mean(since(CS, CS[CS.length - 1].d, MK.LONG_YEARS).map((r) => r.s)), avgAll: mean(CS.map((r) => r.s)), from: CS[0].d.slice(0, 4) } : null;
    const GD = D.L.series.us_gdp.rows, gm = new Map(GD), a30 = new Map(D.L.series.us30.rows), gH = GD.filter((r) => gm.has(r[0] - 1) && a30.has(r[0])).map((r) => ({ y: r[0], s: a30.get(r[0]) - (r[1] / gm.get(r[0] - 1) - 1) * 100 }));
    let gg = null; if (D.SP && D.SP.gdp && gm.has(YEAR - 1)) { const q = D.SP.gdp.quarter, tq = +q.slice(0, 4) + (+q.slice(-1) - 0.5) / 4, g = (Math.pow(D.SP.gdp.value / gm.get(YEAR - 1), 1 / (tq - (YEAR - 0.5))) - 1) * 100;
      gg = { g, now: c.y - g, avg5: mean(gH.filter((r) => r.y >= YEAR - MK.LONG_YEARS).map((r) => r.s)), avgL: mean(gH.filter((r) => r.y >= YEAR - LR.WINDOW).map((r) => r.s)) }; }
    const ts = TS.length ? { now: TS[TS.length - 1].s, avg5: mean(since(TS, TS[TS.length - 1].d, MK.LONG_YEARS).map((r) => r.s)), avgL: tsL.length ? mean(tsL) : 0 } : null;
    const shortRows = [
      S('30년 금리 추세 (50·200일선)', `${c.y.toFixed(2)}% · 50일선 ${c.m50.toFixed(2)}% · 200일선 ${c.m200.toFixed(2)}%`, c.tt[1], c.tt[0] + ' · 금리가 오르면 장기채 가격은 약세'),
      S('1개월 금리 변화', c.ch == null ? '—' : `${sg(c.ch)}bp`, c.ch == null ? 'neu' : c.ch > 10 ? 'warn' : c.ch < -10 ? 'ok' : 'neu', '30년물은 금리 1%p에 가격이 약 15% 안팎 움직여요'),
      fed && S('연준 금리 기대', fed.display, fed.score < 0 ? 'warn' : fed.score > 0 ? 'ok' : 'neu', '인하 기대가 커지면 채권에 유리'),
      bei && S('기대인플레이션 (10년 BEI)', bei.display, bei.score > 0 ? 'warn' : bei.score < 0 ? 'ok' : 'neu', '물가 기대가 오르면 장기채에 불리')].filter(Boolean);
    const long = horizon([
      lens('price', [meanRow(c.y, c.avg5.toFixed(2) + '%', `${c.y.toFixed(2)}% (${sg((c.y - c.avg5) * 100)}bp)`, clip(50 + (c.y - c.avg5) * 25), '금리가 평균보다 높을수록 채권이 쌈 · 1%p 높으면 75점')]),
      lens('real', [ry && R('실질금리 (물가 뺀 금리, 10년 TIPS)', ry.display, '2.5% 이상이면 100점', clip(ry.value / 2.5 * 100), '실질금리 높으면 채권 저평가'),
        ts && R('기간 가산 폭 (30년 − 10년 금리)', `${sg(ts.now, 2)}%p`, `5년 평균 ${sg(ts.avg5, 2)}%p`, clip(50 + (ts.now - ts.avg5) * 50), '길게 묶는 대가 · 평균 +0.5%p면 75점'),
        cs && R('단기금리 대비 가산 폭 (30년 − 3개월)', `${sg(cs.now, 2)}%p`, `3개월 ${cs.m3.toFixed(2)}% · 5년 평균 ${sg(cs.avg5, 2)}%p`, clip(50 + (cs.now - cs.avg5) * 25), '단기금리 대비 가산 · +1%p면 75점'),
        gg && R('명목 성장률 대비 (30년 − 명목 GDP 성장률)', `${sg(gg.now, 2)}%p`, `명목 GDP 성장 연 ${gg.g.toFixed(1)}% · 5년 평균 ${sg(gg.avg5, 2)}%p`, clip(50 + (gg.now - gg.avg5) * 25), '금리 > 성장률이면 채권 저평가')].filter(Boolean))], LONG);
    const pc = LR.calc.us30(D.L, c.y, c.L.d);
    const rs = D.L.series.us_real10.rows.filter((r) => r[0] >= YEAR - LR.WINDOW), rAvg = mean(rs.map((r) => r[1]));
    const ultra = horizon([
      lens('price', [(() => { const u = U2((w) => LR.calc.us30(D.L, c.y, c.L.d, w)); return R('최근 10~15년 평균 금리 대비', `${c.y.toFixed(2)}%`, `10년 평균 ${u.a.base.toFixed(2)}% · 15년 평균 ${u.b.base.toFixed(2)}%`, clip(50 + (c.y - u.base) * 25), '평균 +1%p=75점, +2%p=100점'); })()]),
      lens('real', [ry && R(`실질금리 · 최근 ${LR.WINDOW}년 평균 대비`, ry.display, `${rs[0][0]}년~ 평균 ${rAvg.toFixed(2)}%`, clip(50 + (ry.value - rAvg) * 25), '실질금리가 평균보다 높을수록 채권이 쌈'),
        ts && R('기간 가산 폭 (30년 − 10년 금리)', `${sg(ts.now, 2)}%p`, `${YEAR - LR.WINDOW}년~ 평균 ${sg(ts.avgL, 2)}%p`, clip(50 + (ts.now - ts.avgL) * 50), '길게 묶는 대가'),
        cs && R('단기금리 대비 가산 폭 (30년 − 3개월)', `${sg(cs.now, 2)}%p`, `${cs.from}년~ 평균 ${sg(cs.avgAll, 2)}%p`, clip(50 + (cs.now - cs.avgAll) * 25), '일별 자료가 2017년부터라 그 기간과 비교'),
        gg && R('명목 성장률 대비 (30년 − 명목 GDP 성장률)', `${sg(gg.now, 2)}%p`, `${YEAR - LR.WINDOW}년~ 평균 ${sg(gg.avgL, 2)}%p`, clip(50 + (gg.now - gg.avgL) * 25), '금리 > 성장률이면 채권 저평가')].filter(Boolean))], ULTRA);
    return { id: 'bond_us', name: '미국채 30년', tenor: '장기채 · 30년물', href: 'bond/', asOf: c.L.d, price: c.y, chart: pc, sens: LR.sens((w) => LR.calc.us30(D.L, c.y, c.L.d, w)), inv: true,
      now: { text: `${c.y.toFixed(2)}%`, sub: `미국 30년 국채 · ${kDate(c.L.d)}` },
      short: shortOf(shortRows), long, ultra,
      headline: `미국 30년 ${c.y.toFixed(2)}%. 최근 5년 중 상위 ${Math.max(1, Math.round(100 - c.p5))}% 금리예요. 원화로 사면 환율 위험이 함께 따라와요.`,
      spark: c.T.slice(-250).map((r) => r.us), sparkCap: '미국 30년 금리 최근 1년' };
  };
  A.bond_kr = (D) => {
    const c = bondCommon(D, 'kr'), us = bondCommon(D, 'us');
    const uM = new Map(us.T.map((r) => [r.d, r.us])), GK = c.T.filter((r) => uM.has(r.d)).map((r) => ({ d: r.d, s: uM.get(r.d) - r.kr }));
    const gapK = GK.length ? (() => { const L2 = GK[GK.length - 1], b1 = back(GK, L2.d, 30); const u30 = new Map(D.L.series.us30.rows), hA = D.L.series.kr30.rows.filter((r) => u30.has(r[0])).map((r) => u30.get(r[0]) - r[1]), a5 = mean(since(GK, L2.d, MK.LONG_YEARS).map((r) => r.s)), aH = mean(hA);
      return { now: L2.s, a5, aH, from: D.L.series.kr30.rows[0][0], avg: (a5 + aH) / 2, ch: b1 ? L2.s - b1.s : 0 }; })() : null;
    const KR = (D.S.macro || {}).kr || {}, lm = Object.keys(KR).filter((m) => /^\d{4}-\d{2}$/.test(m) && typeof (KR[m] || {}).lei === 'number').sort(), lei = KR[lm[lm.length - 1]].lei, leiP = KR[lm[lm.length - 2]].lei;
    const shortRows = [
      S('30년 금리 추세 (50·200일선)', `${c.y.toFixed(3)}% · 50일선 ${c.m50.toFixed(2)}% · 200일선 ${c.m200.toFixed(2)}%`, c.tt[1], c.tt[0] + ' · 금리가 오르면 장기채 가격은 약세'),
      S('1개월 금리 변화', c.ch == null ? '—' : `${sg(c.ch)}bp`, c.ch == null ? 'neu' : c.ch > 10 ? 'warn' : c.ch < -10 ? 'ok' : 'neu', '30년물은 금리 1%p에 가격이 약 15% 안팎 움직여요'),
      S('경기 방향 (선행지수 순환변동치)', `${lei.toFixed(1)} (${lm[lm.length - 1]}, 전월 ${leiP.toFixed(1)})`, lei < leiP ? 'ok' : lei > leiP ? 'warn' : 'neu', lei < leiP ? '경기가 꺾이면 금리 하락에 유리' : '경기가 좋아지면 금리가 내려가기 어려움'),
      S('미국 30년 금리 흐름', `${us.y.toFixed(2)}% · ${us.tt[0]}`, us.tt[1], '미국 장기금리가 한국 장기금리를 끌고 가는 경향'),
      gapK && S('한미 30년 금리차 (미국 − 한국)', `${sg(gapK.now, 2)}%p · 5년 평균 ${sg(gapK.a5, 2)}%p · ${gapK.from}년~ 평균 ${sg(gapK.aH, 2)}%p · 1개월 ${sg(gapK.ch * 100)}bp`, gapK.now - gapK.avg > 0.3 || gapK.ch > 0.1 ? 'warn' : gapK.now - gapK.avg < -0.3 && gapK.ch <= 0 ? 'ok' : 'neu',
        gapK.now - gapK.avg > 0.3 ? '두 평균의 평균보다 0.3%p 넘게 넓음 · 미국 금리가 평소보다 훨씬 높아 한국 금리도 따라 올라갈 압력' : gapK.ch > 0.1 ? '금리차가 빠르게 벌어지는 중 · 한국 금리 상승 압력' : '금리차가 평소 범위 · 따라 올라갈 압력은 크지 않음')].filter(Boolean);
    const NW = D.L.now || {}, cpiNow = NW.kr_cpi_yoy, baseNow = NW.kr_base, CP = new Map(D.L.series.kr_cpi.rows), BS = new Map(D.L.series.kr_base.rows);
    const hist = D.L.series.kr30.rows.filter((r) => CP.has(r[0]) && CP.has(r[0] - 1)).map((r) => ({ y: r[0], real: r[1] - (CP.get(r[0]) / CP.get(r[0] - 1) - 1) * 100, sp: BS.has(r[0]) ? r[1] - BS.get(r[0]) : null }));
    const mAvg = {}; for (const r of c.T) (mAvg[r.d.slice(0, 7)] = mAvg[r.d.slice(0, 7)] || []).push(r.kr);
    const k10s = Object.keys(KR).filter((m) => /^\d{4}-\d{2}$/.test(m) && typeof (KR[m] || {}).k10 === 'number' && mAvg[m]).sort().map((m) => ({ m, k: KR[m].k10, s: mean(mAvg[m]) - KR[m].k10 }));
    const KQ = (D.S.macro || {}).krq || {}, qk = Object.keys(KQ).filter((k) => KQ[k] && typeof KQ[k].gdp === 'number').sort(), qLast = qk[qk.length - 1], qPrev = qLast && `${+qLast.slice(0, 4) - 1}${qLast.slice(4)}`;
    const yG = {}; for (const k of qk) (yG[+k.slice(0, 4)] = yG[+k.slice(0, 4)] || []).push(KQ[k].gdp); const k30 = new Map(D.L.series.kr30.rows);
    const kgh = Object.keys(yG).map(Number).filter((y) => yG[y].length === 4 && yG[y - 1] && yG[y - 1].length === 4 && k30.has(y)).map((y) => ({ y, s: k30.get(y) - (yG[y].reduce((a, b) => a + b) / yG[y - 1].reduce((a, b) => a + b) - 1) * 100 }));
    const q8 = qk.slice(-8), kg = q8.length === 8 && kgh.length ? (() => { const sum = (a) => a.reduce((x, k) => x + KQ[k].gdp, 0), g = (sum(q8.slice(4)) / sum(q8.slice(0, 4)) - 1) * 100; return { q: `${q8[4]}~${q8[7]}`, g, now: c.y - g, hist: kgh }; })() : null;
    const krReal = (yrs) => { const h = hist.filter((r) => r.y >= YEAR - yrs), from = h[0].y, out = [];
      if (cpiNow) { const real = c.y - cpiNow.value, avg = mean(h.map((r) => r.real));
        out.push(R('실질금리 (30년 금리 − 물가 상승률)', `${real.toFixed(2)}%`, `물가 ${cpiNow.value}% (${cpiNow.month}) · ${from}년~ 평균 ${avg.toFixed(2)}%`, clip(50 + (real - avg) * 25), '실질금리 평균 +1%p=75점')); }
      if (baseNow) { const sp = c.y - baseNow.value, hs = h.filter((r) => r.sp != null), avg = mean(hs.map((r) => r.sp));
        out.push(R('기준금리 대비 가산 폭 (30년 − 기준금리)', `${sg(sp, 2)}%p`, `기준금리 ${baseNow.value}% (${baseNow.month}) · ${hs[0].y}년~ 평균 ${sg(avg, 2)}%p`, clip(50 + (sp - avg) * 25), '장기 가산 ↑ 저평가')); }
      if (k10s.length) { const now = c.y - k10s[k10s.length - 1].k, avg5 = mean(k10s.filter((r) => r.m >= `${YEAR - MK.LONG_YEARS}`).map((r) => r.s)), hk = D.L.series.kr10.rows, h10 = new Map(hk), hl = D.L.series.kr30.rows.filter((r) => r[0] >= YEAR - yrs && h10.has(r[0])).map((r) => r[1] - h10.get(r[0])), avg = yrs === MK.LONG_YEARS ? avg5 : mean(hl);
        out.push(R('기간 가산 폭 (30년 − 10년 금리)', `${sg(now, 2)}%p`, `10년 ${k10s[k10s.length - 1].k.toFixed(2)}% (${k10s[k10s.length - 1].m} 평균) · ${yrs === MK.LONG_YEARS ? '5년' : from + '년~'} 평균 ${sg(avg, 2)}%p`, clip(50 + (now - avg) * 50), '길게 묶는 대가 · 평균 +0.5%p면 75점')); }
      if (kg) { const avg = mean(kg.hist.filter((r) => r.y >= YEAR - yrs).map((r) => r.s)), from2 = kg.hist.filter((r) => r.y >= YEAR - yrs)[0].y;
        out.push(R('명목 성장률 대비 (30년 − 명목 GDP 성장률)', `${sg(kg.now, 2)}%p`, `명목 GDP 최근 4분기(${kg.q}) 전년비 ${sg(kg.g, 1)}% · ${from2}년~ 평균 ${sg(avg, 2)}%p`, clip(50 + (kg.now - avg) * 25), yrs === MK.LONG_YEARS ? '금리 > 성장률이면 채권 저평가' : '금리 > 성장률이면 채권 저평가 (2017년~)')); }
      return out.length ? out : [R('현실 지표', '—', '', 50)]; };
    const long = horizon([
      lens('price', [meanRow(c.y, c.avg5.toFixed(2) + '%', `${c.y.toFixed(3)}% (${sg((c.y - c.avg5) * 100)}bp)`, clip(50 + (c.y - c.avg5) * 25), '금리가 평균보다 높을수록 채권이 쌈 · 1%p 높으면 75점')]),
      lens('real', krReal(MK.LONG_YEARS))], LONG);
    const pc = LR.calc.kr30(D.L, c.y, c.L.d);
    const ultra = horizon([
      lens('price', [(() => { const u = U2((w) => LR.calc.kr30(D.L, c.y, c.L.d, w)); return R('최근 10~15년 평균 금리 대비', `${c.y.toFixed(3)}%`, `10년 평균 ${u.a.base.toFixed(2)}% · ${u.b.start}년(첫 발행)~ 평균 ${u.b.base.toFixed(2)}%`, clip(50 + (c.y - u.base) * 25), '30년물 2012~'); })()]),
      lens('real', krReal(LR.WINDOW))], ULTRA);
    return { id: 'bond_kr', name: '한국채 30년', tenor: '장기채 · 30년물', href: 'bond/', asOf: c.L.d, price: c.y, chart: pc, sens: LR.sens((w) => LR.calc.kr30(D.L, c.y, c.L.d, w)), inv: true,
      now: { text: `${c.y.toFixed(3)}%`, sub: `한국 30년 국고채 · ${kDate(c.L.d)}` },
      short: shortOf(shortRows), long, ultra,
      headline: `한국 30년 ${c.y.toFixed(3)}%. 최근 5년 중 상위 ${Math.max(1, Math.round(100 - c.p5))}% 금리이고 환율 위험이 없어요.`,
      spark: c.T.slice(-250).map((r) => r.kr), sparkCap: '한국 30년 금리 최근 1년' };
  };

  // 미국채 vs 한국채 (30년물, 원화로 3~5년) — 금리차와 달러 장기 점수로 판정
  MK.bondPick = (us, kr, fx) => {
    if (!us || us.error || !kr || kr.error) return null;
    const sp = us.price - kr.price, be = (Math.pow((1 + us.price / 100) / (1 + kr.price / 100), 3) - 1) * 100, fs = fx && !fx.error ? fx.long.score : null;
    const beFx = fx && !fx.error ? Math.round(fx.price * (1 - be / 100)) : null;
    let v;
    if (sp < 0.5) v = ['한국채 쪽이 단순', 'neu'];
    else if (fs == null || fs >= 40) v = [fs != null && fs >= 60 ? '미국채(환노출) 우위' : '미국채 우위 · 환율이 변수', 'ok'];
    else v = ['한국채 또는 환헤지 미국채', 'warn'];
    return { label: v[0], tone: v[1], sp, be, beFx, fxScore: fs,
      why: `30년 금리차 ${sg(sp, 2)}%p → 3년간 약 ${be.toFixed(1)}% 더 받음${beFx ? ` · 원/달러가 ${beFx.toLocaleString('ko-KR')}원 아래로 내려가면 역전` : ''}` };
  };
  // ---------------- 금융 스트레스 지수 (자산이 아니라 시장 전체의 위기 경보)
  const FSZ = (v) => v < 0 ? ['평온', 'ok'] : v < 1 ? ['주의', 'neu'] : v < 2 ? ['경계', 'warn'] : ['위기', 'bad'];
  MK.FSZ = FSZ;
  MK.stress = (D) => {
    const F = D.FS; if (!F) return null;
    const W = F.weekly, v = F.value, z = FSZ(v), w4 = W.length >= 5 ? W[W.length - 5] : null, d4 = w4 ? v - w4[1] : null;
    const dir = d4 == null ? ['—', 'neu'] : d4 >= 0.3 ? ['악화', 'warn'] : d4 <= -0.3 ? ['완화', 'ok'] : ['보합', 'neu'];
    const M = monthsOf({ monthly: F.monthly, daily: W }), hist = M.map((r) => r[1]), p = pct(hist, v);
    const rec = W.slice(-8), hi = rec.reduce((m, r) => (r[1] > m[1] ? r : m));
    const peak = M.reduce((m, r) => (r[1] > m[1] ? r : m)), f2 = (x) => (x < 0 ? '−' : x > 0 ? '+' : '') + Math.abs(x).toFixed(2);
    return { id: 'stress', name: '금융 스트레스', href: 'stress/', asOf: F.asOf, value: v, zone: z, dir, d4, w4, pctl: p, M, W, peak, f2,
      now: { text: f2(v), sub: `0 = 평균 · ${z[0]} 구간` },
      pills: [[`${z[0]} · ${f2(v)}`, z[1]], [d4 == null ? '—' : `${dir[0]} · 4주 ${f2(d4)}`, dir[1]], [`하위 ${Math.round(p)}%`, p >= 80 ? 'warn' : p <= 40 ? 'ok' : 'neu']],
      headline: `금융 스트레스 ${f2(v)}로 장기 평균(0)보다 ${v < 0 ? '낮은' : '높은'} ${z[0]} 구간이에요.${hi[1] > v + 0.25 ? ` ${kDate(hi[0])} 주에 ${f2(hi[1])}까지 올랐다가 내려왔어요.` : ''} 2006년~ ${M.length}개월 중 지금보다 낮았던 달 ${Math.round(p)}%.`,
      spark: W.slice(-26).map((r) => r[1]), sparkCap: '최근 26주 (주간)' };
  };
  MK.compute = (D, ids) => (ids || ['kospi', 'sp500', 'bond_us', 'bond_kr', 'gold', 'btc', 'usd', 'nasdaq', 'wti']).map((id) => { try { return A[id](D); } catch (e) { console.error(id, e); return { id, error: true }; } });

  // =============== 화면 부품 ===============
  const TONE = { ok: 'var(--ok, #2f7d4f)', bad: 'var(--bad, #b4412f)', warn: 'var(--warn, #b7791f)', neu: 'var(--neutral, #8a857a)' };
  MK.TONE = TONE;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pill = (t, tone, cls) => `<span class="${cls || 'vc-pill'}" style="--tone:${TONE[tone] || TONE.neu}">${esc(t)}</span>`;
  MK.pill = pill; MK.esc = esc;
  const gauge = (segs, pos, ticks) => `<div class="vc-g">${segs.map((s) => `<span style="left:${s[0]}%;width:${s[1] - s[0]}%;background:${s[2]}"></span>`).join('')}<b style="left:${Math.max(0, Math.min(100, pos))}%"></b></div><div class="vc-t">${ticks.map((t) => `<span style="left:${t[1]}%">${t[0]}</span>`).join('')}</div>`;
  const okL = 'color-mix(in srgb, ' + TONE.ok + ' 55%, transparent)';
  const G5 = [[0, 20, TONE.bad], [20, 40, TONE.warn], [40, 60, TONE.neu], [60, 80, okL], [80, 100, TONE.ok]];
  MK.LONG_GAUGE = (s) => gauge(G5, s, [['크게 고평가', 10], ['고평가', 30], ['적정', 50], ['저평가', 70], ['크게 저평가', 90]]);
  MK.ULTRA_GAUGE = (s) => gauge(G5, s, [['크게 고평가', 10], ['고평가', 30], ['적정', 50], ['저평가', 70], ['크게 저평가', 90]]);
  MK.SHORT_GAUGE = (s) => gauge(G5, s, [['강한 하락세', 10], ['하락세', 30], ['중립', 50], ['상승세', 70], ['강한 상승세', 90]]);
  const lensLine = (h) => h.lenses.map((l) => `${l.title} ${l.score}점`).join(' · ');
  const cnt = (rows) => `유리 ${rows.filter((r) => r.tone === 'ok').length} · 중립 ${rows.filter((r) => r.tone === 'neu').length} · 불리 ${rows.filter((r) => r.tone !== 'ok' && r.tone !== 'neu').length}`;
  MK.cnt = cnt; MK.lensLine = lensLine;
  MK.card = (host, a, opt) => {
    opt = opt || {};
    if (!a || a.error) { host.innerHTML = '<section class="vc"><p>판정을 불러오지 못했습니다.</p></section>'; return; }
    host.innerHTML = `<section class="vc" aria-label="오늘의 판정">
      <div class="vc-k">${esc(opt.title || `오늘의 판정${a.tenor ? ' · ' + a.tenor : ''} · 장기(3~5년) 기준`)}</div>
      <div class="vc-big" style="color:${TONE[a.long.tone]}">${a.long.label}<small> ${a.long.score}점</small></div>
      <p class="vc-desc">${esc(opt.desc || a.headline || '')}</p>
      <div class="vc-rows">
        <div class="vc-row"><div class="vc-h"><b>단기</b><span>몇 주~몇 달 · 추세와 영향 요인${a.inv ? ' · 채권 가격 기준' : ''}</span></div><div class="vc-v">${pill(`${a.short.label} · ${a.short.score}점`, a.short.tone)}${MK.SHORT_GAUGE(a.short.score)}<p class="vc-why">${a.short.rows.length}개 요인 중 ${cnt(a.short.rows)}</p></div></div>
        <div class="vc-row"><div class="vc-h"><b>장기</b><span>3~5년 · 최근 5년 기준</span></div><div class="vc-v">${pill(`${a.long.label} · ${a.long.score}점`, a.long.tone)}${MK.LONG_GAUGE(a.long.score)}<p class="vc-why">${esc(lensLine(a.long))}</p></div></div>
        <div class="vc-row"><div class="vc-h"><b>초장기</b><span>10~15년 · 최근 10~15년 기준</span></div><div class="vc-v">${pill(`${a.ultra.label} · ${a.ultra.score}점`, a.ultra.tone)}${MK.ULTRA_GAUGE(a.ultra.score)}<p class="vc-why">${esc(lensLine(a.ultra))}</p></div></div>
      </div>
      <p class="vc-note">장기·초장기는 <b>가격 위치</b>와 <b>현실 지표</b>(경제 규모·통화량·이익·금리 등)를 보고, 종합 점수는 <b>모든 지표 점수의 평균</b>이에요(한 묶음으로 센 지표는 비중을 나눠요). 초장기 가격은 로그 추세(매년 같은 비율로 오르는 선)와 비교해요. 바닥과 고점은 미리 알 수 없고, 참고용이며 투자 권유가 아닙니다.</p>
    </section>`;
  };
  MK.table = (host, a) => {
    if (!a || a.error || !host) return;
    const sRows = a.short.rows.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${esc(r.value)}</td><td>${pill(r.verdict, r.tone, 'jt-pill')}</td><td class="mut">${esc(r.note || '')}</td></tr>`).join('');
    const hz = (h) => h.lenses.map((l) => l.rows.map((r, i) => `<tr>${i === 0 ? `<td rowspan="${l.rows.length}" class="lens"><b>${l.title}</b><span>${l.score}점</span></td>` : ''}<td>${esc(r.name)}${r.note ? `<span class="mut d">${esc(r.note)}</span>` : ''}</td><td class="num">${esc(r.value)}<span class="mut d">${esc(r.base || '')}</span></td><td>${pill(`${r.verdict} · ${r.score}`, r.tone, 'jt-pill')}${r.w && r.w !== 1 ? `<span class="mut d">비중 ${+r.w.toFixed(2)}</span>` : ''}</td></tr>`).join('')).join('');
    host.innerHTML = `<section class="jt">
      <h2>판정표${a.tenor ? ` <small>${esc(a.name)}</small>` : ''}</h2>
      <div class="jt-sec"><div class="jt-h"><h3>단기 <small>몇 주~몇 달 · 추세와 영향 요인</small></h3>${pill(`${a.short.label} · ${a.short.score}점`, a.short.tone)}</div>
        <div class="jt-w"><table><thead><tr><th>요인</th><th>지금</th><th>판정</th><th>설명</th></tr></thead><tbody>${sRows}</tbody></table></div></div>
      <div class="jt-sec"><div class="jt-h"><h3>장기 <small>3~5년 · 최근 5년 기준</small></h3>${pill(`${a.long.label} · ${a.long.score}점`, a.long.tone)}</div>
        <div class="jt-w"><table><thead><tr><th>관점</th><th>지표</th><th>지금 · 기준</th><th>판정</th></tr></thead><tbody>${hz(a.long)}</tbody></table></div></div>
      <div class="jt-sec"><div class="jt-h"><h3>초장기 <small>10~15년 · 최근 10~15년 기준${a.chart && a.chart.kind === 'mean' ? '' : ' · 가격은 로그 추세'}</small></h3>${pill(`${a.ultra.label} · ${a.ultra.score}점`, a.ultra.tone)}</div>
        <div class="jt-w"><table><thead><tr><th>관점</th><th>지표</th><th>지금 · 기준</th><th>판정</th></tr></thead><tbody>${hz(a.ultra)}</tbody></table></div></div>
      <p class="mut">점수는 0~100이고 50이 보통, 높을수록 지금 사기에 유리(싼 쪽)해요. 장기·초장기 모두 20점 간격 5단계: 0~20 크게 고평가 · 20~40 고평가 · 40~60 적정 · 60~80 저평가 · 80~100 크게 저평가. 장기·초장기 점수 = 표에 있는 모든 지표 점수의 평균(비중 표시가 있는 지표는 그만큼만 반영, 예: 버핏지수 계열 5개는 합쳐서 1개). 관점 옆 점수는 그 관점만의 평균으로 참고용이에요. 지표 하나하나와 종합이 같은 5단계 기준을 써요. 단기는 같은 20점 간격으로 강한 하락세 · 하락세 · 중립 · 상승세 · 강한 상승세(채권은 채권 가격 기준). 단기 점수 = 요인별 유리 100 · 중립 50 · 불리 0의 평균.</p>
    </section>`;
  };
  MK.chart = (host, a, opt) => {
    if (!a || a.error || !host) return;
    if (a.id === 'btc') {
      const rows = []; for (let y = 2013; y <= YEAR; y++) rows.push([y + 0.5, a.power.fair(`${y}-07-01`)]);
      const dev = (a.price / a.fair - 1) * 100;
      LR.box(host, Object.assign({ title: '초장기 차트 · 로그 추세선(파워 법칙)', sub: '2013년 이후 가격으로 그은 장기 추세선과 지금 가격 · 로그 눈금', dev, verdict: LR.verdict(dev),
        explain: `장기 추세선이 가리키는 지금 가격은 약 $${Math.round(a.fair).toLocaleString('en-US')}이고, 실제 가격은 그보다 ${Math.abs(Math.round(dev))}% ${dev < 0 ? '낮아요' : '높아요'}. 이 추세가 앞으로도 이어진다는 보장은 없어요.`,
        rows, ref: (t) => a.power.fair(`${Math.floor(t)}-07-01`), cur: [LR.yearFrac(a.asOf), a.price], log: true, what: '추세선 위 가격', refLabel: '장기 추세선', method: '2013년 이후 가격의 로그-로그 추세 (파워 법칙)', source: 'Glassnode · CoinGecko' }, opt || {}));
      return;
    }
    const c = a.chart; if (!c) return;
    const trend = c.kind === 'trend', inv = a.inv;
    LR.box(host, Object.assign({ title: `초장기 차트 · 최근 ${c.win}년 ${trend ? '로그 추세선' : '평균'}`, sub: trend ? '로그 눈금 · 추세선 = 매년 같은 비율로 오르는 선 · 음영 = 판정에 쓴 기간' : `음영 = 판정에 쓴 기간${inv ? ' · 금리가 평균보다 높을수록 채권이 쌈' : ''}`,
      dev: c.dev, start: c.start, win: c.win, sens: a.sens, rows: c.rows, ref: c.ref, cur: c.cur, source: c.source, log: trend,
      fmt: inv ? (v) => v.toFixed(1) + '%' : undefined,
      explain: trend ? `지금 가격은 ${c.start}년 이후 로그 추세선(연 ${(c.cagr * 100).toFixed(1)}% 상승)보다 ${Math.abs(Math.round(c.dev))}% ${c.dev >= 0 ? '위' : '아래'}에 있어요. 성장률이 예전보다 낮아진 만큼 너무 오래된 기간은 빼고 최근 ${c.win}년만 써요. 아래처럼 기간에 따라 숫자가 달라져요.` : `지금 값은 ${c.start}년 이후 평균과 비교해 ${inv ? (c.cur[1] > c.base ? '금리가 높아요(채권이 싼 쪽)' : '금리가 낮아요(채권이 비싼 쪽)') : (c.dev >= 0 ? '높아요' : '낮아요')}.`,
      what: '연간 값', refLabel: trend ? `${c.start}년~ 로그 추세선 (연 ${(c.cagr * 100).toFixed(1)}%)` : `${c.start}년~ 평균 ${inv ? c.base.toFixed(2) + '%' : Math.round(c.base).toLocaleString('ko-KR')}`,
      method: trend ? '연평균 값에 로그 추세를 맞추고 지금 값과 비교 (가격 위치만 반영 · 최종 초장기 판정은 판정표 참고)' : '연평균 값의 기간 평균과 지금 값 비교 (가격 위치만 반영 · 최종 초장기 판정은 판정표 참고)' }, opt || {}));
  };
  MK.page = (host, ids, opts) => MK.load(ids).then((D) => {
    opts = opts || {};
    const list = MK.compute(D, ids);
    host.innerHTML = list.map((a, i) => `<div class="mk-block">${opts.titles ? `<h2 class="mk-bt">${esc(opts.titles[i])}</h2>` : ''}<div class="mk-card"></div><div class="mk-table"></div><section class="mk-chart"></section></div>`).join('');
    const blocks = host.querySelectorAll('.mk-block');
    list.forEach((a, i) => { MK.card(blocks[i].querySelector('.mk-card'), a, opts.cards && opts.cards[i]); MK.table(blocks[i].querySelector('.mk-table'), a); MK.chart(blocks[i].querySelector('.mk-chart'), a); });
    return list;
  });

  const css = `.vc,.jt{background:var(--panel,#fff);border:1px solid var(--line,#dce0e7);border-radius:16px;padding:22px 24px 18px;box-shadow:var(--site-shadow)}
  .mk-block{display:flex;flex-direction:column;gap:18px;margin-bottom:28px}.mk-bt{font-size:22px;margin:8px 0 0;letter-spacing:-.02em}
  .vc-k{font-size:13px;color:var(--muted,#5e6573)}.vc-big{font-size:clamp(34px,5vw,46px);font-weight:800;letter-spacing:-.035em;line-height:1.1;margin:4px 0 6px}.vc-big small{font-size:17px;font-weight:600;color:var(--muted,#5e6573);letter-spacing:0}
  .vc-desc{margin:0 0 14px;font-size:15px;line-height:1.6;max-width:80ch}
  .vc-row{display:grid;grid-template-columns:170px 1fr;gap:16px;padding:14px 0;border-top:1px solid var(--line,#dce0e7)}
  .vc-h b{display:block;font-size:16px}.vc-h span{font-size:12.5px;color:var(--muted,#5e6573)}
  .vc-pill,.jt-pill{display:inline-block;font-size:14px;font-weight:700;padding:4px 12px;border-radius:999px;background:color-mix(in srgb,var(--tone) 14%,transparent);color:var(--tone);white-space:nowrap}
  .jt-pill{font-size:12.5px;padding:3px 10px}
  .vc-g{position:relative;height:12px;border-radius:999px;background:var(--track,#eceef2);margin:12px 0 4px;max-width:640px}.vc-g span{position:absolute;top:0;bottom:0;opacity:.8}.vc-g span:first-child{border-radius:999px 0 0 999px}.vc-g span:nth-last-child(2){border-radius:0 999px 999px 0}
  .vc-g b{position:absolute;top:-6px;width:5px;height:24px;border-radius:3px;background:var(--fg,#16191f);transform:translateX(-2.5px);box-shadow:0 0 0 2px var(--panel,#fff)}
  .vc-t{position:relative;height:16px;font-size:11.5px;color:var(--muted,#5e6573);max-width:640px}.vc-t span{position:absolute;top:0;transform:translateX(-50%);white-space:nowrap}
  .vc-why{font-size:13px;color:var(--muted,#5e6573);margin:6px 0 0}
  .vc-note{font-size:12.5px;color:var(--muted,#5e6573);margin:10px 0 0;padding:10px 12px;border-radius:10px;background:var(--track,#eceef2);line-height:1.6}
  .jt h2{font-size:19px;margin:0 0 4px}.jt h2 small{font-size:14px;color:var(--muted,#5e6573);font-weight:500}.jt-sec{margin-top:16px}.jt-h{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px}
  .jt h3{font-size:16px;margin:0}.jt h3 small{font-weight:400;color:var(--muted,#5e6573);font-size:12.5px;margin-left:6px}
  .jt-w{overflow-x:auto}.jt table{width:100%;border-collapse:collapse;font-size:13.5px}.jt th{text-align:left;font-size:12px;color:var(--muted,#5e6573);font-weight:600;padding:6px 10px;border-bottom:1px solid var(--line,#dce0e7)}
  .jt td{padding:9px 10px;border-bottom:1px solid var(--line,#dce0e7);vertical-align:top}.jt td.num{font-variant-numeric:tabular-nums}.jt .mut{color:var(--muted,#5e6573);font-size:12.5px}.jt .d{display:block;margin-top:2px}
  .jt td.lens{background:var(--track,#eceef2);width:96px}.jt td.lens b{display:block}.jt td.lens span{font-size:12px;color:var(--muted,#5e6573)}
  .jt p.mut{margin:12px 0 0}
  .ref-h{font-size:14px;font-weight:700;color:var(--muted,#5e6573);margin:34px 0 4px;display:flex;align-items:center;gap:10px}.ref-h::after{content:"";flex:1;height:1px;background:var(--line,#dce0e7)}
  @media (max-width:640px){.vc-t{font-size:10.5px}.vc-t span:nth-child(2):nth-last-child(4),.vc-t span:nth-child(4):nth-last-child(2){display:none}.vc-row{grid-template-columns:1fr;gap:6px}.vc,.jt{padding:18px 14px 14px}}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  window.MK = MK;
})();
