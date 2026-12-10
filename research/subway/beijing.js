// ===== 地铁 · 北京线网总览：数据来自 data/timetable/bj-index.json（tools/timetable/build.py 生成） =====
(async function () {
  const { esc, colour } = ST;
  const grid = document.getElementById('bjgrid');
  let D;
  try { D = await fetch('data/timetable/bj-index.json').then(r => r.json()); } catch (e) {
    grid.innerHTML = '<p class="sp-note">数据没加载出来，刷新一下再试。</p>';
    return;
  }
  const hm = m => (m == null ? '未公开' : `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`);
  const ST_N = { done: '完成', partial: '数据不全', blocked: '缺官方时刻表', todo: '未开始' };
  const done = D.lines.filter(l => l.status === 'done').length;
  document.getElementById('bjstats').innerHTML = [
    [D.lines.length, '条线路'], [D.lines.reduce((s, l) => s + l.stations, 0), '个车站（按线路计，换乘站重复计）'], [`${done} / ${D.lines.length}`, '推算时刻表完成']
  ].map(([v, t]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(t)}</span></div>`).join('');
  document.getElementById('acc').textContent = ` 访问日期 ${D.accessed}。`;
  document.getElementById('halfLines').textContent = D.lines.filter(l => l.half.length).map(l => `${l.name}（${l.half.join('、')}）`).join('，');

  const topo = l => {
    if (l.key === 'cn-bj-air') return ['单向环（机场端）', 'T3'];
    if (l.loop) return ['双向环线', 'T2'];
    if (l.half.length) return ['线形 · 有中途终到', 'T6'];
    return ['线形', 'T1'];
  };
  grid.innerHTML = D.lines.map(l => {
    const [tn, fid] = topo(l);
    return `<a class="panel bj-card" href="${l.page === 'schedule' ? 'schedule' : 'line'}.html?id=${encodeURIComponent(l.key)}" style="--lc:${colour(l.colour)}">
      <div class="bj-card-h"><i></i><b>${esc(l.name)}</b><span class="bj-st ${l.status}">${ST_N[l.status]}</span></div>
      <div class="bj-ends">${l.loop ? '环线' : `${esc(l.ends[0])} ⇄ ${esc(l.ends[1])}`} · ${l.stations} 站</div>
      <dl>
        <div><dt>形态</dt><dd>${esc(tn)} <span class="mute">${fid}</span></dd></div>
        <div><dt>中途终到</dt><dd>${l.half.length ? esc(l.half.join('、')) : '<span class="mute">官网表里没有</span>'}</dd></div>
        <div><dt>首车 / 全程末车</dt><dd>${hm(l.first)} / ${hm(l.last)}</dd></div>
        <div><dt>高峰最短间隔</dt><dd>${l.peak_min ? `${l.peak_min} 分` : `<span class="mute">${l.status === 'todo' || l.status === 'blocked' ? '还没查' : '未公开'}</span>`}</dd></div>
      </dl>
      ${l.status_note ? `<p class="bj-note">${esc(l.status_note)}</p>` : ''}
    </a>`;
  }).join('');
})();
