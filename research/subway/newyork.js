// ===== 地铁 · 纽约线网总览：数据来自 data/timetable/ny-index.json（tools/timetable/gtfs_nyc.py 生成） =====
(async function () {
  const { esc, colour } = ST;
  const grid = document.getElementById('nygrid');
  let D;
  try { D = await fetch('data/timetable/ny-index.json').then(r => r.json()); } catch (e) {
    grid.innerHTML = '<p class="sp-note">数据没加载出来，刷新一下再试。</p>';
    return;
  }
  const hm = m => `${Math.floor(Math.round(m) / 60) % 24}:${String(Math.round(m) % 60).padStart(2, '0')}`;
  const g = v => (v == null ? '<span class="mute">不开</span>' : `${+v.toFixed(1)} 分`);
  const sum = k => D.lines.reduce((s, l) => s + l.trips[k], 0);
  const v = D.source.valid.map(s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`);
  document.getElementById('nystats').innerHTML = [
    [D.lines.length, '条线路（含 3 条接驳线 S）'], [sum('weekday').toLocaleString(), '工作日班次'],
    [D.lines.filter(l => l.h24).length, '条线通宵运营'], ['100%', '官方时刻，不推算']
  ].map(([a, b]) => `<div class="stat"><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('');
  document.getElementById('srcp').innerHTML = `MTA New York City Transit 发布的静态 GTFS（<a class="inline" href="${esc(D.source.dev)}" target="_blank" rel="noopener noreferrer">MTA 开发者数据 ↗</a>），版本 ${esc(D.source.version)}，适用 ${v[0]} 至 ${v[1]}。`;
  const part = D.lines.filter(l => !l.trips.saturday && !l.trips.sunday).map(l => l.short);
  document.getElementById('partLines').textContent = part.length ? `按现行排班，周末不开的线：${part.join('、')}。` : '';

  // 一行一条线：25 条线放一张表，方便横着比
  grid.innerHTML = `<div class="sp-tablewrap"><table class="sp-table ny-table"><thead><tr><th>线路</th><th>走向</th><th>站数</th><th>运营</th><th>早高峰 / 平峰间隔</th><th>深夜（1–4 点）</th><th>工作日班次</th></tr></thead><tbody>
    ${D.lines.map(l => {
      const name = l.short === 'S' ? l.long : `${l.short} 线`;
      const span = l.h24 ? '24 小时' : `${hm(l.first)}–${hm(l.last)}`;
      const wk = l.trips.saturday || l.trips.sunday ? '每天' : '仅工作日';
      return `<tr><td><a href="schedule.html?id=${encodeURIComponent(l.key)}"><i class="ln-sw" style="background:${colour(l.colour)}"></i><b>${esc(name)}</b></a></td>
        <td class="ny-dir"><span>北 ${esc(l.heads['0'].join(' / '))}</span><span>南 ${esc(l.heads['1'].join(' / '))}</span></td>
        <td>${l.stations}</td><td>${esc(wk)} · ${esc(span)}</td><td>${g(l.gap.am_peak)} / ${g(l.gap.midday)}</td><td>${g(l.gap.night)}</td>
        <td>${l.trips.weekday}<a class="ny-go" href="schedule.html?id=${encodeURIComponent(l.key)}">时刻表 ›</a></td></tr>`;
    }).join('')}</tbody></table></div>`;
})();
