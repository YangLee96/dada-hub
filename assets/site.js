// ===== DADA.YOU 创意台 · 公共脚本 =====
// 每个页面在 <body> 上写 data-root（到站点根的相对路径）和 data-page（home / game / research / study / 专题 id）。
(function () {
  const D = window.DADA;
  const body = document.body;
  const ROOT = body.dataset.root || './';
  const PAGE = body.dataset.page || 'home';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isExt = h => /^https?:\/\//.test(h);
  const url = h => isExt(h) ? h : ROOT + h;
  const STATUS = { live: '已上线', wip: '进行中', planned: '规划中' };
  const curCat = D.CATS[PAGE] ? PAGE : (D.ITEMS.find(i => i.id === PAGE) || {}).cat;

  // ---------- 顶栏 + 页脚 ----------
  const top = document.createElement('header');
  top.className = 'top';
  top.innerHTML = `<div class="wrap">
    <a class="logo" href="${ROOT}"><i></i>DADA.YOU <small>创意台</small></a>
    <nav class="nav">
      <a href="${ROOT}" class="${PAGE === 'home' ? 'on' : ''}">首页</a>
      ${Object.entries(D.CATS).map(([k, c]) => `<a href="${ROOT}${c.href}" class="c-${c.color} ${curCat === k ? 'on' : ''}">${c.name}</a>`).join('')}
    </nav></div>`;
  body.prepend(top);
  const foot = document.createElement('footer');
  foot.className = 'foot-bar';
  foot.innerHTML = `<div class="wrap"><span>© ${new Date().getFullYear()} dada.you</span>
    <a href="https://game.dada.you/">游戏厅 game.dada.you</a><span class="r">MAKE · RESEARCH · LEARN</span></div>`;
  body.append(foot);

  // ---------- 条目卡 ----------
  function card(it) {
    const c = D.CATS[it.cat];
    const ext = isExt(it.href);
    return `<a class="item c-${c.color} ${it.status === 'planned' ? 'is-planned' : ''}" href="${esc(url(it.href))}" ${ext ? 'target="_blank" rel="noopener"' : ''}
        data-search="${esc((it.title + ' ' + (it.sub || '') + ' ' + it.desc + ' ' + it.tags.join(' ')).toLowerCase())}" data-tags="${esc(it.tags.join('|'))}">
      <div class="row"><span class="pill">${c.name}</span><span class="status ${it.status}">${STATUS[it.status]}</span><span class="date">${esc(it.date)}</span></div>
      <h3>${esc(it.title)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</h3>
      <p>${esc(it.desc)}</p>
      <div class="tags">${it.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}${ext ? '<span class="ext">↗ 外部链接</span>' : ''}</div>
    </a>`;
  }
  const byDate = (a, b) => b.date.localeCompare(a.date);

  // ---------- 首页 ----------
  const catsEl = document.getElementById('cats');
  if (catsEl) {
    catsEl.innerHTML = Object.entries(D.CATS).map(([k, c]) => {
      const n = D.ITEMS.filter(i => i.cat === k).length;
      return `<a class="cat c-${c.color}" href="${ROOT}${c.href}" data-en="${c.en}">
        <span class="kicker">${c.en}</span><h3>${c.name}</h3><p>${c.desc}</p>
        <div class="foot"><b>${n}</b> 项<span class="go">进入 →</span></div></a>`;
    }).join('');
  }
  const statsEl = document.getElementById('stats');
  if (statsEl) {
    const live = D.ITEMS.filter(i => i.status === 'live').length;
    statsEl.innerHTML = [
      [D.ITEMS.length, '个项目', 'cyan'], [live, '个已上线', 'green'], [Object.keys(D.CATS).length, '个分类', 'pink']
    ].map(([n, s, c]) => `<div class="stat c-${c}"><b>${n}</b><span>${s}</span></div>`).join('');
  }
  const recentEl = document.getElementById('recent');
  if (recentEl) recentEl.innerHTML = D.ITEMS.slice().sort(byDate).slice(0, 6).map(card).join('');

  // ---------- 分类页：搜索 + 标签筛选 ----------
  const listEl = document.getElementById('list');
  if (listEl && D.CATS[PAGE]) {
    const items = D.ITEMS.filter(i => i.cat === PAGE).sort(byDate);
    const c = D.CATS[PAGE];
    if (!items.length) {
      listEl.outerHTML = `<div class="empty"><b>这里还空着</b>在 data/content.js 里加一条 cat: '${PAGE}' 的内容，就会出现在这里。</div>`;
      const t = document.getElementById('tools'); if (t) t.remove();
      return;
    }
    listEl.innerHTML = items.map(card).join('');
    const tagsEl = document.getElementById('tagbar');
    const search = document.getElementById('q');
    const tags = [...new Set(items.flatMap(i => i.tags))];
    let active = null;
    tagsEl.innerHTML = `<button class="chip-btn c-${c.color} on" data-t="">全部</button>` +
      tags.map(t => `<button class="chip-btn c-${c.color}" data-t="${esc(t)}">${esc(t)}</button>`).join('');
    const apply = () => {
      const q = search.value.trim().toLowerCase();
      let shown = 0;
      listEl.querySelectorAll('.item').forEach(el => {
        const ok = (!q || el.dataset.search.includes(q)) && (!active || el.dataset.tags.split('|').includes(active));
        el.style.display = ok ? '' : 'none'; shown += ok;
      });
      document.getElementById('none').style.display = shown ? 'none' : '';
    };
    tagsEl.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      active = b.dataset.t || null;
      tagsEl.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      apply();
    });
    search.addEventListener('input', apply);
  }
})();
