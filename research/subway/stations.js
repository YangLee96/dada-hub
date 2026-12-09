// ===== 车站知识库 · 搜索页：stations.html?q=新宿&c=tk =====
(async function () {
  const { esc, norm, badge, aliases, CITY_ORDER } = ST;
  const idx = await fetch('data/stations/index.json').then(r => r.json()).catch(() => null);
  if (!idx) { document.getElementById('count').textContent = '车站数据没加载出来，可能是网络问题，刷新一下再试。'; return; }
  const LINES = idx.lines, CITIES = idx.cities;
  const all = idx.st.map(([id, n, a, c, l]) => ({ id, n, a, c, l, nn: norm(n), na: a.map(norm), show: aliases(n, a) }));
  // 同城同名的站（纽约几个 23rd Street）：结果里标出来，靠线路区分
  const dup = {};
  all.forEach(s => { const k = s.c + '|' + s.nn; dup[k] = (dup[k] || 0) + 1; });

  const q = document.getElementById('q'), results = document.getElementById('results'), count = document.getElementById('count');
  const tabs = document.getElementById('cityTabs');
  const params = new URLSearchParams(location.search);
  let city = CITY_ORDER.includes(params.get('c')) ? params.get('c') : '';
  q.value = params.get('q') || '';
  tabs.innerHTML = [['', '全部'], ...CITY_ORDER.map(c => [c, CITIES[c]])]
    .map(([c, n]) => `<button class="tab" type="button" data-c="${c}">${esc(n)}<span class="n">${all.filter(s => !c || s.c === c).length}</span></button>`).join('');

  function score(s, k) {
    if (s.nn === k) return 100;
    if (s.na.includes(k)) return 90;
    if (s.nn.startsWith(k)) return 70;
    if (s.na.some(a => a.startsWith(k))) return 60;
    if (s.nn.includes(k)) return 40;
    if (s.na.some(a => a.includes(k))) return 30;
    return 0;
  }
  // 命中的是别名时，把那个别名也显示出来
  const hitAlias = (s, k) => (s.nn.includes(k) ? '' : s.a.find(a => norm(a).includes(k)) || '');

  function item(s, k) {
    const lines = s.l.slice(0, 6).map(x => badge(LINES[x][0], LINES[x][1])).join('') + (s.l.length > 6 ? `<span class="lb more">+${s.l.length - 6}</span>` : '');
    const alias = k ? hitAlias(s, k) : '';
    const sub = alias ? `匹配「${esc(alias)}」` : esc(s.show.slice(0, 3).join(' · '));
    const same = dup[s.c + '|' + s.nn] > 1 ? `<span class="sk-same">同名 ${dup[s.c + '|' + s.nn]} 站 · 看线路区分</span>` : '';
    return `<a class="sk-item" href="station.html?id=${encodeURIComponent(s.id)}">
      <div class="sk-name"><b>${esc(s.n)}</b><span class="sk-city">${esc(CITIES[s.c])}</span></div>${same}
      <div class="sk-sub">${sub}</div>
      <div class="sk-lines">${lines}</div>
    </a>`;
  }

  function render() {
    tabs.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.c === city));
    const k = norm(q.value);
    const pool = all.filter(s => !city || s.c === city);
    const p = new URLSearchParams();
    if (q.value.trim()) p.set('q', q.value.trim());
    if (city) p.set('c', city);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
    if (!k) {
      // 没输入时：每座城市换乘线路最多的站
      const cs = city ? [city] : CITY_ORDER;
      count.textContent = '换乘线路最多的车站';
      results.innerHTML = cs.map(c => {
        const top = pool.filter(s => s.c === c).sort((a, b) => b.l.length - a.l.length || a.n.localeCompare(b.n)).slice(0, city ? 24 : 6);
        return `<div class="sk-group"><h3>${esc(CITIES[c])}</h3><div class="sk-grid">${top.map(s => item(s, '')).join('')}</div></div>`;
      }).join('');
      return;
    }
    const hits = pool.map(s => [score(s, k), s]).filter(x => x[0] > 0)
      .sort((a, b) => b[0] - a[0] || b[1].l.length - a[1].l.length || a[1].n.localeCompare(b[1].n));
    count.textContent = hits.length ? `找到 ${hits.length} 个车站${hits.length > 60 ? '，显示前 60 个' : ''}` : '没有找到。试试别的写法：中文、日文假名或英文。';
    results.innerHTML = `<div class="sk-grid">${hits.slice(0, 60).map(x => item(x[1], k)).join('')}</div>`;
  }

  let t;
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 80); });
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter') { const a = results.querySelector('.sk-item'); if (a) location.href = a.href; }
  });
  tabs.addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) { city = b.dataset.c; render(); } });
  render();
  if (!matchMedia('(pointer: coarse)').matches) q.focus();
})();
