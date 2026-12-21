// ===== 地铁 · 专题首页（数字、搜索）和形态图鉴页（形态目录、国家矩阵）共用 =====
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
  // 没有案例时：明确写了「这个国家没有」的显示「无」，否则是还没收录「—」
  const cell0 = (f, k) => ((f.cases || []).some(c => c.country === k && c.none) ? '无' : '—');

  const fmt = v => (v == null ? '—' : Number(v).toLocaleString('en-US'));
  const set = (id, v) => { const el = document.getElementById(id); if (el && v != null) el.textContent = v; };
  set('n-forms', data.forms.length); set('n-st', meta.kb_stations && fmt(meta.kb_stations)); set('n-city', meta.kb_cities);
  if (meta.lines && document.getElementById('geocount')) document.getElementById('geocount').textContent =
    `${meta.kb_cities} 城完整线网 ${meta.kb_lines} 条线路、${fmt(meta.kb_stations)} 个车站；加上只为案例采集的其他城市线路，一共 ${meta.lines} 条。数据抓取于 ${meta.fetched}。`;

  // 首页搜索框 → 车站知识库
  const hq = document.getElementById('hubq'), go = () => { location.href = 'stations.html' + (hq.value.trim() ? '?q=' + encodeURIComponent(hq.value.trim()) : ''); };
  if (hq) {
    hq.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    document.getElementById('hubgo').addEventListener('click', go);
  }

  // 形态目录（只在形态图鉴页）
  if (!document.getElementById('layers')) return;
  const LETTER = { topo: 'T', interval: 'S', station: 'C' };
  document.getElementById('layers').innerHTML = data.layers.map(l => `
    <div class="layer-block c-${l.color}" id="layer-${l.id}">
      <div class="layer-head reveal"><span class="kicker">${LETTER[l.id] || ''} · ${esc(l.name)}</span><h3>${esc(l.title)}</h3><span class="q">${esc(l.q)}</span></div>
      <div class="form-grid">${data.forms.filter(f => f.layer === l.id).map(f => `
        <a class="fcard reveal" href="form.html?id=${f.id}">
          <div class="schem">${SUBWAY_SCHEM.svg(f.id)}</div>
          <div class="top-row"><span class="fid">${f.id}</span><h4>${esc(f.name)}</h4></div>
          <div class="al">${esc(f.alias)}</div>
          <p>${esc(f.summary)}</p>
          <div class="flags">${f.noCases ? '<span class="flag off">运营现象，不放地点案例</span>' : order.map(k => { const v = n(f, k); return `<span class="flag ${v ? '' : 'off'}">${C[k].flag} ${v || cell0(f, k)}</span>`; }).join('')}</div>
        </a>`).join('')}</div>
    </div>`).join('');

  // 国家 × 形态 矩阵
  document.getElementById('matrixbox').innerHTML = `<table class="matrix"><thead><tr><th>形态</th>${order.map(k => `<th>${C[k].flag} ${C[k].name}</th>`).join('')}</tr></thead><tbody>` +
    data.forms.map(f => { const l = data.layers.find(x => x.id === f.layer); return `<tr class="c-${l.color}"><td class="fn"><a href="form.html?id=${f.id}"><b>${f.id}</b>${esc(f.name)}</a></td>${f.noCases
      ? `<td colspan="${order.length}" class="na">运营现象，没有固定地点，不放案例</td>`
      : order.map(k => { const v = n(f, k); return `<td>${v ? `<a href="form.html?id=${f.id}#${k}">${v}</a>` : `<span class="no">${cell0(f, k)}</span>`}</td>`; }).join('')}</tr>`; }).join('') +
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
