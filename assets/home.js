// ===== 首页：「最近更新」发车牌 + 「此刻」小组件 =====
(function () {
  const D = window.DADA;
  if (!D) return;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad = n => String(n).padStart(2, '0');

  // 某个时区的当地日期、星期、分钟数
  function local(tz, date) {
    const p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' })
      .formatToParts(date || new Date()).forEach(x => { p[x.type] = x.value; });
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
    return { y: +p.year, mo: +p.month, d: +p.day, wd, m: (+p.hour) * 60 + (+p.minute), hm: `${pad(p.hour)}:${pad(p.minute)}` };
  }

  // ---------- 首屏：车站搜索 + 入口卡上的数字（取自地铁专题的 meta.json，避免写死过期） ----------
  const hq = document.getElementById('homeq');
  if (hq) {
    const go = () => { location.href = 'research/subway/stations.html' + (hq.value.trim() ? '?q=' + encodeURIComponent(hq.value.trim()) : ''); };
    hq.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    document.getElementById('homego').addEventListener('click', go);
  }
  document.querySelectorAll('[data-date]').forEach(el => {
    const it = D.ITEMS.find(i => i.id === el.dataset.date);
    if (it) el.textContent = '更新于 ' + it.date;
  });
  Promise.all([
    fetch('research/subway/data/meta.json').then(r => (r.ok ? r.json() : {})),
    fetch('research/subway/data/forms.json').then(r => (r.ok ? r.json() : null)),
    fetch('research/ai/data/landscape.json').then(r => (r.ok ? r.json() : null))
  ]).then(([m, f, ai]) => {
    const aiItems = ai && ai.layers ? ai.layers.reduce((s, l) => s + l.categories.reduce((c, g) => c + g.items.length, 0), 0) : null;
    const v = {
      kb_cities: m.kb_cities,
      kb_stations: m.kb_stations && m.kb_stations.toLocaleString('en-US'),
      forms: f && f.forms.length,
      ai_layers: ai && ai.layers && ai.layers.length,
      ai_outputs: ai && ai.outputs && ai.outputs.length,
      ai_items: aiItems
    };
    document.querySelectorAll('[data-k]').forEach(el => { if (v[el.dataset.k] != null) el.textContent = v[el.dataset.k]; });
  }).catch(() => {});

  // ---------- 发车牌 ----------
  const board = document.getElementById('board');
  const STATUS = { live: '已到站', wip: '正在发车', planned: '筹备中' };
  const CJK = '地铁站线环岔快慢车研究游戏学习北京纽约东京伦敦上下行发到停开往终点换乘方向行业全景链路产物模型芯片词元大全切分';
  const LAT = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  // 每个字一块牌；按词分组，换行只发生在词与词之间
  const flaps = s => `<span class="flaps" aria-hidden="true">${s.split(' ').map(w => `<span class="w">${[...w].map(ch => `<i class="fl" data-c="${esc(ch)}">${esc(ch)}</i>`).join('')}</span>`).join('')}</span>`;
  if (board) {
    const items = D.sortItems(D.ITEMS).slice(0, 6);  // 地铁和公交挨着（见 site.js）
    const isExt = h => /^https?:\/\//.test(h) && !/^https:\/\/([\w-]+\.)?dada\.you\//.test(h);  // 自己的站在当前标签页打开
    board.innerHTML = `
      <div class="board-top"><span class="board-title"><b>DADA.YOU</b>发车信息</span><span class="board-clock" id="board-clock"><small>北京时间</small>--:--</span></div>
      <div class="board-head" aria-hidden="true"><span>方向</span><span>名称</span><span>状态</span><span>日期</span></div>
      ${items.map(it => {
        const c = D.CATS[it.cat];
        const ext = isExt(it.href);
        const label = `${c.name}：${it.title}${it.sub ? '，' + it.sub : ''}，${STATUS[it.status]}，${it.date}`;
        return `<a class="board-row c-${c.color}" href="${esc(it.href)}" aria-label="${esc(label)}" ${ext ? 'target="_blank" rel="noopener noreferrer"' : ''}>
          <span class="b-cat">${esc(c.name)}</span>
          <span class="b-name">${flaps(it.title)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>
          <span class="b-status ${it.status}">${flaps(STATUS[it.status])}</span>
          <span class="b-date">${flaps(it.date.slice(5))}</span>
        </a>`;
      }).join('')}`;

    // 进入视野时，每块牌先乱翻几下再停在正确的字上
    const tiles = [...board.querySelectorAll('.fl:not(.sp)')];
    if (!reduced) {
      tiles.forEach(t => { const ch = t.dataset.c; const pool = /[㐀-鿿]/.test(ch) ? CJK : LAT; t.textContent = pool[Math.floor(Math.random() * pool.length)]; });
      const run = () => {
        board.querySelectorAll('.board-row').forEach((row, r) => {
          row.querySelectorAll('.fl:not(.sp)').forEach((t, i) => {
            const ch = t.dataset.c, pool = /[㐀-鿿]/.test(ch) ? CJK : LAT;
            let n = 3 + Math.floor(Math.random() * 6);
            const tick = () => {
              t.classList.remove('flip'); void t.offsetWidth; t.classList.add('flip');
              t.textContent = n-- > 0 ? pool[Math.floor(Math.random() * pool.length)] : ch;
              if (n >= 0) setTimeout(tick, 70);
            };
            setTimeout(tick, r * 140 + i * 35);
          });
        });
      };
      const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); run(); } }, { threshold: 0.25 });
      io.observe(board);
    }
  }

  // ---------- 此刻 ----------
  const nowEl = document.getElementById('now');
  if (!nowEl) return;
  const hmOf = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${Math.floor(m / 60)}:${pad(m % 60)}`; };
  const dur = m => (m >= 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${m} 分钟`);
  const lineName = n => n.replace(/^(\d+)号线/, '$1 号线');

  fetch('research/subway/data/home-live.json').then(r => (r.ok ? r.json() : Promise.reject(r.status))).then(L => {
    const NB = L.bj_trains[0] ? L.bj_trains[0].days.weekday.length : 360;
    // 服务日：凌晨的车属于前一天的班次，所以「此刻」= 今天表的 m + 昨天表的 m+24h
    const at = (days, type, typeY, m) => {
      const a = days[type], b = days[typeY];
      const k1 = Math.floor(m / L.step), k2 = Math.floor((m + 1440) / L.step);
      return (a && k1 < NB ? a[k1] : 0) + (b && k2 < NB ? b[k2] : 0);
    };
    const bjType = wd => (wd === 0 || wd === 6 ? 'weekend' : 'weekday');
    const nyType = wd => (wd === 0 ? 'sunday' : wd === 6 ? 'saturday' : 'weekday');

    // 今日车站：按北京日期固定选一个
    const today = local('Asia/Shanghai');
    let seed = today.y * 372 + today.mo * 31 + today.d;
    seed = (seed * 2654435761) % 4294967296;
    const st = L.station[seed % L.station.length];

    function render() {
      const bj = local('Asia/Shanghai'), ny = local('America/New_York');
      const clock = document.getElementById('board-clock');
      if (clock) clock.innerHTML = `<small>北京时间</small>${bj.hm}`;

      // 北京全线网
      const t = bj.m < 240 ? bj.m + 1440 : bj.m;
      const on = L.bj_lines.filter(l => l[2] <= t && t < l[3]);
      let line2;
      if (on.length) {
        const nx = on.slice().sort((a, b) => a[3] - b[3])[0];
        line2 = `下一条收车的是 <b>${esc(lineName(nx[0]))}</b>，末班 ${hmOf(nx[3])}，还有 ${dur(nx[3] - t)}。`;
      } else {
        const first = L.bj_lines.slice().sort((a, b) => a[2] - b[2])[0];
        line2 = `全线网都收车了。最早的是 <b>${esc(lineName(first[0]))}</b>，${hmOf(first[2])} 发车，还有 ${dur((first[2] - bj.m + 1440) % 1440)}。`;
      }

      // 有推算时刻表的北京线路
      const tY = bjType((bj.wd + 6) % 7), tT = bjType(bj.wd);
      const rows = L.bj_trains.map(x => {
        const n = at(x.days, tT, tY, bj.m);
        return `<a href="research/subway/${x.page}.html?id=${x.key}" style="--lc:${esc(x.colour)}"><i></i><span>${esc(lineName(x.name))}</span><b>${n ? `约 ${n}<small>班</small>` : '<small>已收车</small>'}</b></a>`;
      }).join('');

      // 纽约
      const nyN = at(L.ny_trains, nyType(ny.wd), nyType((ny.wd + 6) % 7), ny.m);

      nowEl.innerHTML = `
        <div class="now wide c-cyan">
          <span class="kicker">北京地铁 · 全线网</span><span class="clock">北京 ${bj.hm}</span>
          <div class="big">${on.length}<small>/ ${L.bj_lines.length} 条线正在运营</small></div>
          <div class="lines-strip" aria-hidden="true">${L.bj_lines.map(l => `<i class="${l[2] <= t && t < l[3] ? '' : 'off'}" style="--lc:${esc(l[1])}" title="${esc(lineName(l[0]))}"></i>`).join('')}</div>
          <p>${line2}</p>
          <span class="note">首末车时间来自北京地铁官网；不含节假日特殊安排</span>
        </div>
        <div class="now c-orange">
          <span class="kicker">此刻线上</span>
          <div class="onl">${rows}</div>
          <span class="note">按官方时刻表和站间距推算的车次</span>
        </div>
        <a class="now c-blue" href="research/subway/newyork.html">
          <span class="kicker">纽约地铁</span><span class="clock">纽约 ${ny.hm}</span>
          <div class="big">${nyN}<small>班车在跑</small></div>
          <p>25 条线，24 小时不停运。数字来自 MTA 官方时刻表。</p>
          <span class="go">看纽约线网 ›</span>
        </a>
        <a class="now wide c-pink" href="research/subway/station.html?id=${encodeURIComponent(st[0])}">
          <span class="kicker">今日车站 · ${bj.mo} 月 ${bj.d} 日</span>
          <div class="stname">${esc(st[1])}<small>${esc(st[2])} · ${esc(st[3])}</small></div>
          <span class="go">看这个站的资料 ›</span>
        </a>`;
    }
    render();
    setInterval(render, 30000);
  }).catch(() => { nowEl.closest('section').remove(); });
})();
