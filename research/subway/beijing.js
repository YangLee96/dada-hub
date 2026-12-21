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
  // 有推算时刻表的线放前面做成大卡片；其余的线只有官网首末车，折叠成一张表
  const card = l => {
    const [tn, fid] = topo(l);
    return `<a class="panel bj-card" href="${l.page === 'schedule' ? 'schedule' : 'line'}.html?id=${encodeURIComponent(l.key)}" style="--lc:${colour(l.colour)}">
      <div class="bj-card-h"><i></i><b>${esc(l.name)}</b><span class="bj-st ${l.status}">${ST_N[l.status]}</span></div>
      <div class="bj-ends">${l.loop ? '环线' : `${esc(l.ends[0])} ⇄ ${esc(l.ends[1])}`} · ${l.stations} 站</div>
      <dl>
        <div><dt>形态</dt><dd>${esc(tn)} <span class="mute">${fid}</span></dd></div>
        <div><dt>中途终到</dt><dd>${l.half.length ? esc(l.half.join('、')) : '<span class="mute">没有</span>'}</dd></div>
        <div><dt>首车 / 全程末车</dt><dd>${hm(l.first)} / ${hm(l.last)}</dd></div>
        <div><dt>高峰最短间隔</dt><dd>${l.peak_min ? `${l.peak_min} 分` : '<span class="mute">未公开</span>'}</dd></div>
      </dl>
      ${l.status === 'done' ? '<span class="bj-go">看运行图和时刻表 ›</span>' : ''}
    </a>`;
  };
  const ready = D.lines.filter(l => l.status === 'done'), rest = D.lines.filter(l => l.status !== 'done');
  grid.innerHTML = ready.map(card).join('');
  const restEl = document.getElementById('bjrest');
  restEl.innerHTML = `<details class="fold">
    <summary><b>其他 ${rest.length} 条线</b><span>还没有推算时刻表，只有官网首末车；点开看每条线的走向、首末车和中途终到</span></summary>
    <div class="sp-tablewrap bj-rest"><table class="sp-table"><thead><tr><th>线路</th><th>走向</th><th>形态</th><th>首车 / 全程末车</th><th>中途终到</th><th>状态</th></tr></thead><tbody>
    ${rest.map(l => `<tr><td><a href="line.html?id=${encodeURIComponent(l.key)}"><i class="ln-sw" style="background:${colour(l.colour)}"></i>${esc(l.name)}</a></td>
      <td>${l.loop ? '环线' : `${esc(l.ends[0])} ⇄ ${esc(l.ends[1])}`} · ${l.stations} 站</td><td>${esc(topo(l)[0])}</td>
      <td>${hm(l.first)} / ${hm(l.last)}</td><td>${l.half.length ? esc(l.half.join('、')) : '<span class="mute">—</span>'}</td>
      <td><span class="bj-st ${l.status}" title="${esc(l.status_note || '')}">${ST_N[l.status]}</span></td></tr>`).join('')}
    </tbody></table></div>
    ${rest.filter(l => l.status_note).map(l => `<p class="bj-note">${esc(l.name)}：${esc(l.status_note)}</p>`).join('')}
  </details>`;
})();
