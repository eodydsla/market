/* 마켓 데일리 체크 — 6개 자산의 판정을 한곳에서 계산 (첫 화면과 각 페이지가 같은 숫자를 씀)
   필요: assets/longrun.js 먼저 */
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
  MK.kDate = kDate;
  // 3년 장기 점수 → 판정 (모든 자산 공통)
  MK.LONG = (s) => s >= 60 ? ['매력 높음', 'ok'] : s >= 40 ? ['매력 있음', 'ok'] : s >= 20 ? ['보통', 'neu'] : ['매력 낮음', 'bad'];

  MK.load = (need) => {
    const want = new Set((need || ['gold', 'btc', 'kospi', 'sp500', 'usd', 'bond']).map((x) => x.startsWith('bond') ? 'bond' : x));
    const n = (k) => want.has(k);
    const store = (n('kospi') || n('usd') || n('bond') || n('sp500')) ? get('kospi/data/store.json').catch(() => null) : Promise.resolve(null);
    const goldF = (n('gold') || n('bond') || n('usd')) ? Promise.all(['indicators', 'bottom', 'history', 'brief'].map((f) => get(`gold/data/${f}.json`))).catch(() => null) : Promise.resolve(null);
    const btcF = n('btc') ? get('btc/data/loss_history.csv', 'text').catch(() => null) : Promise.resolve(null);
    const spF = n('sp500') ? get('sp500/data/sp500.json').catch(() => null) : Promise.resolve(null);
    return Promise.all([LR.load(), store, goldF, btcF, spF]).then(([L, S, G, B, SP]) => ({ L, S, G: G && { ind: G[0], bot: G[1], hist: G[2], brief: G[3] }, B, SP }));
  };
  const daily = (S, col, keys) => { const out = []; for (const body of Object.values((S && S[col]) || {})) for (const [d, v] of Object.entries(body || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && v) { const r = { d }; let any = false; for (const k of keys) { r[k] = typeof v[k] === 'number' ? v[k] : null; if (r[k] != null) any = true; } if (any) out.push(r); } return out.sort((a, b) => (a.d < b.d ? -1 : 1)); };
  const back = (a, d, days) => a.filter((r) => r.d <= new Date(new Date(d).getTime() - days * 864e5).toISOString().slice(0, 10)).pop();
  const maOf = (a, k, n) => a.length >= n ? mean(a.slice(-n).map((r) => r[k])) : null;
  const ultra = (c, why, sensFn) => { const v = LR.verdict(c.dev); return { dev: c.dev, label: v[0], tone: v[1], why, calc: c, sens: sensFn ? LR.sens(sensFn) : null }; };

  const A = {};
  A.gold = (D) => {
    const I = D.G.ind.rows || [], Bt = D.G.bot.rows || [], H = D.G.hist.rows || [], br = (D.G.brief.rows || [])[0];
    const w = I.reduce((s, r) => s + r.weight, 0), total = w ? I.reduce((s, r) => s + r.weight * r.score, 0) / (2 * w) * 100 : 0;
    const wav = (g) => { const r = Bt.filter((x) => x.group === g), ww = r.reduce((s, x) => s + x.weight, 0); return ww ? Math.round(r.reduce((s, x) => s + x.weight * x.score, 0) / ww) : null; };
    const E = wav('극단도'), T = wav('반전 신호'), dd = Bt.find((r) => r.id === 'drawdown');
    const pr = I.find((r) => r.id === 'price'), last = H[H.length - 1];
    const price = last ? last.gold_close : null, asOf = (pr && pr.asOf) || (br && br.date);
    const lv = MK.LONG(E);
    return { id: 'gold', name: '금', href: 'gold/', asOf,
      now: { text: price ? usd(price, 1) : '—', sub: (dd ? `사상 최고가 대비 ${dd.display}` : '') + ` · 지표 12개 종합 ${Math.round(total)}점` },
      short: T >= 50 ? { label: '반전 시작', tone: 'ok' } : T >= 25 ? { label: '반전 조짐', tone: 'neu' } : { label: '하락 추세 · 반전 신호 없음', tone: 'warn' },
      shortWhy: `반전 신호 ${T}/100 (이동평균선, 달러·실질금리 꺾임, 연준 기대)`,
      long: { score: E, label: lv[0], tone: lv[1], why: `비관 극단도 ${E}/100 · 고점 대비 하락폭, 달러·실질금리 과열, 자금 이탈 정도` },
      ultra: price ? ultra(LR.calc.gold(D.L, price, asOf), '', (w) => LR.calc.gold(D.L, price, asOf, w)) : null,
      headline: br ? br.headline : '', spark: H.slice(-12).map((r) => r.gold_close), sparkCap: H.length ? `금값 ${H.slice(-12)[0].month.replace('-', '.')} ~` : '' , big: `${total > 0 ? '+' : ''}${Math.round(total)}점` };
  };
  A.btc = (D) => {
    const rows = D.B.trim().split('\n').slice(1).map((l) => l.split(',')).filter((c) => c[0] && isFinite(parseFloat(c[1]))).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const last = rows[rows.length - 1], pctL = parseFloat(last[1]), price = last[2] ? +last[2] : null;
    const cutoff = new Date(new Date(last[0]).getTime() - 7 * 864e5).toISOString().slice(0, 10), wk = [...rows].reverse().find((r) => r[0] <= cutoff), d7 = wk ? pctL - parseFloat(wk[1]) : null;
    const score = Math.round(pctL <= 55 ? clip(pctL / 55 * 60) : clip(60 + (pctL - 55) / 15 * 40)), lv = MK.LONG(score);
    const pw = LR.btcPower(rows.filter((r) => r[2]).map((r) => [r[0], +r[2]]));
    const lastP = [...rows].reverse().find((r) => r[2]);
    const fair = lastP ? pw.fair(lastP[0]) : null, dev = lastP ? (+lastP[2] / fair - 1) * 100 : null;
    return { id: 'btc', name: '비트코인', href: 'btc/', asOf: last[0],
      now: { text: price ? usd(price) : '—', sub: `손실 상태 UTXO ${pctL.toFixed(1)}%` },
      short: d7 == null ? { label: '—', tone: 'neu' } : d7 > 2 ? { label: '하락 진행 중', tone: 'warn' } : d7 < -2 ? { label: '반등 조짐', tone: 'ok' } : { label: '횡보', tone: 'neu' },
      shortWhy: d7 == null ? '' : `손실 비율 1주 전 대비 ${d7 > 0 ? '+' : ''}${d7.toFixed(1)}%p · 오를수록 가격이 아직 밀리는 중`,
      long: { score, label: lv[0], tone: lv[1], why: `손실 UTXO ${pctL.toFixed(1)}% · 55% 이상이면 역사적 바닥권 (2019년 55%, 2020년 61%)` },
      ultra: dev == null ? null : { ...ultra({ dev, base: fair, cagr: null }, ''), power: pw, fair },
      headline: `UTXO 중 ${pctL.toFixed(1)}%가 산 가격보다 싼 손실 상태예요.`, spark: rows.slice(-90).map((r) => parseFloat(r[1])), sparkCap: `손실 비율 최근 90개 기록`, big: pctL.toFixed(1) + '%', lossPct: pctL };
  };
  A.kospi = (D) => {
    const S = D.S, Akeys = Object.keys(S.assess || {}), kd = Akeys.filter((k) => k.startsWith('D-')).sort().pop(), km = Akeys.filter((k) => k.startsWith('M-')).sort().pop();
    const a = S.assess[kd] || S.assess[km] || {}, v = a.valuation || (S.assess[km] || {}).valuation || {};
    const ks = []; for (const body of Object.values(S.kospi || {})) for (const [d, x] of Object.entries(body || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && x && typeof x.c === 'number') ks.push([d, x.c]);
    ks.sort((p, q) => (p[0] < q[0] ? -1 : 1)); const lastK = ks[ks.length - 1];
    const cnt = (re) => { const m = String(v.count || '').match(re); return m ? +m[1] : 0; };
    const hi = cnt(/고평가\s*(\d+)/), mid = cnt(/적정\s*(\d+)/), lo = cnt(/저평가\s*(\d+)/), n = hi + mid + lo;
    const score = n ? Math.round((lo * 100 + mid * 50) / n * 0.8) : 50, lv = MK.LONG(score);
    const fM = Akeys.filter((k) => k.startsWith('M-')).sort().reverse().map((k) => S.assess[k].forecast).find((f) => f && f.verdict);
    // 초장기: OECD 한국 주가지수를 KOSPI 수준으로 환산 (2017년 이후 겹치는 해의 비율 평균)
    const yr = {}; for (const [m, x] of Object.entries((S.macro || {}).kr || {})) if (/^\d{4}-\d{2}$/.test(m) && x && typeof x.kospi === 'number') (yr[+m.slice(0, 4)] = yr[+m.slice(0, 4)] || []).push(x.kospi);
    const oe = new Map(D.L.series.kr_share.rows), ratios = Object.entries(yr).filter(([y, a2]) => a2.length === 12 && oe.has(+y)).map(([y, a2]) => mean(a2) / oe.get(+y));
    const scale = ratios.length ? mean(ratios) : 20;
    return { id: 'kospi', name: 'KOSPI', href: 'kospi/', asOf: lastK && lastK[0],
      now: { text: lastK ? lastK[1].toLocaleString('ko-KR', { maximumFractionDigits: 0 }) : '—', sub: lastK ? `${kDate(lastK[0])} 종가` : '' },
      short: fM ? { label: '경기 모멘텀 ' + fM.verdict, tone: fM.tone === 'bad' ? 'warn' : fM.tone } : { label: '—', tone: 'neu' },
      shortWhy: fM ? `${fM.label || fM.target} 예측 · 선행지표 ${fM.count || ''}` : '',
      long: { score, label: lv[0], tone: lv[1], why: `${v.label || ''} · ${v.count || ''} (시총/GDP · 시총/M2 · 수출 대비)` },
      ultra: lastK ? ultra(LR.calc.kospi(D.L, lastK[1], lastK[0], scale), '', (w) => LR.calc.kospi(D.L, lastK[1], lastK[0], scale, w)) : null,
      headline: a.headline || v.comment || '', spark: ks.slice(-120).map((r) => r[1]), sparkCap: `KOSPI 최근 120거래일`, big: lastK ? lastK[1].toLocaleString('ko-KR', { maximumFractionDigits: 0 }) : '—', count: v.count };
  };
  A.sp500 = (D) => {
    const P = D.SP, close = P.close, rec = P.record, dd = (close / rec.value - 1) * 100;
    const U = daily(D.S, 'ust', ['y10']).filter((r) => r.y10 != null), y10 = U.length ? U[U.length - 1].y10 : null;
    const pe = P.fwd_pe, ey = 100 / pe.value, erp = y10 != null ? ey - y10 : null;
    const sc0 = P.annual_avg['2025'] / D.L.series.us_share.rows.find((r) => r[0] === 2025)[1], M2 = P.m2 ? LR.spM2(D.L, close, P.m2.value, sc0) : null;
    const score = MK.spScore(pe, erp, M2, dd), lv = MK.LONG(score);
    const byM = new Map(P.monthly.map((r) => [r[0], r[1]])), dm = {}; for (const [d, x] of P.daily || []) (dm[d.slice(0, 7)] = dm[d.slice(0, 7)] || []).push(x);
    for (const [m, a2] of Object.entries(dm)) if (!byM.has(m)) byM.set(m, mean(a2));
    const M = [...byM.entries()].sort((a2, b) => (a2[0] < b[0] ? -1 : 1)), ma10 = M.length >= 10 ? mean(M.slice(-10).map((r) => r[1])) : null;
    const scale = P.annual_avg['2025'] / D.L.series.us_share.rows.find((r) => r[0] === 2025)[1], pc = LR.calc.sp500price(D.L, close, P.asOf, scale);
    return { id: 'sp500', name: 'S&P 500', href: 'sp500/', asOf: P.asOf,
      now: { text: close.toLocaleString('en-US', { maximumFractionDigits: 0 }), sub: `최고점 대비 ${dd.toFixed(1)}% · 올해 ${P.ytd_pct > 0 ? '+' : ''}${P.ytd_pct}%` },
      short: !ma10 ? { label: '—', tone: 'neu' } : close < ma10 ? { label: '하락 추세', tone: 'warn' } : dd <= -5 ? { label: '상승 추세 속 조정', tone: 'neu' } : { label: '상승 추세', tone: 'ok' },
      shortWhy: ma10 ? `10개월 이동평균 ${Math.round(ma10).toLocaleString('en-US')} ${close > ma10 ? '위' : '아래'} · 최고점 대비 ${dd.toFixed(1)}%` : '',
      long: { score, label: lv[0], tone: lv[1], why: `선행 PER ${pe.value}배(10년 평균 ${pe.avg10}배) · 위험 프리미엄 ${erp == null ? '—' : (erp >= 0 ? '+' : '') + erp.toFixed(2) + '%p'}` + (M2 ? ` · 지수/M2 20년 평균 대비 ${M2.dev > 0 ? '+' : ''}${Math.round(M2.dev)}%` : '') },
      ultra: Object.assign(ultra(pc, '', (w) => LR.calc.sp500price(D.L, close, P.asOf, scale, w)), { cape: P.cape }),
      headline: `선행 PER ${pe.value}배로 10년 평균보다 싸지만, 미 국채 금리 ${y10 != null ? y10.toFixed(2) + '%' : ''}에 비하면 주식 보상이 얇아요. CAPE는 ${P.cape.value}로 역사적 고점권.`,
      spark: M.slice(-24).map((r) => r[1]), sparkCap: `S&P 500 월평균 최근 2년`, big: close.toLocaleString('en-US', { maximumFractionDigits: 0 }) };
  };
  A.usd = (D) => {
    const S = D.S, FX = daily(S, 'fx', ['usd']).filter((r) => r.usd != null), L = FX[FX.length - 1], vals = FX.map((r) => r.usd), avg = mean(vals);
    const R = (S.reer || {}).kr || {}, rk = Object.keys(R).filter((k) => /^\d{4}-\d{2}$/.test(k)).sort(), reL = R[rk[rk.length - 1]], reAvg = mean(rk.map((k) => R[k])), reDev = (reL / reAvg - 1) * 100;
    const w3 = FX.filter((r) => r.d >= new Date(new Date(L.d).getTime() - 3 * 365 * 864e5).toISOString().slice(0, 10)), mx3 = Math.max(...w3.map((r) => r.usd)), mn3 = Math.min(...w3.map((r) => r.usd));
    const s1 = clip(100 - pct(vals, L.usd)), s2 = clip(50 + reDev * 5), s3 = mx3 > mn3 ? clip((mx3 - L.usd) / (mx3 - mn3) * 100) : 50;
    const score = Math.round(0.4 * s1 + 0.4 * s2 + 0.2 * s3), lv = MK.LONG(score), m50 = maOf(FX, 'usd', 50), m200 = maOf(FX, 'usd', 200);
    const u1 = back(FX, L.d, 30), ch = u1 ? (L.usd / u1.usd - 1) * 100 : null;
    return { id: 'usd', name: '달러', href: 'usd/', asOf: L.d,
      now: { text: won(L.usd) + '원', sub: `원/달러 · 2017년 이후 평균 ${won(avg)}원` },
      short: L.usd < m50 && L.usd < m200 ? { label: '달러 하락 추세', tone: 'warn' } : L.usd > m50 && L.usd > m200 ? { label: '달러 상승 추세', tone: 'bad' } : { label: '방향 탐색', tone: 'neu' },
      shortWhy: `50일선 ${won(m50)} · 200일선 ${won(m200)}` + (ch != null ? ` · 1개월 ${ch > 0 ? '+' : ''}${ch.toFixed(1)}%` : ''),
      long: { score, label: lv[0], tone: lv[1], why: `달러 저렴도 ${score}/100 · 3년 범위로는 바닥 쪽, 2017년 이후 평균보다는 ${L.usd > avg ? '비쌈' : '쌈'} · 원화 실질가치 평균 대비 ${reDev > 0 ? '+' : ''}${reDev.toFixed(1)}%` },
      ultra: ultra(LR.calc.usdkrw(D.L, L.usd, L.d), '', (w) => LR.calc.usdkrw(D.L, L.usd, L.d, w)),
      headline: `원/달러 ${won(L.usd)}원. 최근 3년 최고(${won(mx3)}원)보다 ${Math.round((1 - L.usd / mx3) * 100)}% 내려왔지만 2017년 이후 평균보다는 ${Math.round((L.usd / avg - 1) * 100)}% 비싸요.`,
      spark: FX.slice(-250).map((r) => r.usd), sparkCap: '원/달러 최근 1년', big: won(L.usd), score };
  };
  const bondBase = (D) => {
    const S = D.S, U = daily(S, 'ust', ['m3', 'y10']).filter((r) => r.y10 != null);
    const T = daily(S, 'months', ['kr']).filter((r) => r.kr != null);
    const KRm = Object.entries((S.macro || {}).kr || {}).filter(([m, v]) => /^\d{4}-\d{2}$/.test(m) && v && typeof v.k10 === 'number').sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([m, v]) => ({ m, v: v.k10 }));
    return { U, T, KRm };
  };
  A.bond_us = (D) => {
    const { U, T } = bondBase(D), B = U[U.length - 1];
    const T30 = T.length ? daily(D.S, 'months', ['us']).filter((r) => r.us != null) : [], L30 = T30[T30.length - 1];
    const ry = D.G && (D.G.ind.rows || []).find((r) => r.id === 'real_yield');
    const q = pct(T30.map((r) => r.us), L30.us), sR = ry ? clip(ry.value / 2.5 * 100) : 50;
    const score = Math.round(0.6 * q + 0.4 * sR), lv = MK.LONG(score), m50 = maOf(T30, 'us', 50), m200 = maOf(T30, 'us', 200), b1 = back(T30, L30.d, 30);
    return { id: 'bond_us', name: '미국채 30년', href: 'bond/', asOf: L30.d, tenor: '장기채 · 30년물',
      now: { text: `${L30.us.toFixed(2)}%`, sub: `미국 30년 국채 · ${kDate(L30.d)} · 10년 ${B.y10.toFixed(2)}%` },
      short: L30.us > m50 && L30.us > m200 ? { label: '금리 상승 추세', tone: 'warn' } : L30.us < m50 && L30.us < m200 ? { label: '금리 하락 추세', tone: 'ok' } : { label: '방향 탐색', tone: 'neu' },
      shortWhy: `30년물 50일선 ${m50.toFixed(2)}% · 200일선 ${m200.toFixed(2)}%` + (b1 ? ` · 1개월 ${L30.us - b1.us >= 0 ? '+' : ''}${Math.round((L30.us - b1.us) * 100)}bp` : '') + ' · 금리가 오르면 장기채 가격은 크게 약세',
      long: { score, label: lv[0], tone: lv[1], why: `30년 금리 2017년 이후 상위 ${Math.max(1, Math.round(100 - q))}%` + (ry ? ` · 실질금리 ${ry.display}` : '') + ' · 원화 투자 시 환율 변동도 받음' },
      ultra: ultra(LR.calc.us30(D.L, L30.us, L30.d), '', (w) => LR.calc.us30(D.L, L30.us, L30.d, w)),
      headline: `미국 30년 ${L30.us.toFixed(2)}%는 2017년 이후 상위 ${Math.max(1, Math.round(100 - q))}% 수준이에요. 만기가 길어 금리가 1%p 움직이면 가격이 약 15% 안팎 움직여요.`,
      spark: T30.slice(-250).map((r) => r.us), sparkCap: '미국 30년 금리 최근 1년', big: L30.us.toFixed(2) + '%' };
  };
  A.bond_kr = (D) => {
    const { T, KRm } = bondBase(D), K = T[T.length - 1], k10 = KRm[KRm.length - 1];
    const q30 = pct(T.map((r) => r.kr), K.kr), score = Math.round(q30), lv = MK.LONG(score), k50 = maOf(T, 'kr', 50), k200 = maOf(T, 'kr', 200), k1 = back(T, K.d, 30);
    return { id: 'bond_kr', name: '한국채 30년', href: 'bond/', asOf: K.d, tenor: '장기채 · 30년물',
      now: { text: `${K.kr.toFixed(3)}%`, sub: `한국 30년 국고채 · ${kDate(K.d)}` + (k10 ? ` · 10년 ${k10.v.toFixed(2)}%(${+k10.m.slice(5)}월 평균)` : '') },
      short: K.kr > k50 && K.kr > k200 ? { label: '금리 상승 추세', tone: 'warn' } : K.kr < k50 && K.kr < k200 ? { label: '금리 하락 추세', tone: 'ok' } : { label: '방향 탐색', tone: 'neu' },
      shortWhy: `30년물 50일선 ${k50.toFixed(2)}% · 200일선 ${k200.toFixed(2)}%` + (k1 ? ` · 1개월 ${K.kr - k1.kr >= 0 ? '+' : ''}${Math.round((K.kr - k1.kr) * 100)}bp` : ''),
      long: { score, label: lv[0], tone: lv[1], why: `30년 금리 2017년 이후 상위 ${Math.max(1, Math.round(100 - q30))}% · 환율 위험 없음` },
      ultra: ultra(LR.calc.kr30(D.L, K.kr, K.d), '', (w) => LR.calc.kr30(D.L, K.kr, K.d, w)),
      headline: `한국 30년 ${K.kr.toFixed(3)}%로 미국 30년보다 낮지만 환율 위험이 없어요. 30년물은 2012년에 처음 나와 그 이전 기록이 없어요.`,
      spark: T.slice(-250).map((r) => r.kr), sparkCap: '한국 30년 금리 최근 1년', big: K.kr.toFixed(3) + '%' };
  };
  // S&P 500 3년 점수: 선행 PER 30% + 위험 프리미엄 30% + 지수/M2 30% + 최고점 대비 10%
  MK.spScore = (pe, erp, M2, dd) => Math.round(0.3 * clip(50 + (pe.avg10 / pe.value - 1) * 250) + 0.3 * (erp == null ? 50 : clip(erp / 4 * 100)) + 0.3 * (M2 ? clip(50 - M2.dev * 5 / 3) : 50) + 0.1 * clip(-dd / 30 * 100));
  MK.compute = (D, ids) => (ids || ['gold', 'btc', 'kospi', 'sp500', 'usd', 'bond_us', 'bond_kr']).map((id) => { try { return A[id](D); } catch (e) { console.error(id, e); return { id, error: true }; } });

  // ---------- 오늘의 판정 카드 (비트코인 페이지 형식: 큰 판정 + 게이지)
  const TONE = { ok: 'var(--ok, #2f7d4f)', bad: 'var(--bad, #b4412f)', warn: 'var(--warn, #b7791f)', neu: 'var(--neutral, #8a857a)' };
  MK.TONE = TONE;
  const gauge = (segs, pos, ticks) => `<div class="vc-g">${segs.map((s) => `<span style="left:${s[0]}%;width:${s[1] - s[0]}%;background:${s[2]}"></span>`).join('')}<b style="left:${Math.max(0, Math.min(100, pos))}%"></b></div><div class="vc-t">${ticks.map((t) => `<span>${t}</span>`).join('')}</div>`;
  MK.LONG_GAUGE = (score) => gauge([[0, 20, TONE.bad], [20, 40, TONE.neu], [40, 60, 'color-mix(in srgb, ' + TONE.ok + ' 55%, transparent)'], [60, 100, TONE.ok]], score, ['비쌈', '보통', '매력 있음', '매력 높음']);
  // 초장기: 왼쪽 = 기준보다 크게 비쌈(+100%), 오른쪽 = 크게 쌈(−60%)
  const upos = (dev) => (100 - Math.max(-60, Math.min(100, dev))) / 160 * 100;
  MK.ULTRA_GAUGE = (dev) => gauge([[0, upos(40), TONE.bad], [upos(40), upos(15), TONE.warn], [upos(15), upos(-10), TONE.neu], [upos(-10), upos(-30), 'color-mix(in srgb, ' + TONE.ok + ' 55%, transparent)'], [upos(-30), 100, TONE.ok]], upos(dev), ['크게 고평가', '적정', '크게 저평가']);
  MK.card = (host, a, opt) => {
    opt = opt || {};
    if (!a || a.error) { host.innerHTML = '<div class="vc"><p>판정을 불러오지 못했습니다.</p></div>'; return; }
    const u = a.ultra;
    host.innerHTML = `<section class="vc" aria-label="오늘의 판정">
      <div class="vc-k">${opt.title || '오늘의 판정 · 3년 장기 기준'}</div>
      <div class="vc-big" style="color:${TONE[a.long.tone]}">${a.long.label}<small> ${a.long.score}점</small></div>
      <p class="vc-desc"></p>
      <div class="vc-rows">
        <div class="vc-row"><div class="vc-h"><b>단기 추세</b><span>몇 주~몇 달</span></div><div class="vc-v"><span class="vc-pill" style="--tone:${TONE[a.short.tone]}">${a.short.label}</span><p class="vc-why" data-k="s"></p></div></div>
        <div class="vc-row"><div class="vc-h"><b>장기 3년</b><span>지금 얼마나 싼가</span></div><div class="vc-v"><span class="vc-pill" style="--tone:${TONE[a.long.tone]}">${a.long.label} · ${a.long.score}점</span>${MK.LONG_GAUGE(a.long.score)}<p class="vc-why" data-k="l"></p></div></div>
        <div class="vc-row"><div class="vc-h"><b>초장기</b><span>${u && u.calc && u.calc.win ? '최근 ' + u.calc.win + '년 평균·추세 대비' : '수십 년 평균·추세 대비'}</span></div><div class="vc-v">${u ? `<span class="vc-pill" style="--tone:${TONE[u.tone]}">${u.label} · ${u.dev > 0 ? '+' : ''}${Math.round(u.dev)}%</span>${MK.ULTRA_GAUGE(u.dev)}` : '—'}<p class="vc-why" data-k="u"></p></div></div>
      </div>
      <p class="vc-note">바닥과 고점은 미리 알 수 없어요. 단기 추세의 반전 신호는 오르기 시작한 걸 확인하는 신호라 켜질 땐 보통 저점에서 이미 올라 있고, 장기·초장기는 반전 여부를 빼고 가격 수준만 봅니다. 참고용이며 투자 권유가 아닙니다.</p>
    </section>`;
    host.querySelector('.vc-desc').textContent = opt.desc || a.headline || '';
    host.querySelector('[data-k="s"]').textContent = a.shortWhy || '';
    host.querySelector('[data-k="l"]').textContent = a.long.why || '';
    host.querySelector('[data-k="u"]').textContent = opt.ultraWhy || (u && u.why) || '';
  };
  const css = `.vc{background:var(--panel,#fff);border:1px solid var(--line,#dce0e7);border-radius:16px;padding:22px 24px 18px;box-shadow:var(--site-shadow)}
  .vc-k{font-size:13px;color:var(--muted,#5e6573)}.vc-big{font-size:clamp(34px,5vw,46px);font-weight:800;letter-spacing:-.035em;line-height:1.1;margin:4px 0 6px}.vc-big small{font-size:17px;font-weight:600;color:var(--muted,#5e6573);letter-spacing:0}
  .vc-desc{margin:0 0 14px;color:var(--fg,#16191f);font-size:15px;line-height:1.6;max-width:80ch}
  .vc-rows{display:flex;flex-direction:column}.vc-row{display:grid;grid-template-columns:150px 1fr;gap:16px;padding:14px 0;border-top:1px solid var(--line,#dce0e7)}
  .vc-h b{display:block;font-size:15px}.vc-h span{font-size:12.5px;color:var(--muted,#5e6573)}
  .vc-pill{display:inline-block;font-size:14px;font-weight:700;padding:4px 12px;border-radius:999px;background:color-mix(in srgb,var(--tone) 14%,transparent);color:var(--tone)}
  .vc-g{position:relative;height:12px;border-radius:999px;background:var(--track,#eceef2);margin:12px 0 4px;max-width:640px}.vc-g span{position:absolute;top:0;bottom:0;opacity:.8}.vc-g span:first-child{border-radius:999px 0 0 999px}.vc-g span:nth-last-child(2){border-radius:0 999px 999px 0}
  .vc-g b{position:absolute;top:-6px;width:5px;height:24px;border-radius:3px;background:var(--fg,#16191f);transform:translateX(-2.5px);box-shadow:0 0 0 2px var(--panel,#fff)}
  .vc-t{display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted,#5e6573);max-width:640px}
  .vc-why{font-size:13px;color:var(--muted,#5e6573);margin:6px 0 0;line-height:1.5}
  .vc-note{font-size:12.5px;color:var(--muted,#5e6573);margin:10px 0 0;padding:10px 12px;border-radius:10px;background:var(--track,#eceef2);line-height:1.6}
  @media (max-width:640px){.vc-row{grid-template-columns:1fr;gap:6px}.vc{padding:18px 16px 14px}}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  window.MK = MK;
})();
