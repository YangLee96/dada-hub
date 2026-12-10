// ===== 形态详情页：form.html?id=T4#uk =====
(async function () {
  const root = document.getElementById('form-root');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const id = (new URLSearchParams(location.search).get('id') || 'T1').toUpperCase();
  const [data, comp] = await Promise.all([
    fetch('data/forms.json').then(r => r.json()),
    fetch('data/computed.json').then(r => r.ok ? r.json() : {}).catch(() => ({}))
  ]);
  const forms = data.forms, f = forms.find(x => x.id === id);
  if (!f) {
    // 移除或改了编号的形态，旧链接给个说明
    //   J4 列车分割 / 并合：收紧收录口径时移除（地铁里没有这种形态）
    //   S5 制式差异、C1 宏站覆盖、C2 切换迟缓：专题只研究线路形态，车辆和信号覆盖不算；其余车站形态 C3–C6 改为 C1–C4
    //   之后又去掉「归属缺失」（新站 / 新频点：是数据库更新问题，不是线路形态），「站名歧义」从 C4 改为 C3
    const GONE = {
      J4: '「J4 列车分割 / 并合」已从专题移除：它只出现在日本的私铁和 JR，专题现在只收地铁。',
      S5: '「S5 制式差异」已从专题移除：专题只研究线路形态，车辆制式（钢轮、胶轮、单轨、直线电机）不算。',
      C4: '车站形态重新编号了，原来的「C4 站名歧义」现在是 <a class="inline" href="form.html?id=C3">C3</a>。',
      C5: '「归属缺失」（新站 / 新频点）已从专题移除：它是数据库更新跟不上的问题，不是线路本身的形态。',
      C6: '车站形态重新编号了，原来的「C6 站名歧义」现在是 <a class="inline" href="form.html?id=C3">C3</a>。'
    };
    const gone = GONE[id] || '';
    root.innerHTML = `<section class="fhero"><h1>没有这个形态</h1><p class="lede">${gone}<a class="more" href="./">回到地铁专题 ›</a></p></section>`;
    return;
  }
  const layer = data.layers.find(l => l.id === f.layer);
  root.className = 'wrap c-' + layer.color;
  document.title = `${f.id} ${f.name} · 形态分析 · 地铁 · DADA.YOU 创意台`;

  const cases = (f.cases || []).slice();
  (comp[f.id] || []).forEach(c => cases.push({ ...c, computed: true }));
  const C = data.countries, order = ['cn', 'jp', 'us', 'uk'];
  const count = k => cases.filter(c => c.country === k && !c.none).length;
  const idx = forms.indexOf(f), prev = forms[idx - 1], next = forms[idx + 1];

  root.innerHTML = `
  <section class="fhero">
    <div class="crumb reveal"><a href="../../">首页</a> › <a href="../">研究</a> › <a href="./">地铁</a> › <a href="./#catalog">形态分析</a> › ${esc(f.id)}</div>
    <span class="kicker reveal">${esc(layer.name)} · 破坏「${esc(layer.breaks)}」</span>
    <h1 class="reveal"><span class="fid">${esc(f.id)}</span>${esc(f.name)}</h1>
    <div class="alias reveal">${esc(f.alias)}</div>
    <p class="lede reveal">${esc(f.summary)}</p>
  </section>
  <section class="sec" style="padding-top:8px">
    <div class="explain">
      <div class="panel reveal"><div class="schem-lg">${SUBWAY_SCHEM.svg(f.id)}</div></div>
      <div class="panel reveal"><h3>是什么</h3><p>${esc(f.what)}</p></div>
    </div>
    <div class="duo">
      <div class="panel reveal"><h3>对到站识别的影响</h3><ul class="bul bad">${f.impact.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="panel reveal"><h3>识别对策</h3><ul class="bul good">${f.strategy.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
    </div>
  </section>
  <section class="sec" id="cases">
    <div class="sec-h reveal"><h2>真实案例。</h2>${cases.length ? '<span class="crumb">地图线路来自 OpenStreetMap，可拖动缩放，也可切换到 Google 地图对照</span>' : ''}</div>
    ${cases.length ? `<div class="seg" id="seg"><button data-k="" class="on">全部<span class="n">${cases.filter(c => !c.none).length}</span></button>${order.map(k => `<button data-k="${k}">${C[k].flag} ${C[k].name}<span class="n">${count(k)}</span></button>`).join('')}</div>` : ''}
    <div class="cases" id="caselist">${cases.length ? '' : `<div class="case none"><div class="info"><p>${esc(f.noCases || '暂无案例。')}</p></div></div>`}</div>
  </section>
  <nav class="fnav">
    ${prev ? `<a href="form.html?id=${prev.id}"><small>‹ 上一个</small><b>${prev.id} ${esc(prev.name)}</b></a>` : '<span></span>'}
    ${next ? `<a class="r" href="form.html?id=${next.id}"><small>下一个 ›</small><b>${next.id} ${esc(next.name)}</b></a>` : `<a class="r" href="./"><small>全部看完了</small><b>回到形态目录 ›</b></a>`}
  </nav>`;

  const list = document.getElementById('caselist');
  const sorted = cases.slice().sort((a, b) => order.indexOf(a.country) - order.indexOf(b.country));
  sorted.forEach((c, i) => {
    const el = document.createElement('article');
    el.dataset.k = c.country;
    const flag = `${C[c.country].flag} ${C[c.country].name}`;
    if (c.none) {
      el.className = 'case none reveal';
      el.innerHTML = `<div class="info"><div class="where">${flag}</div><p>${esc(c.text)}</p></div>`;
      list.appendChild(el); return;
    }
    el.className = 'case reveal' + (c.computed ? ' computed' : '');
    const chips = (c.mark || []).map(s => `<span class="chip k">${esc(s)}</span>`).join('') +
      (c.focus || []).filter(s => !(c.mark || []).includes(s)).map(s => `<span class="chip">${esc(s)}</span>`).join('');
    el.innerHTML = `
      <div class="info">
        <div class="where">${flag} · ${esc(c.city || '')}</div>
        <h3>${esc(c.title)}</h3>
        <p>${esc(c.text)}</p>
        ${c.caveat ? `<div class="caveat">${esc(c.caveat)}</div>` : ''}
        ${chips ? `<div class="chips">${chips}</div>` : ''}
        <div class="legend"></div>
        <div class="links"></div>
        <div class="src">线路与车站：© OpenStreetMap contributors（ODbL）</div>
      </div>
      <div class="mapbox">
        <div class="maptabs"><button data-v="osm" class="on">线路图</button><button data-v="google">Google 地图</button></div>
        <div class="mapview"></div><div class="mapview gm" style="display:none"></div>
        <div class="maploading">地图加载中…</div>
        <div class="maphint">点击地图后可滚轮缩放</div>
      </div>`;
    list.appendChild(el);
    SUBWAY_MAP.lazy(el.querySelector('.mapbox'), c, info => {
      el.querySelector('.legend').innerHTML = info.lines.map(g => `<span><i style="background:${SUBWAY_MAP.visible(g.colour)}"></i>${esc(g.label)}</span>`).join('');
      const notes = info.lines.filter(g => g.stationsNote).map(g => `${g.label}：${g.stationsNote}`);
      if (notes.length) el.querySelector('.src').textContent += '；' + notes.join('；');
      el.querySelector('.links').innerHTML = `<a href="${info.google}" target="_blank" rel="noopener noreferrer">在 Google 地图打开 ↗</a><a href="${info.osm}" target="_blank" rel="noopener noreferrer">在 OpenStreetMap 打开 ↗</a>`;
    });
  });

  // 国家筛选；地址栏 #jp 可直接定位
  const seg = document.getElementById('seg');
  function pick(k) {
    if (!seg) return;
    seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
    list.querySelectorAll('.case').forEach(el => { el.style.display = !k || el.dataset.k === k ? '' : 'none'; });
    window.dispatchEvent(new Event('resize'));
  }
  seg && seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    pick(b.dataset.k); history.replaceState(null, '', b.dataset.k ? '#' + b.dataset.k : location.pathname + location.search);
  });
  const h = location.hash.slice(1);
  if (order.includes(h)) { pick(h); document.getElementById('cases').scrollIntoView(); }

  // 渲染后的元素补上进场动画
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.05 });
  root.querySelectorAll('.reveal').forEach(el => io.observe(el));
})();
