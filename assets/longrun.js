/* 초장기(수십 년) 관점 공통 모듈 — 모든 페이지에서 같은 기준으로 판정 */
(function () {
  const LR = {};
  const BASE = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/assets\/longrun\.js.*$/, '') : '../';
  LR.load = () => fetch(BASE + 'longrun/longrun.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.json());

  // 로그 선형 추세: ln(값) = a + b·연도
  LR.fitLog = (rows) => {
    const xs = rows.map((r) => r[0]), ys = rows.map((r) => Math.log(r[1])), n = xs.length;
    const mx = xs.reduce((s, x) => s + x, 0) / n, my = ys.reduce((s, y) => s + y, 0) / n;
    let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
    const b = sxy / sxx, a = my - b * mx;
    return { a, b, at: (t) => Math.exp(a + b * t), cagr: Math.exp(b) - 1 };
  };
  LR.yearFrac = (d) => { const t = new Date(d + 'T00:00:00Z'); const y = t.getUTCFullYear(); return y + (t - Date.UTC(y, 0, 1)) / (365.25 * 864e5); };

  // 사는 사람 기준 판정. dev = (지금 / 기준 − 1) × 100. 양수면 비쌈.
  LR.verdict = (dev) => dev <= -36 ? ['크게 저평가', 'ok'] : dev <= -12 ? ['저평가', 'ok'] : dev < 12 ? ['적정', 'neu'] : dev < 36 ? ['고평가', 'warn'] : ['크게 고평가', 'bad']; // 판정표 점수(50 − 편차×5/6)의 20점 구간과 같음
  LR.TONE = { ok: 'var(--ok, #2f7d4f)', bad: 'var(--bad, #b4412f)', warn: 'var(--warn, #b7791f)', neu: 'var(--neutral, #8a857a)' };

  // 작은 차트: 연간 값 + 기준선(추세 또는 평균) + 지금 점
  LR.chart = (el, rows, ref, cur, opt) => {
    const W = Math.max(280, el.clientWidth || 600), H = 170, m = { l: 48, r: 14, t: 10, b: 22 };
    const all = rows.map((r) => r[1]).concat(cur ? [cur[1]] : []).concat(rows.filter((r) => opt.start == null || r[0] >= opt.start).map((r) => ref(r[0])));
    const log = !!opt.log, f = log ? Math.log : (v) => v;
    let lo = Math.min(...all), hi = Math.max(...all); if (!log) { const p = (hi - lo) * 0.08; lo -= p; hi += p; }
    const x0 = rows[0][0], x1 = cur ? Math.max(cur[0], rows[rows.length - 1][0]) : rows[rows.length - 1][0];
    const X = (x) => m.l + (x - x0) / (x1 - x0) * (W - m.l - m.r), Y = (v) => m.t + (f(hi) - f(v)) / (f(hi) - f(lo)) * (H - m.t - m.b);
    const ticks = log ? (() => { const t = []; for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) for (const k of [1, 3]) { const v = k * 10 ** e; if (v >= lo && v <= hi) t.push(v); } return t; })() : (() => { const s = (hi - lo) / 4, t = []; for (let i = 0; i <= 4; i++) t.push(lo + s * i); return t; })();
    const fmt = opt.fmt || ((v) => v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? Math.round(v) : v.toFixed(1));
    let g = '';
    for (const v of ticks) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--line, #dce0e7)"/><text x="${m.l - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--muted, #5e6573)">${fmt(v)}</text>`;
    const span = x1 - x0, step = span > 50 ? 20 : span > 25 ? 10 : 5;
    for (let yv = Math.ceil(x0 / step) * step; yv <= x1; yv += step) g += `<text x="${X(yv).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="11" fill="var(--muted, #5e6573)">${yv}</text>`;
    const rs = opt.start != null ? Math.max(x0, opt.start) : x0;
    if (opt.start != null && opt.start > x0) g += `<rect x="${X(rs).toFixed(1)}" y="${m.t}" width="${(X(x1) - X(rs)).toFixed(1)}" height="${H - m.t - m.b}" fill="var(--warn, #b7791f)" opacity=".07"/>`;
    const refPts = []; for (let i = 0; i <= 40; i++) { const xv = rs + (x1 - rs) * i / 40; refPts.push(`${X(xv).toFixed(1)},${Y(ref(xv)).toFixed(1)}`); }
    g += `<polyline points="${refPts.join(' ')}" fill="none" stroke="var(--warn, #b7791f)" stroke-width="1.6" stroke-dasharray="5 4"/>`;
    g += `<polyline points="${rows.map((r) => `${X(r[0]).toFixed(1)},${Y(r[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="${opt.color || 'var(--fg, #16191f)'}" stroke-width="2" stroke-linejoin="round"/>`;
    if (cur) g += `<circle cx="${X(cur[0]).toFixed(1)}" cy="${Y(cur[1]).toFixed(1)}" r="5" fill="var(--panel, #fff)" stroke="var(--bad, #b4412f)" stroke-width="2.5"/>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${opt.label || '초장기 추세'}">${g}</svg>`;
  };

  // 박스 그리기. cfg: {title, sub, dev, explain, rows, ref, cur, log, color, refLabel, method, source}
  LR.box = (host, cfg) => {
    const [label, tone] = cfg.verdict || LR.verdict(cfg.dev);
    host.classList.add('lr-box');
    host.innerHTML = `<div class="lr-top"><div><h2>${cfg.title || '초장기 관점'}</h2><p class="lr-sub">${cfg.sub || ''}</p></div><span class="lr-pill" style="--tone:${LR.TONE[tone]}">${label}</span></div>
      <p class="lr-explain"></p><div class="lr-legend"><span><i style="background:${cfg.color || 'var(--fg, #16191f)'}"></i>연간 ${cfg.what || '값'}</span><span><i class="dash"></i>${cfg.refLabel}</span><span><i class="dot"></i>지금</span>${cfg.start ? `<span><i class="win"></i>판정 기간 ${cfg.start}년~</span>` : ''}</div>
      <div class="lr-chart"></div>${cfg.sens ? `<div class="lr-sens"><div class="lr-sh">기간을 바꾸면 이렇게 달라져요</div><div class="lr-sg">${cfg.sens.map((x) => `<div class="lr-sc${x.win === (cfg.win == null ? LR.WINDOW : cfg.win) ? ' on' : ''}"><span>${x.win ? '최근 ' + x.win + '년' : '전체 (' + x.start + '~)'}</span><b style="color:${LR.TONE[x.tone]}">${x.dev > 0 ? '+' : ''}${Math.round(x.dev)}%</b><small>${x.label}</small></div>`).join('')}</div></div>` : ''}<p class="lr-method"></p>`;
    host.querySelector('.lr-explain').textContent = cfg.explain;
    host.querySelector('.lr-method').textContent = cfg.method + (cfg.source ? ' · 출처: ' + cfg.source : '') + ' · 초장기 판정은 시점을 알려 주지 않아요. 참고용이며 투자 권유가 아닙니다.';
    const draw = () => LR.chart(host.querySelector('.lr-chart'), cfg.rows, cfg.ref, cfg.cur, cfg);
    draw(); let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(draw, 150); });
    return [label, tone];
  };

  // 공통 스타일
  const css = `.lr-box{background:var(--panel,#fff);border:1px solid var(--line,#dce0e7);border-radius:16px;padding:20px 22px;box-shadow:var(--site-shadow);min-width:0}
  .lr-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}.lr-box h2{font-size:17px;margin:0;font-weight:700}
  .lr-sub{font-size:13px;color:var(--muted,#5e6573);margin:2px 0 0}.lr-pill{font-size:18px;font-weight:700;padding:6px 16px;border-radius:999px;background:color-mix(in srgb,var(--tone) 14%,transparent);color:var(--tone);white-space:nowrap}
  .lr-explain{font-size:14.5px;line-height:1.65;margin:12px 0 6px}.lr-legend{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:12.5px;color:var(--muted,#5e6573)}
  .lr-legend i{display:inline-block;width:14px;height:3px;border-radius:2px;vertical-align:middle;margin-right:6px}.lr-legend i.dash{background:repeating-linear-gradient(90deg,var(--warn,#b7791f) 0 5px,transparent 5px 9px)}
  .lr-legend i.dot{width:9px;height:9px;border-radius:50%;border:2px solid var(--bad,#b4412f);background:transparent}.lr-chart{margin-top:6px}
  .lr-legend i.win{width:12px;height:10px;border-radius:2px;background:var(--warn,#b7791f);opacity:.25}
  .lr-sens{margin-top:12px}.lr-sh{font-size:13px;font-weight:700;margin-bottom:6px}.lr-sg{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
  .lr-sc{border:1px solid var(--line,#dce0e7);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:1px;font-size:12px;color:var(--muted,#5e6573)}.lr-sc b{font-size:17px;font-variant-numeric:tabular-nums}.lr-sc.on{border-color:var(--fg,#16191f);box-shadow:0 0 0 1px var(--fg,#16191f)}
  @media (max-width:640px){.lr-sg{grid-template-columns:repeat(3,minmax(0,1fr))}}
  .lr-method{font-size:12.5px;color:var(--muted,#5e6573);margin:8px 0 0;line-height:1.6}`;
  const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);

  // 자산별 초장기 계산 — 기본 20년 창(window). 첫 화면과 각 페이지가 같은 숫자를 쓰도록 한곳에.
  LR.WINDOW = 15;
  LR.WINDOWS = [10, 15, 20, 30, 0]; // 0 = 데이터 전체
  const startOf = (date, win, floor) => Math.max(floor || 0, win ? new Date(date).getUTCFullYear() - win : 0);
  const trendCalc = (rows, now, date, win, floor) => { const s0 = startOf(date, win, floor), use = rows.filter((r) => r[0] >= s0), f = LR.fitLog(use), t = LR.yearFrac(date), base = f.at(t);
    return { rows, use, start: use[0][0], ref: f.at, cur: [t, now], dev: (now / base - 1) * 100, base, cagr: f.cagr, win: win || 0 }; };
  const meanCalc = (rows, now, date, win, floor, inv) => { const s0 = startOf(date, win, floor), use = rows.filter((r) => r[0] >= s0), base = use.reduce((s, r) => s + r[1], 0) / use.length, t = LR.yearFrac(date);
    return { rows, use, start: use[0][0], ref: () => base, cur: [t, now], dev: inv ? (base / now - 1) * 100 : (now / base - 1) * 100, base, win: win || 0 }; };
  LR.calc = {
    gold: (L, price, date, win = LR.WINDOW) => Object.assign(trendCalc(L.series.gold.rows, price, date, win, 1971), { source: L.series.gold.source, kind: 'trend' }),
    kospi: (L, now, date, scale, win = LR.WINDOW) => Object.assign(trendCalc(L.series.kr_share.rows.map((r) => [r[0], r[1] * scale]), now, date, win), { source: L.series.kr_share.source, kind: 'trend' }),
    sp500price: (L, now, date, scale, win = LR.WINDOW) => Object.assign(trendCalc(L.series.us_share.rows.map((r) => [r[0], r[1] * scale]), now, date, win), { source: L.series.us_share.source, kind: 'trend' }),
    usdkrw: (L, now, date, win = LR.WINDOW) => Object.assign(meanCalc(L.series.usdkrw.rows, now, date, win, 1998), { source: L.series.usdkrw.source, kind: 'mean' }),
    us10: (L, now, date, win = LR.WINDOW) => Object.assign(meanCalc(L.series.us10.rows, now, date, win, 0, true), { source: L.series.us10.source, kind: 'mean' }),
    us30: (L, now, date, win = LR.WINDOW) => Object.assign(meanCalc(L.series.us30.rows, now, date, win, 0, true), { source: L.series.us30.source, kind: 'mean' }),
    kr30: (L, now, date, win = LR.WINDOW) => Object.assign(meanCalc(L.series.kr30.rows, now, date, win, 0, true), { source: L.series.kr30.source, kind: 'mean' }),
    kr10: (L, now, date, win = LR.WINDOW) => Object.assign(meanCalc(L.series.kr10.rows, now, date, win, 0, true), { source: L.series.kr10.source, kind: 'mean' }),
    nasdaq: (L, now, date, win = LR.WINDOW) => Object.assign(trendCalc(L.series.nasdaq.rows, now, date, win), { source: L.series.nasdaq.source, kind: 'trend' }),
    wti: (L, now, date, win = LR.WINDOW) => Object.assign(meanCalc(L.series.wti.rows, now, date, win), { source: L.series.wti.source, kind: 'mean' })
  };
  // S&P 500 ÷ 미국 M2: 지금 비율이 기간 평균보다 얼마나 높은가 (+면 비쌈)
  LR.spM2 = (L, spNow, m2Now, scale, win = LR.WINDOW) => { const m = new Map(L.series.us_m2.rows), y1 = new Date().getUTCFullYear(), use = L.series.us_share.rows.filter((r) => m.has(r[0]) && (!win || r[0] >= y1 - win)).map((r) => r[1] * scale / m.get(r[0])), avg = use.reduce((a, b) => a + b, 0) / use.length, cur = spNow / m2Now; return { avg, cur, dev: (cur / avg - 1) * 100 }; };
  // S&P 500 ÷ 미국 명목 GDP (버핏 지표와 같은 생각, KOSPI의 시가총액/GDP에 해당)
  LR.spGDP = (L, spNow, gdpNow, scale, win = LR.WINDOW) => { const m = new Map(L.series.us_gdp.rows), y1 = new Date().getUTCFullYear(), use = L.series.us_share.rows.filter((r) => m.has(r[0]) && (!win || r[0] >= y1 - win)).map((r) => r[1] * scale / m.get(r[0])), avg = use.reduce((a, b) => a + b, 0) / use.length, cur = spNow / gdpNow; return { avg, cur, dev: (cur / avg - 1) * 100 }; };
  // 기간별 민감도: [{win, start, dev, label, tone}]
  LR.sens = (fn) => LR.WINDOWS.map((w) => { const c = fn(w), v = LR.verdict(c.dev); return { win: w, start: c.start, dev: c.dev, label: v[0], tone: v[1], cagr: c.cagr, base: c.base }; });
  // 비트코인: 2009-01-03(제네시스) 이후 일수와 가격의 로그-로그 추세(파워 법칙)
  LR.btcPower = (rows) => { // rows: [[date, price]] (주 1회 이상 간격으로 솎아 씀)
    const g = Date.UTC(2009, 0, 3), pts = []; let last = -1e9;
    for (const [d, p] of rows) { const t = Date.parse(d + 'T00:00:00Z'); if (t - last >= 7 * 864e5 && p > 0) { pts.push([Math.log10((t - g) / 864e5), Math.log10(p)]); last = t; } }
    const n = pts.length, mx = pts.reduce((s, q) => s + q[0], 0) / n, my = pts.reduce((s, q) => s + q[1], 0) / n;
    let sxy = 0, sxx = 0; pts.forEach(([x, y]) => { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; });
    const b = sxy / sxx, a = my - b * mx;
    return { fair: (d) => 10 ** (a + b * Math.log10((Date.parse(d + 'T00:00:00Z') - g) / 864e5)), b, n };
  };
  window.LR = LR;
})();
