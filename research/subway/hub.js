// ===== 地铁形态研究 · 专题首页：形态目录 + 国家矩阵 =====
(async function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const [data, comp, meta] = await Promise.all([
    fetch('data/forms.json').then(r => r.json()),
    fetch('data/computed.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
    fetch('data/meta.json').then(r => r.ok ? r.json() : {}).catch(() => ({}))
  ]);
  const C = data.countries, order = ['cn', 'jp', 'us', 'uk'];
  const casesOf = f => (f.cases || []).concat(comp[f.id] || []);
  const n = (f, k) => casesOf(f).filter(c => c.country === k && !c.none).length;
  const total = data.forms.reduce((s, f) => s + casesOf(f).filter(c => !c.none).length, 0);

  document.getElementById('hubstats').innerHTML = [
    [data.forms.length, '种形态', 'cyan'], [order.length, '个国家', 'pink'], [total, '个真实案例', 'yellow'], [meta.lines || '—', '条线路数据', 'green']
  ].map(([v, s, c]) => `<div class="stat c-${c}"><b>${v}</b><span>${s}</span></div>`).join('');
  if (meta.lines) document.getElementById('geocount').textContent = `目前收录 ${meta.lines} 条线路、${meta.stations} 个车站，数据抓取于 ${meta.fetched}。`;

  // 形态目录
  document.getElementById('layers').innerHTML = data.layers.map(l => `
    <div class="layer-block c-${l.color}">
      <div class="layer-head reveal"><span class="kicker">${esc(l.name)}</span><h3>破坏「${esc(l.breaks)}」</h3><span class="q">${esc(l.q)}</span></div>
      <div class="form-grid">${data.forms.filter(f => f.layer === l.id).map(f => `
        <a class="fcard reveal ${f.id === 'J4' ? 'new' : ''}" href="form.html?id=${f.id}">
          <div class="schem">${SUBWAY_SCHEM.svg(f.id)}</div>
          <div class="top-row"><span class="fid">${f.id}</span><h4>${esc(f.name)}</h4>${f.id === 'J4' ? '<span class="badge-new">日本独有</span>' : ''}</div>
          <div class="al">${esc(f.alias)}</div>
          <p>${esc(f.summary)}</p>
          <div class="flags">${order.map(k => { const v = n(f, k); return `<span class="flag ${v ? '' : 'off'}">${C[k].flag} ${v || '—'}</span>`; }).join('')}</div>
        </a>`).join('')}</div>
    </div>`).join('');

  // 国家 × 形态 矩阵
  document.getElementById('matrixbox').innerHTML = `<table class="matrix"><thead><tr><th>形态</th>${order.map(k => `<th>${C[k].flag} ${C[k].name}</th>`).join('')}</tr></thead><tbody>` +
    data.forms.map(f => { const l = data.layers.find(x => x.id === f.layer); return `<tr class="c-${l.color}"><td class="fn"><b>${f.id}</b>${esc(f.name)}</td>${order.map(k => { const v = n(f, k); return `<td>${v ? `<a href="form.html?id=${f.id}#${k}">${v}</a>` : '<span class="no">—</span>'}</td>`; }).join('')}</tr>`; }).join('') +
    '</tbody></table>';

  // 渲染后补进场动画与卡片聚光
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.05 });
  document.querySelectorAll('#layers .reveal').forEach(el => io.observe(el));
  document.addEventListener('pointermove', e => {
    const el = e.target.closest && e.target.closest('.fcard'); if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`); el.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
})();
