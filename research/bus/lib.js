// ===== 公交专题 · 共用小工具 =====
window.BUS = (function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => Number(n).toLocaleString('zh-CN');
  const km = m => (m >= 10000 ? `${(m / 1000).toFixed(1)} km` : m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`);
  // 按编号前缀分组上色：只按编号写法分，不代表官方线路类别
  const GRP = {
    num: { label: '纯数字', colour: '#30d158' },
    M: { label: 'M 开头', colour: '#ffd60a' },
    B: { label: 'B 开头', colour: '#ff9f0a' },
    E: { label: 'E 开头', colour: '#ff6961' },
    other: { label: '其他', colour: '#bf8cff' }
  };
  const lineName = l => (/^[A-Z]*\d+[A-Z]?$/.test(l.ref) ? `${l.ref} 路` : l.name || l.ref);
  const hav = (a, b) => {
    const r = Math.PI / 180, la1 = a[0] * r, la2 = b[0] * r, dl = (b[1] - a[1]) * r;
    const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dl / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  // 两组分布并排的柱状图：a、b 是每档的个数，换成占比画
  function bars2(a, b, o) {
    const W = 560, H = 210, L = 34, B = 26, T = 8, R = 6;
    const sa = a.reduce((x, y) => x + y, 0) || 1, sb = b.reduce((x, y) => x + y, 0) || 1;
    const pa = a.map(v => v / sa), pb = b.map(v => v / sb);
    const mx = Math.max(...pa, ...pb) * 1.08 || 1;
    const n = a.length, bw = (W - L - R) / n;
    const y = v => T + (H - T - B) * (1 - v / mx);
    let s = '';
    for (let k = 0; k <= 4; k++) {
      const v = (mx / 4) * k; const yy = y(v).toFixed(1);
      s += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="rgba(255,255,255,.06)"/><text class="ax" x="${L - 6}" y="${(+yy + 4).toFixed(1)}" text-anchor="end">${Math.round(v * 100)}%</text>`;
    }
    for (let i = 0; i < n; i++) {
      const x = L + i * bw;
      s += `<rect x="${(x + 1).toFixed(1)}" y="${y(pa[i]).toFixed(1)}" width="${(bw / 2 - 1).toFixed(1)}" height="${(H - B - y(pa[i])).toFixed(1)}" rx="1.5" fill="#30d158"><title>${esc(o.tip(i))} · 公交 ${(pa[i] * 100).toFixed(1)}%</title></rect>`;
      s += `<rect x="${(x + bw / 2).toFixed(1)}" y="${y(pb[i]).toFixed(1)}" width="${(bw / 2 - 1).toFixed(1)}" height="${(H - B - y(pb[i])).toFixed(1)}" rx="1.5" fill="#64d2ff"><title>${esc(o.tip(i))} · 地铁 ${(pb[i] * 100).toFixed(1)}%</title></rect>`;
      if (o.tick(i)) s += `<text class="ax" x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(o.tick(i))}</text>`;
    }
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria)}">${s}</svg>`;
  }
  return { esc, num, km, GRP, lineName, hav, bars2 };
})();
