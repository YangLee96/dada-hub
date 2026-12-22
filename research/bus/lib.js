// ===== 公交专题 · 共用小工具 =====
window.BUS = (function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => Number(n).toLocaleString('zh-CN');
  const km = m => (m >= 10000 ? `${(m / 1000).toFixed(1)} km` : m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`);
  // 「M390」「专3」「昌15支」写成「… 路」，其他（云海专线A、通医专线5）用线路名
  const lineName = l => (/^[A-Z\u4e00-\u9fff]{0,3}\d+[A-Z支]?$/.test(l.ref) ? `${l.ref} 路` : l.name || l.ref);
  const hav = (a, b) => {
    const r = Math.PI / 180, la1 = a[0] * r, la2 = b[0] * r, dl = (b[1] - a[1]) * r;
    const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dl / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  // 分布图：series = [{ v: 每档个数, colour, label }]，换成占比画。一组画柱子；多组画阶梯线，叠在一起比
  function bars(series, o) {
    const W = 440, H = 200, L = 38, B = 26, T = 10, R = 6;
    const ps = series.map(x => { const t = x.v.reduce((a, b) => a + b, 0) || 1; return x.v.map(v => v / t); });
    const mx = Math.max(...ps.flat()) * 1.1 || 1;
    const n = series[0].v.length, bw = (W - L - R) / n;
    const y = v => T + (H - T - B) * (1 - v / mx);
    let s = '';
    for (let g = 0; g <= 3; g++) {
      const v = (mx / 3) * g, yy = y(v).toFixed(1);
      s += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="rgba(255,255,255,.07)"/><text class="ax" x="${L - 6}" y="${(+yy + 4).toFixed(1)}" text-anchor="end">${Math.round(v * 100)}%</text>`;
    }
    if (series.length === 1) {
      ps[0].forEach((v, i) => {
        s += `<rect x="${(L + i * bw + .6).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(bw - 1.2).toFixed(1)}" height="${(H - B - y(v)).toFixed(1)}" rx="1.5" fill="${series[0].colour}"><title>${esc(o.tip(i))}：${(v * 100).toFixed(1)}%（${series[0].v[i]}）</title></rect>`;
      });
    } else {
      series.forEach((sr, j) => {
        let d = `M${L} ${y(0)}`;
        ps[j].forEach((v, i) => { d += ` V${y(v).toFixed(1)} H${(L + (i + 1) * bw).toFixed(1)}`; });
        d += ` V${y(0)}`;
        s += `<path d="${d} Z" fill="${sr.colour}" fill-opacity=".12"/><path d="${d}" fill="none" stroke="${sr.colour}" stroke-width="2" stroke-linejoin="round"/>`;
      });
      ps[0].forEach((_, i) => {  // 透明的竖条只为了悬停时看数字
        s += `<rect x="${(L + i * bw).toFixed(1)}" y="${T}" width="${bw.toFixed(1)}" height="${H - T - B}" fill="transparent"><title>${esc(o.tip(i))}：${series.map((sr, j) => `${sr.label} ${(ps[j][i] * 100).toFixed(1)}%`).join('，')}</title></rect>`;
      });
    }
    for (let i = 0; i < n; i++) if (o.tick(i)) s += `<text class="ax" x="${(L + i * bw).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(o.tick(i))}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria)}">${s}</svg>`;
  }
  const TICK = {
    spacing: { tip: i => (i === 30 ? '3 km 以上' : `${i * 100}–${(i + 1) * 100} m`), tick: i => (i % 5 === 0 ? (i ? `${i / 10} km` : '0') : '') },
    len: { tip: i => (i === 30 ? '60 km 以上' : `${i * 2}–${i * 2 + 2} km`), tick: i => (i % 5 === 0 ? `${i * 2} km` : '') },
    det: { tip: i => (i === 20 ? '3.0 以上' : `${(1 + i / 10).toFixed(1)}–${(1.1 + i / 10).toFixed(1)}`), tick: i => (i % 5 === 0 ? (1 + i / 10).toFixed(1) : '') }
  };
  return { esc, num, km, lineName, hav, bars, TICK };
})();
