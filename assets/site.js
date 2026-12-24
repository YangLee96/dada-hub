// ===== DADA.YOU 创意台 · 公共脚本 =====
// 每个页面在 <body> 上写 data-root（到站点根的相对路径）和 data-page（home / game / research / finance / study / 专题 id）。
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
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- 顶栏 + 页脚 ----------
  const top = document.createElement('header');
  top.className = 'top';
  top.innerHTML = `<div class="wrap">
    <a class="logo" href="${ROOT}"><i></i>DADA.YOU <small>创意台</small></a>
    <nav class="nav">
      <a href="${ROOT}" class="${PAGE === 'home' ? 'on' : ''}">首页</a>
      ${Object.entries(D.CATS).filter(([k]) => k === curCat || D.ITEMS.some(i => i.cat === k)).map(([k, c]) => `<a href="${url(c.href)}" class="${curCat === k ? 'on' : ''}">${c.name}</a>`).join('')}
    </nav></div>`;
  body.prepend(top);
  const foot = document.createElement('footer');
  foot.className = 'foot-bar';
  foot.innerHTML = `<div class="wrap"><span>© ${new Date().getFullYear()} dada.you</span>
    <a href="https://game.dada.you/">游戏厅 game.dada.you</a></div>`;
  body.append(foot);

  // ---------- 条目卡 ----------
  function card(it) {
    const c = D.CATS[it.cat];
    const ext = isExt(it.href);
    return `<a class="item c-${c.color} ${it.status === 'planned' ? 'is-planned' : ''} reveal" href="${esc(url(it.href))}" ${ext ? 'target="_blank" rel="noopener noreferrer"' : ''}
        data-search="${esc((it.title + ' ' + (it.sub || '') + ' ' + it.desc + ' ' + it.tags.join(' ')).toLowerCase())}" data-tags="${esc(it.tags.join('|'))}">
      ${it.cover ? `<div class="item-cover"><img src="${ROOT}${it.cover}" alt="" loading="lazy"></div>` : ''}
      <div class="row"><span class="pill">${c.name}</span><span class="status ${it.status}">${STATUS[it.status]}</span></div>
      <h3>${esc(it.title)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</h3>
      <p>${esc(it.desc)}</p>
      <div class="tags">${it.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}${ext ? '<span class="ext">访问 ↗</span>' : ''}</div>
    </a>`;
  }
  const byDate = (a, b) => b.date.localeCompare(a.date);
  // 按日期倒序，但同一组（group 相同，如地铁和公交）的条目挨在一起：
  // 组按组里最新的日期排，组内按 ITEMS 里登记的顺序
  D.sortItems = list => {
    const key = i => i.group || i.id;
    const newest = {};
    list.forEach(i => { const k = key(i); if (!newest[k] || i.date > newest[k]) newest[k] = i.date; });
    return list.slice().sort((a, b) => newest[key(b)].localeCompare(newest[key(a)]) || key(a).localeCompare(key(b)) || D.ITEMS.indexOf(a) - D.ITEMS.indexOf(b));
  };

  // ---------- 首页 ----------
  const catsEl = document.getElementById('cats');
  if (catsEl) {
    // 研究放最前，做成 bento 的大格
    const order = ['research', 'finance', 'game', 'study'].filter(k => D.CATS[k]);
    catsEl.innerHTML = order.map(k => {
      const c = D.CATS[k];
      const n = D.ITEMS.filter(i => i.cat === k).length;
      return `<a class="cat c-${c.color} reveal" href="${url(c.href)}">
        <span class="kicker">${c.en}</span><h3>${c.name}</h3><p>${c.desc}</p>
        ${c.cover ? `<div class="cover"><img src="${ROOT}${c.cover}" alt="" loading="lazy"></div>` : ''}
        <div class="foot"><b>${n}</b> 项<span class="go">进入 ›</span></div></a>`;
    }).join('');
  }
  const statsEl = document.getElementById('stats');
  if (statsEl) {
    const live = D.ITEMS.filter(i => i.status === 'live').length;
    statsEl.innerHTML = [
      [D.ITEMS.length, '个项目'], [live, '个已上线'], [Object.keys(D.CATS).length, '个分类']
    ].map(([n, s]) => `<div class="stat"><b>${n}</b><span>${s}</span></div>`).join('');
  }
  const recentEl = document.getElementById('recent');
  if (recentEl) recentEl.innerHTML = D.sortItems(D.ITEMS).slice(0, 6).map(card).join('');

  // ---------- 分类页：搜索 + 标签筛选 ----------
  const listEl = document.getElementById('list');
  if (listEl && D.CATS[PAGE]) {
    const items = D.sortItems(D.ITEMS.filter(i => i.cat === PAGE));
    if (!items.length) {
      listEl.outerHTML = `<div class="empty reveal"><b>这里还空着</b>第一篇内容正在路上。</div>`;
      const t = document.getElementById('tools'); if (t) t.remove();
    } else {
      listEl.innerHTML = items.map(card).join('');
      // 条目很少时，搜索框和标签筛选只会添乱
      if (items.length < 4) { const t = document.getElementById('tools'); if (t) t.remove(); }
      const tagsEl = document.getElementById('tagbar');
      if (tagsEl) {
        const search = document.getElementById('q');
        const tags = [...new Set(items.flatMap(i => i.tags))];
        let active = null;
        tagsEl.innerHTML = `<button class="chip-btn on" data-t="">全部</button>` +
          tags.map(t => `<button class="chip-btn" data-t="${esc(t)}">${esc(t)}</button>`).join('');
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
    }
  }

  // ---------- 专题子导航（手机上横向滑动）：当前项滚进视野，滑到头时去掉渐隐 ----------
  const sl = document.querySelector('.snav-l');
  if (sl) {
    const on = sl.querySelector('a.on');
    if (on) sl.scrollLeft = on.offsetLeft - sl.clientWidth / 2 + on.offsetWidth / 2;
    const edge = () => sl.classList.toggle('end', sl.scrollLeft + sl.clientWidth >= sl.scrollWidth - 4);
    sl.addEventListener('scroll', edge, { passive: true }); edge();
  }

  // ---------- 进场动画 ----------
  const rv = document.querySelectorAll('.reveal');
  if (reduced || !('IntersectionObserver' in window)) rv.forEach(el => el.classList.add('in'));
  else {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    rv.forEach((el, i) => { el.style.transitionDelay = `${Math.min(i % 6, 5) * 60}ms`; io.observe(el); });
  }

  // ---------- 卡片聚光：光斑跟随鼠标 ----------
  document.addEventListener('pointermove', e => {
    const el = e.target.closest && e.target.closest('.cat, .item, .layer');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });

  // ---------- 磁力按钮：靠近时被吸过去 ----------
  if (!reduced && matchMedia('(pointer: fine)').matches) {
    document.querySelectorAll('.magnetic').forEach(el => {
      const R = 90, MAX = 10;
      document.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const dx = e.clientX - cx, dy = e.clientY - cy, d = Math.hypot(dx, dy);
        const reach = R + Math.max(r.width, r.height) / 2;
        if (d < reach) {
          const k = (1 - d / reach) * MAX / Math.max(d, 1);
          el.style.transform = `translate(${dx * k * 2.2}px, ${dy * k * 2.2}px)`;
        } else el.style.transform = '';
      }, { passive: true });
    });
  }

  // ---------- 访问统计：仅线上静默上报至 api.dada.you ----------
  if (location.hostname === 'lab.dada.you') {
    const sendHit = () => {
      try {
        const body = JSON.stringify({ site: 'lab', path: location.pathname || '/', ref: document.referrer || '' });
        if (navigator.sendBeacon) {
          navigator.sendBeacon('https://api.dada.you/hit', new Blob([body], { type: 'text/plain' }));
        } else {
          fetch('https://api.dada.you/hit', { method: 'POST', body, keepalive: true }).catch(() => {});
        }
      } catch (_e) {}
    };
    if (document.prerendering) document.addEventListener('prerenderingchange', sendHit, { once: true });
    else sendHit();
  }
})();
