// ===== 大模型基础课 · 统一 3 步闭环引擎（① 直觉演示 → ② 实验台 → ③ 自测打卡） =====
// 纯前端运行于访客浏览器本地，零服务端算力消耗；学习进度仅保存在访客浏览器 localStorage。
(function () {
  const STORE_KEY = 'dada_llm_lab_progress_v1';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function readStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_e) {
      return {};
    }
  }

  function writeStore(obj) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(obj)); } catch (_e) {}
  }

  function getLessonState(id) {
    const all = readStore();
    return Object.assign({ demo: false, lab: false, quiz: false, done: false }, all[id] || {});
  }

  function patchLessonState(id, patch) {
    const all = readStore();
    const cur = Object.assign({ demo: false, lab: false, quiz: false, done: false }, all[id] || {}, patch);
    all[id] = cur;
    writeStore(all);
    return cur;
  }

  const BS_SUMMARY_KEY = 'dada_llm_blindspots_summary_v1';

  const ICON = {
    flow: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="3" cy="8" r="1.8"/><circle cx="13" cy="8" r="1.8"/><rect x="6.2" y="5.5" width="3.6" height="5" rx="1"/><path d="M4.8 8h1.4M9.8 8h1.4"/></svg>',
    layer0: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2 13.8 5.4 8 8.6 2.2 5.4 8 2.2Z"/><path d="M2.2 8.4 8 11.6l5.8-3.2M2.2 11.2 8 14.4l5.8-3.2"/></svg>',
    syllabus: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="2.5" width="4.6" height="4.6" rx="1"/><rect x="9.2" y="2.5" width="4.6" height="4.6" rx="1"/><rect x="2.2" y="9" width="4.6" height="4.6" rx="1"/><rect x="9.2" y="9" width="4.6" height="4.6" rx="1"/></svg>',
    blindspots: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.8"/><path d="M6.4 6.3a1.7 1.7 0 1 1 2.4 1.5c-.6.3-.8.6-.8 1.2"/><circle cx="8" cy="11.5" r=".5" fill="currentColor" stroke="none"/></svg>',
    done: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 5"/></svg>',
    lock: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="7.2" width="9" height="6.3" rx="1.5"/><path d="M5.5 7.2V5.3a2.5 2.5 0 0 1 5 0v1.9"/></svg>',
    close: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
    ext: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11 11 5M6.5 5H11v4.5"/></svg>'
  };

  const LESSON_SCRIPTS = {
    '01-bpe.html': ['bpe-lab.js?v=9'],
    '02-attention.html': ['layer-flow.js?v=2', 'attn-lab.js?v=9'],
    '03-pretrain.html': ['pretrain-lab.js?v=1'],
    '08-sft.html': ['sft-lab.js?v=2'],
    '09-dpo.html': ['dpo-lab.js?v=1'],
    '10-grpo.html': ['grpo-lab.js?v=2'],
    './': ['qwen-trace.js?v=2', 'layer-flow.js?v=2', 'hub.js?v=16']
  };
  const prefetched = new Set();

  function addPrefetch(url, asType) {
    if (!url || prefetched.has(url)) return;
    prefetched.add(url);
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = url;
    if (asType) link.as = asType;
    document.head.appendChild(link);
  }

  function prefetchLesson(href) {
    if (!href) return;
    const clean = href.split('#')[0].split('?')[0];
    if (!clean || clean.startsWith('..') || /^https?:\/\//.test(clean)) return;
    addPrefetch(clean, 'document');
    (LESSON_SCRIPTS[clean] || []).forEach(s => addPrefetch(s, 'script'));
  }

  let prefetchHoverBound = false;
  function bindLinkPrefetch() {
    if (prefetchHoverBound) return;
    prefetchHoverBound = true;
    const trigger = e => {
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      const href = a.getAttribute('href');
      if (href && (href.endsWith('.html') || href.includes('.html#') || href === './' || href.startsWith('./#'))) {
        prefetchLesson(href);
      }
    };
    document.addEventListener('pointerenter', trigger, true);
    document.addEventListener('pointerdown', trigger, { passive: true, capture: true });
  }

  function scheduleIdlePrefetch(urls) {
    const run = () => urls.forEach(u => prefetchLesson(u));
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 600);
  }

  function readBlindSummary() {
    try {
      const raw = localStorage.getItem(BS_SUMMARY_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_e) {
      return null;
    }
  }

  /**
   * 统一挂载左侧知识目录栏（桌面端 >=1024px 常驻吸顶；移动端 <1024px 自动切换为原生顶层可滑动抽屉）
   */
  function mountSidebar(opts) {
    const cfg = opts || {};
    const drawer = document.getElementById('courseDrawer');
    if (!drawer) return null;

    const parts = (window.LLM_LAB && Array.isArray(window.LLM_LAB.PARTS)) ? window.LLM_LAB.PARTS : [];
    const allLessons = parts.flatMap(p => p.lessons || []);
    const isHub = cfg.page === 'hub';
    let currentActive = cfg.activeId || (isHub ? 'flow' : '');

    const overviewItems = [
      { id: 'flow', label: '整体流程', href: './#flow', icon: ICON.flow },
      { id: 'layer0', label: '单层解剖', href: './#layer0', icon: ICON.layer0 },
      { id: 'syllabus', label: '课程路线图', href: './#syllabus', icon: ICON.syllabus },
      { id: 'blindspots', label: '盲区自测', href: './#blindspots', icon: ICON.blindspots, isBlind: true }
    ];

    function buildMarkup() {
      const progress = readStore();
      const liveLessons = allLessons.filter(l => l.status === 'live');
      const doneLessons = liveLessons.filter(l => progress[l.id] && progress[l.id].done);
      const total = Math.max(1, allLessons.length);
      const livePct = Math.round((liveLessons.length / total) * 100);
      const donePct = Math.round((doneLessons.length / total) * 100);
      const bsSum = readBlindSummary();
      const bsText = (bsSum && typeof bsSum.mastered === 'number' && bsSum.total)
        ? `${bsSum.mastered}/${bsSum.total}`
        : '6 题';
      const bsAllDone = Boolean(bsSum && bsSum.total && bsSum.mastered === bsSum.total);

      const ovHtml = overviewItems.map(it => {
        const active = isHub && currentActive === it.id;
        const badge = it.isBlind
          ? `<span class="cs-badge${bsAllDone ? ' is-done' : ''}" id="csBlindBadge">${esc(bsText)}</span>`
          : '';
        return `<li><a class="cs-item cs-ov${active ? ' is-active' : ''}" href="${esc(it.href)}" data-cs-hub="${esc(it.id)}"${active ? ' aria-current="page"' : ''}><span class="cs-ico">${it.icon}</span><span class="cs-title">${esc(it.label)}</span>${badge}</a></li>`;
      }).join('');

      const partsHtml = parts.map(p => {
        const itemsHtml = (p.lessons || []).map(l => {
          const isLive = l.status === 'live' && l.href;
          const isDone = isLive && Boolean(progress[l.id] && progress[l.id].done);
          const active = !isHub && currentActive === l.id;
          if (isLive) {
            const stateMark = isDone
              ? `<span class="cs-state is-done" title="已完成">${ICON.done}</span>`
              : '<span class="cs-dot" aria-hidden="true"></span>';
            return `<li><a class="cs-item is-live${active ? ' is-active' : ''}${isDone ? ' is-done' : ''}" href="${esc(l.href)}" data-cs-lesson="${esc(l.id)}"${active ? ' aria-current="page"' : ''}><span class="cs-no">${esc(l.no)}</span><span class="cs-title">${esc(l.title)}</span>${stateMark}</a></li>`;
          }
          return `<li><span class="cs-item is-plan" aria-disabled="true" title="规划中 · 尚未解锁"><span class="cs-no">${esc(l.no)}</span><span class="cs-title">${esc(l.title)}</span><span class="cs-state is-lock">${ICON.lock}</span></span></li>`;
        }).join('');

        return `<div class="cs-group">
          <div class="cs-group-hd"><span class="cs-part-code">${esc(p.code)}</span><span>${esc(p.title)}</span></div>
          <ul class="cs-list">${itemsHtml}</ul>
        </div>`;
      }).join('');

      return `<div class="cs-scroller">
        <div class="cs-sheet">
          <div class="cs-head">
            <a class="cs-brand" href="./">
              <strong>大模型基础</strong>
              <span class="cs-stat" id="csProgressStat">已解锁 ${liveLessons.length}/${allLessons.length} · 完成 ${doneLessons.length}</span>
            </a>
            <button type="button" class="cs-close" id="courseDrawerClose" aria-label="关闭课程目录" autofocus>${ICON.close}</button>
          </div>
          <div class="cs-prog" aria-hidden="true">
            <div class="cs-prog-live" style="width:${livePct}%"></div>
            <div class="cs-prog-done" style="width:${donePct}%"></div>
          </div>
          <nav class="cs-nav" aria-label="大模型基础目录">
            <div class="cs-group">
              <div class="cs-group-hd">全局视角</div>
              <ul class="cs-list">${ovHtml}</ul>
            </div>
            ${partsHtml}
          </nav>
          <div class="cs-foot">
            <a class="cs-ext" href="../ai/"><span>词元大全</span>${ICON.ext}</a>
          </div>
        </div>
      </div>`;
    }

    drawer.innerHTML = buildMarkup();
    bindLinkPrefetch();
    if (isHub) {
      scheduleIdlePrefetch(allLessons.filter(l => l.status === 'live' && l.href).slice(0, 2).map(l => l.href));
    }

    const openBtn = document.getElementById('courseMenuBtn');
    const scroller = drawer.querySelector('.cs-scroller');
    const sheet = drawer.querySelector('.cs-sheet');
    const closeBtn = drawer.querySelector('#courseDrawerClose');
    const mqDesktop = window.matchMedia('(min-width: 1024px)');
    let drawerState = 'closed'; // 'closed' | 'opening' | 'open' | 'closing'
    let closeFallbackTimer = null;

    function setPageInert(flag) {
      ['header.top', 'nav.snav', 'main.lab-main', 'footer.foot-bar'].forEach(sel => {
        const el = document.querySelector(sel);
        if (el) el.inert = flag;
      });
    }

    function finalizeClose(restoreFocus) {
      if (closeFallbackTimer) { clearTimeout(closeFallbackTimer); closeFallbackTimer = null; }
      if (drawerState === 'closed') return;
      drawerState = 'closed';
      if (typeof drawer.hidePopover === 'function') {
        try { drawer.hidePopover(); } catch (_e) {}
      }
      drawer.classList.remove('is-open-fallback');
      setPageInert(false);
      drawer.removeAttribute('aria-modal');
      if (openBtn) {
        openBtn.setAttribute('aria-expanded', 'false');
        if (restoreFocus) openBtn.focus();
      }
    }

    async function openDrawer() {
      if (mqDesktop.matches || drawerState === 'opening' || drawerState === 'open') return;
      drawerState = 'opening';
      if (typeof drawer.showPopover === 'function' && drawer.hasAttribute('popover')) {
        try { drawer.showPopover(); } catch (_e) {}
      } else {
        drawer.classList.add('is-open-fallback');
      }
      setPageInert(true);
      drawer.setAttribute('aria-modal', 'true');
      if (openBtn) openBtn.setAttribute('aria-expanded', 'true');

      if (!CSS.supports('scroll-initial-target', 'nearest')) {
        scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' });
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
      if (drawerState !== 'opening') return;
      scroller.scrollTo({ left: 0, behavior: 'auto' });
      if (!CSS.supports('animation-timeline: scroll()')) {
        drawer.style.setProperty('--drawer-backdrop', '1');
      }
      // 无平滑滚动或极端视口下兜底进入 open 状态
      setTimeout(() => { if (drawerState === 'opening') drawerState = 'open'; }, 280);
    }

    function closeDrawer(restoreFocus = true) {
      if (drawerState === 'closed') return;
      drawerState = 'closing';
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
      if (closeFallbackTimer) clearTimeout(closeFallbackTimer);
      closeFallbackTimer = setTimeout(() => finalizeClose(restoreFocus), 420);
    }

    function syncLayoutMode() {
      if (mqDesktop.matches) {
        if (drawerState !== 'closed') finalizeClose(false);
        drawer.removeAttribute('popover');
        drawer.removeAttribute('role');
        drawer.removeAttribute('aria-modal');
        drawer.style.removeProperty('--drawer-backdrop');
      } else {
        if (typeof drawer.showPopover === 'function') drawer.setAttribute('popover', 'manual');
        drawer.setAttribute('role', 'dialog');
      }
    }

    syncLayoutMode();
    if (mqDesktop.addEventListener) mqDesktop.addEventListener('change', syncLayoutMode);
    else if (mqDesktop.addListener) mqDesktop.addListener(syncLayoutMode);

    if (!CSS.supports('animation-timeline: scroll()')) {
      scroller.addEventListener('scroll', () => {
        if (mqDesktop.matches || !sheet.offsetWidth) return;
        const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth));
        drawer.style.setProperty('--drawer-backdrop', ratio.toFixed(3));
      }, { passive: true });
    }

    const visibleThreshold = 1 / Math.max(320, window.innerWidth);
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(entries => {
        if (mqDesktop.matches) return;
        const entry = entries[entries.length - 1];
        if (!entry) return;
        if (entry.intersectionRatio >= 0.98 && drawerState === 'opening') {
          drawerState = 'open';
        } else if (entry.intersectionRatio < visibleThreshold && (drawerState === 'open' || drawerState === 'closing')) {
          finalizeClose(true);
        }
      }, { root: drawer, threshold: [visibleThreshold, 0.98] });
      io.observe(sheet);
    }

    if (openBtn) openBtn.addEventListener('click', openDrawer);
    if (closeBtn) closeBtn.addEventListener('click', () => closeDrawer(true));

    drawer.addEventListener('click', e => {
      if (!mqDesktop.matches && !sheet.contains(e.target)) {
        closeDrawer(true);
        return;
      }
      const hubLink = e.target.closest('a[data-cs-hub]');
      if (hubLink && isHub && typeof cfg.onHubSelect === 'function') {
        e.preventDefault();
        const targetId = hubLink.dataset.csHub;
        cfg.onHubSelect(targetId);
        if (!mqDesktop.matches) closeDrawer(false);
      }
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !mqDesktop.matches && drawerState !== 'closed') {
        e.preventDefault();
        closeDrawer(true);
      }
    });

    function setActive(id) {
      currentActive = id;
      drawer.querySelectorAll('.cs-item.is-active').forEach(el => {
        el.classList.remove('is-active');
        el.removeAttribute('aria-current');
      });
      const sel = isHub ? `[data-cs-hub="${id}"]` : `[data-cs-lesson="${id}"]`;
      const hit = drawer.querySelector(sel);
      if (hit) {
        hit.classList.add('is-active');
        hit.setAttribute('aria-current', 'page');
      }
    }

    function refreshProgress() {
      const progress = readStore();
      const liveLessons = allLessons.filter(l => l.status === 'live');
      const doneLessons = liveLessons.filter(l => progress[l.id] && progress[l.id].done);
      const total = Math.max(1, allLessons.length);
      const statEl = drawer.querySelector('#csProgressStat');
      if (statEl) statEl.textContent = `已解锁 ${liveLessons.length}/${allLessons.length} · 完成 ${doneLessons.length}`;
      const doneBar = drawer.querySelector('.cs-prog-done');
      if (doneBar) doneBar.style.width = `${Math.round((doneLessons.length / total) * 100)}%`;

      drawer.querySelectorAll('a[data-cs-lesson]').forEach(a => {
        const lid = a.dataset.csLesson;
        const isDone = Boolean(progress[lid] && progress[lid].done);
        a.classList.toggle('is-done', isDone);
        const curMark = a.querySelector('.cs-state, .cs-dot');
        if (curMark) {
          curMark.outerHTML = isDone
            ? `<span class="cs-state is-done" title="已完成">${ICON.done}</span>`
            : '<span class="cs-dot" aria-hidden="true"></span>';
        }
      });

      const bsBadge = drawer.querySelector('#csBlindBadge');
      const bsSum = readBlindSummary();
      if (bsBadge && bsSum && typeof bsSum.mastered === 'number' && bsSum.total) {
        bsBadge.textContent = `${bsSum.mastered}/${bsSum.total}`;
        bsBadge.classList.toggle('is-done', bsSum.mastered === bsSum.total);
      }
    }

    return { setActive, refreshProgress, closeDrawer, openDrawer };
  }

  function resolveLessonNav(lessonId, fallbackNext) {
    const parts = (window.LLM_LAB && Array.isArray(window.LLM_LAB.PARTS)) ? window.LLM_LAB.PARTS : [];
    const flat = parts.flatMap(p => (p.lessons || []).map(l => Object.assign({ partId: p.id }, l)));
    const idx = flat.findIndex(l => l.id === lessonId);
    if (idx === -1) {
      return {
        cur: null,
        prev: null,
        next: fallbackNext ? { no: '', short: fallbackNext.label, title: fallbackNext.label, href: fallbackNext.href, status: 'live' } : null
      };
    }
    return {
      cur: flat[idx],
      prev: idx > 0 ? flat[idx - 1] : null,
      next: idx + 1 < flat.length ? flat[idx + 1] : null
    };
  }

  function mountLessonPager(navInfo) {
    const prevLive = (navInfo.prev && navInfo.prev.status === 'live' && navInfo.prev.href) ? navInfo.prev : null;
    const nextLive = (navInfo.next && navInfo.next.status === 'live' && navInfo.next.href) ? navInfo.next : null;

    // 正文底部持久翻页栏（位于 #glossaryHost 之前，跨 Demo / Colab / Quiz 始终可见）
    const main = document.querySelector('main');
    if (main && !main.querySelector('.lesson-pager') && (navInfo.cur || prevLive || nextLive)) {
      const prevHtml = prevLive
        ? `<a class="lp-card lp-prev" href="${esc(prevLive.href)}"><span class="lp-meta"><span aria-hidden="true">‹ </span>上一课 · ${esc(prevLive.no)}</span><strong class="lp-title">${esc(prevLive.title)}</strong></a>`
        : `<a class="lp-card lp-prev lp-home" href="./#syllabus"><span class="lp-meta"><span aria-hidden="true">‹ </span>返回路线图</span><strong class="lp-title">大模型基础 · 全部课程</strong></a>`;

      let nextHtml;
      if (nextLive) {
        const labelMeta = nextLive.no ? `下一课 · ${esc(nextLive.no)}` : '下一课';
        nextHtml = `<a class="lp-card lp-next" href="${esc(nextLive.href)}"><span class="lp-meta">${labelMeta}<span aria-hidden="true"> ›</span></span><strong class="lp-title">${esc(nextLive.title)}</strong></a>`;
      } else if (navInfo.next) {
        const partHash = navInfo.next.partId ? `#${esc(navInfo.next.partId)}` : '#syllabus';
        nextHtml = `<a class="lp-card lp-next is-plan" href="./${partHash}"><span class="lp-meta">下一课 · ${esc(navInfo.next.no)}（规划中）· 查看路线图<span aria-hidden="true"> ›</span></span><strong class="lp-title">${esc(navInfo.next.title)}</strong></a>`;
      } else {
        nextHtml = `<a class="lp-card lp-next lp-home" href="./#syllabus"><span class="lp-meta">已到最后一课 · 返回路线图<span aria-hidden="true"> ›</span></span><strong class="lp-title">大模型基础 · 全部课程</strong></a>`;
      }

      const pager = document.createElement('nav');
      pager.className = 'lesson-pager';
      pager.setAttribute('aria-label', '课程翻页');
      pager.innerHTML = prevHtml + nextHtml;

      const glossHost = document.getElementById('glossaryHost');
      if (glossHost && glossHost.parentNode === main) {
        main.insertBefore(pager, glossHost);
      } else {
        main.appendChild(pager);
      }
    }

    return { prevLive, nextLive };
  }

  function initLesson(cfg) {
    const stages = ['demo', 'lab', 'quiz'];
    const stagePanels = document.querySelectorAll('[data-stage]');
    const stageTabs = document.querySelectorAll('.snav-l [data-stage-tab]');
    const subTabs = document.querySelectorAll('[data-sub-tab]');
    const subPanels = document.querySelectorAll('[data-sub-panel]');
    const subMap = new Set(cfg.subTabs || []);

    const sidebarCtrl = mountSidebar({ page: 'lesson', activeId: cfg.id });
    const navInfo = resolveLessonNav(cfg.id, cfg.nextLesson);
    const { prevLive, nextLive } = mountLessonPager(navInfo);
    scheduleIdlePrefetch([nextLive && nextLive.href, prevLive && prevLive.href].filter(Boolean));

    let st = patchLessonState(cfg.id, { demo: true });

    function switchSub(subKey) {
      const target = subMap.has(subKey) ? subKey : (cfg.subTabs && cfg.subTabs[0]);
      if (!target) return;
      subPanels.forEach(p => { p.hidden = p.dataset.subPanel !== target; });
      subTabs.forEach(b => {
        const on = b.dataset.subTab === target;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (typeof cfg.onSubChange === 'function') cfg.onSubChange(target);
    }

    function switchStage(stageKey, pushHash, subKey) {
      const target = stages.includes(stageKey) ? stageKey : 'demo';
      stagePanels.forEach(p => { p.hidden = p.dataset.stage !== target; });
      stageTabs.forEach(a => {
        const on = a.dataset.stageTab === target;
        a.classList.toggle('on', on);
        a.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      });
      if (target === 'demo' && subKey) switchSub(subKey);
      if (typeof cfg.onStageChange === 'function') cfg.onStageChange(target);
      if (pushHash) {
        const h = '#' + (target === 'demo' && subKey ? subKey : target);
        if (location.hash !== h) history.replaceState(null, '', h);
      }
    }

    stageTabs.forEach(a => {
      a.addEventListener('click', e => {
        e.preventDefault();
        switchStage(a.dataset.stageTab, true);
      });
    });

    subTabs.forEach(b => {
      b.addEventListener('click', () => {
        switchSub(b.dataset.subTab);
        const h = '#' + b.dataset.subTab;
        if (location.hash !== h) history.replaceState(null, '', h);
      });
    });

    // ---------- Step 2：类 Notebook 轻实验台 ----------
    const labHost = document.getElementById('labCellsHost');
    if (labHost && Array.isArray(cfg.cells)) {
      const colabHtml = cfg.colabUrl
        ? `<a class="lab-btn primary" href="${esc(cfg.colabUrl)}" target="_blank" rel="noopener noreferrer">Google Colab ↗</a>`
        : '';

      labHost.innerHTML = `
        <header class="lab-head">
          <div class="lab-title-row">
            <h1><span class="grad">Colab</span></h1>
          </div>
          ${colabHtml ? `<div class="lab-ctrl">${colabHtml}</div>` : ''}
        </header>
        <div class="nb-grid">
          ${cfg.cells.map((cell, ci) => `
            <article class="nb-cell" data-cell="${ci}">
              <div class="nb-cell-head">
                <div class="nb-cell-title">
                  <span class="nb-in-tag">In [${ci + 1}]</span>
                  <h2>${esc(cell.title)}</h2>
                </div>
                <div class="nb-modes" role="group" aria-label="${esc(cell.title)} 参数切换">
                  ${cell.modes.map((m, mi) => `
                    <button type="button" class="lab-chip${mi === 0 ? ' on' : ''}" data-cmode="${mi}">${esc(m.label)}</button>
                  `).join('')}
                </div>
              </div>
              <pre class="nb-code"><code></code></pre>
              <div class="nb-bar">
                <span class="nb-hint">${esc(cell.hint)}</span>
                <button type="button" class="lab-btn primary nb-run-btn" data-run="${ci}">▶ Run</button>
              </div>
              <div class="nb-out" aria-live="polite" hidden></div>
            </article>
          `).join('')}
        </div>`;

      const selectedMode = cfg.cells.map(() => 0);

      function renderCellCode(ci) {
        const el = labHost.querySelector(`[data-cell="${ci}"]`);
        const cell = cfg.cells[ci];
        const mode = cell.modes[selectedMode[ci]];
        el.querySelector('.nb-code code').innerHTML = mode.codeHtml;
        el.querySelectorAll('[data-cmode]').forEach(b => {
          b.classList.toggle('on', Number(b.dataset.cmode) === selectedMode[ci]);
        });
      }

      function runCell(ci) {
        const el = labHost.querySelector(`[data-cell="${ci}"]`);
        const cell = cfg.cells[ci];
        const mode = cell.modes[selectedMode[ci]];
        const t0 = performance.now();
        const res = mode.run();
        const ms = Math.max(0.1, performance.now() - t0).toFixed(1);
        const outEl = el.querySelector('.nb-out');
        outEl.hidden = false;
        outEl.className = 'nb-out ' + (res.pass ? 'is-pass' : 'is-fail');
        outEl.innerHTML = `
          <div class="nb-out-meta">
            <span class="nb-badge ${res.pass ? 'ok' : 'err'}">${res.pass ? '✅ 断言通过' : '❌ 触发异常 / 断言失败'}</span>
            <span class="nb-time">本地浏览器执行 · ${ms} ms</span>
          </div>
          <pre class="nb-stdout">${esc(res.stdout)}</pre>
          <div class="nb-explain">${esc(res.explain)}</div>`;
        st = patchLessonState(cfg.id, { lab: true });
        renderCheckCard();
      }

      cfg.cells.forEach((_, ci) => renderCellCode(ci));

      labHost.addEventListener('click', e => {
        const mb = e.target.closest('[data-cmode]');
        if (mb) {
          const ci = Number(mb.closest('[data-cell]').dataset.cell);
          selectedMode[ci] = Number(mb.dataset.cmode);
          renderCellCode(ci);
          runCell(ci);
          return;
        }
        const rb = e.target.closest('[data-run]');
        if (rb) runCell(Number(rb.dataset.run));
      });
    }

    // ---------- Step 3：概念自测与本地打卡 ----------
    const quizHost = document.getElementById('quizStageHost');
    const answeredRight = new Set();

    function renderCheckCard() {
      const box = document.getElementById('checkCardBox');
      if (!box) return;
      const done = Boolean(st.done);
      box.innerHTML = `
        <div class="chk-left">
          <div class="chk-pills">
            <span class="chk-pill${st.demo ? ' on' : ''}">${st.demo ? '✓' : '○'} Demo</span>
            <span class="chk-pill${st.lab ? ' on' : ''}">${st.lab ? '✓' : '○'} Colab</span>
            <span class="chk-pill${st.quiz ? ' on' : ''}">${st.quiz ? '✓' : '○'} Quiz</span>
          </div>
        </div>
        <div class="chk-actions">
          <button type="button" class="lab-btn ${done ? 'btn-done' : 'primary'}" id="toggleDoneBtn">
            ${done ? '已完成（点击取消）' : '标记完成'}
          </button>
        </div>`;

      const doneBtn = document.getElementById('toggleDoneBtn');
      if (doneBtn) {
        doneBtn.addEventListener('click', () => {
          st = patchLessonState(cfg.id, { done: !st.done });
          renderCheckCard();
          if (sidebarCtrl) sidebarCtrl.refreshProgress();
        });
      }
      if (sidebarCtrl) sidebarCtrl.refreshProgress();
    }

    if (quizHost && Array.isArray(cfg.quizzes)) {
      const letters = ['A', 'B', 'C', 'D'];
      quizHost.innerHTML = `
        <header class="lab-head">
          <div class="lab-title-row">
            <h1><span class="grad">Quiz</span></h1>
            <span class="lab-lesson-tag" id="quizScoreTag">0 / ${cfg.quizzes.length}</span>
          </div>
        </header>
        <div class="qz-grid">
          ${cfg.quizzes.map((q, qi) => `
            <article class="lab-card qz-card" data-qi="${qi}">
              <div class="card-head">
                <h2>Q${qi + 1} · ${rich(q.q)}</h2>
              </div>
              <div class="qz-opts">
                ${q.options.map((opt, oi) => `
                  <button type="button" class="qz-opt" data-oi="${oi}"><span class="qz-key">${letters[oi] || (oi + 1)}</span><span class="qz-txt">${rich(opt)}</span></button>
                `).join('')}
              </div>
              <div class="qz-fb" aria-live="polite"></div>
            </article>
          `).join('')}
        </div>
        <div class="chk-card" id="checkCardBox"></div>`;

      quizHost.addEventListener('click', e => {
        const btn = e.target.closest('.qz-opt');
        if (!btn) return;
        const card = btn.closest('[data-qi]');
        const qi = Number(card.dataset.qi);
        const oi = Number(btn.dataset.oi);
        const q = cfg.quizzes[qi];
        const ok = oi === q.answer;
        card.querySelectorAll('.qz-opt').forEach(b => {
          b.classList.remove('is-ok', 'is-err');
        });
        btn.classList.add(ok ? 'is-ok' : 'is-err');
        const fb = card.querySelector('.qz-fb');
        fb.className = 'qz-fb ' + (ok ? 'ok' : 'err');
        fb.innerHTML = (ok ? '✅ 正确：' : '❌ 再想一下：') + rich(q.explain);
        if (ok) {
          answeredRight.add(qi);
          const tag = document.getElementById('quizScoreTag');
          if (tag) {
            tag.textContent = `${answeredRight.size} / ${cfg.quizzes.length}`;
            tag.classList.toggle('qz-score-ok', answeredRight.size === cfg.quizzes.length);
          }
          if (answeredRight.size === cfg.quizzes.length) {
            st = patchLessonState(cfg.id, { quiz: true, done: true });
            renderCheckCard();
          }
        }
      });

      renderCheckCard();
    }

    // 处理初始 hash（兼容旧锚点 #step/#order/#tradeoff/#norm/#rope/#gqa 以及新 #demo/#lab/#quiz）
    function applyHash() {
      const h = location.hash.replace('#', '');
      if (stages.includes(h)) switchStage(h, false);
      else if (subMap.has(h)) switchStage('demo', false, h);
      else switchStage('demo', false, cfg.subTabs && cfg.subTabs[0]);
    }
    window.addEventListener('hashchange', applyHash);
    applyHash();
  }

  // 全站共享术语全称字典（严格按英文全称 + 中文含义 + 一句工程大白话）
  const GLOSSARY = {
    'Byte-Level BPE': { full: 'Byte-Level Byte Pair Encoding', zh: '字节级字节对编码', desc: '先拆成 0~255 UTF-8 字节兜底（零未知词），再按高频逐轮合并成词元。' },
    'BPE': { full: 'Byte Pair Encoding', zh: '字节对编码', desc: '反复把出现次数最多的相邻字节/词元对合并成新编号的压缩分词算法。' },
    'UTF-8': { full: '8-bit Unicode Transformation Format', zh: '可变长 Unicode 字节编码', desc: '英文 1 字节、常用汉字 3 字节、Emoji 4 字节。' },
    'ASCII': { full: 'American Standard Code for Information Interchange', zh: '美国信息交换标准代码', desc: '0~127 的英文字母、数字与常见标点单字节编码。' },
    'Token': { full: 'Token', zh: '词元', desc: '大模型输入的最小切分单位，可对应半个字、一个词或一个英文子词。' },
    'UNK': { full: 'Unknown Token', zh: '未知词占位符', desc: '传统整词切分遇到词典外生僻字时被迫替换成的报错符号。' },
    'Weight Tying': { full: 'Weight Tying', zh: '权重绑定', desc: '输入 Embedding 与输出 LM Head 共享同一张大矩阵，小模型可省约一半显存。' },
    'Embedding': { full: 'Token Embedding', zh: '词嵌入查表层', desc: '把整数 Token ID 映射成连续浮点向量（如 896 维）的查表矩阵。' },
    'RMSNorm': { full: 'Root Mean Square Layer Normalization', zh: '均方根层归一化', desc: '只按向量均方根缩放幅度，省去减均值与偏置，提速 15%~30% 且精度几乎无损。' },
    'RMS': { full: 'Root Mean Square', zh: '均方根', desc: '所有维度平方求均值再开根号，用来衡量整条向量的整体幅度大小。' },
    'LayerNorm': { full: 'Layer Normalization', zh: '层归一化', desc: '先减均值再除以标准差并加偏置的传统归一化，比 RMSNorm 多两步访存。' },
    'RoPE': { full: 'Rotary Position Embedding', zh: '旋转位置编码', desc: '按位置把 Q/K 向量两两成对旋转，使点积只依赖相对距离 n − m。' },
    'GQA': { full: 'Grouped-Query Attention', zh: '分组查询注意力', desc: '多个 Q 头共享 1 组 KV 头（Qwen2.5 为 7:1），KV 显存直降 85.7%。' },
    'MHA': { full: 'Multi-Head Attention', zh: '多头注意力', desc: '每个 Q 头独享 1 组 KV 头，表达力上限高但推理 KV 显存最重。' },
    'MQA': { full: 'Multi-Query Attention', zh: '多查询注意力', desc: '全部 Q 头共用 1 组 KV 头，最省显存但长文精度略有折损。' },
    'KV Cache': { full: 'Key-Value Cache', zh: '键值缓存', desc: '推理吐字时缓存历史词已算好的 K/V 向量，避免每吐 1 个字重算整段前文。' },
    'VRAM': { full: 'Video Random Access Memory', zh: '显存', desc: 'GPU / NPU 存放模型权重、激活值与 KV Cache 的高速内存。' },
    'BF16': { full: 'Brain Floating Point 16-bit', zh: '16 位脑浮点', desc: '每参数占 2 字节，指数范围同 FP32、显存减半，现代大模型训练推理标配。' },
    'FP32': { full: 'Single-Precision Floating Point 32-bit', zh: '32 位单精度浮点', desc: '每参数占 4 字节，精度高但显存与带宽占用是 BF16 的 2 倍。' },
    'INT8': { full: '8-bit Integer Quantization', zh: '8 位整型量化', desc: '把浮点权重压缩到 1 字节整数存储，模型体积直接减半。' },
    'INT4': { full: '4-bit Integer Quantization', zh: '4 位整型量化', desc: '每参数仅占 0.5 字节，端侧手机/笔记本跑大模型的核心压缩手段。' },
    'NaN': { full: 'Not a Number', zh: '非数字错误值', desc: '由 0/0 等非法运算产生，一旦出现会通过后续矩阵乘法瞬间传染整网。' },
    'MLP': { full: 'Multi-Layer Perceptron', zh: '多层感知机（前馈网络）', desc: 'Transformer 层内对每个词独立做升维-门控-降维的特征变换模块。' },
    'SwiGLU': { full: 'Swish-Gated Linear Unit', zh: 'Swish 门控线性单元', desc: '现代 LLM（Qwen / Llama）标配的带门控开关的前馈网络激活结构。' },
    'LM Head': { full: 'Language Modeling Head', zh: '语言模型输出头', desc: '把最后一层隐藏向量投影到全词表维度（151,936），给每个候选词打分。' },
    'Softmax': { full: 'Normalized Exponential Function', zh: '归一化指数函数', desc: '把任意实数打分压成总和严格为 1 的概率分布。' },
    'EOS': { full: 'End of Sequence', zh: '序列结束符', desc: '模型生成到该特殊 Token 时停止继续输出。' },
    'Prefill': { full: 'Prefill Phase', zh: '预填充阶段', desc: '一次并行算完用户输入整段 Prompt 的注意力并写入 KV Cache。' },
    'Decode': { full: 'Decode Phase', zh: '解码生成阶段', desc: '逐个 Token 自回归吐字，每步受限于权重与 KV Cache 内存带宽。' },
    'LoRA': { full: 'Low-Rank Adaptation', zh: '低秩自适应微调', desc: '冻结原权重，只训练一对瘦矩阵 A×B 旁路，部署前可无损加回原矩阵。' },
    'mmap': { full: 'Memory-Mapped File', zh: '内存映射文件', desc: '让操作系统直接把磁盘权重文件映射到虚拟地址空间，实现零拷贝秒级加载。' },
    'GEMV': { full: 'General Matrix-Vector Multiplication', zh: '通用矩阵-向量乘法', desc: 'Decode 单步生成时（batch=1）最核心的底层算子，受限于内存带宽。' },
    'SIMD': { full: 'Single Instruction, Multiple Data', zh: '单指令多数据向量加速', desc: '一条 CPU 指令同时计算 8~16 个浮点数（如 AVX2 / NEON）。' },
    'SFT': { full: 'Supervised Fine-Tuning', zh: '有监督指令微调', desc: '用问答对话样本训练模型学会按指令回复，仅对回答部分算 Loss。' },
    'DPO': { full: 'Direct Preference Optimization', zh: '直接偏好优化', desc: '直接用「好回答 vs 差回答」对比数据拉大概率差，省去单独奖励模型。' },
    'GRPO': { full: 'Group Relative Policy Optimization', zh: '群体相对策略优化', desc: '同一问题采样一组回答按组内相对得分做强化学习，无需 Critic 模型。' },
    'KL': { full: 'Kullback-Leibler Divergence', zh: 'KL 散度', desc: '衡量微调后模型输出分布相对参考模型偏离程度的惩罚项。' },
    'GPU': { full: 'Graphics Processing Unit', zh: '图形处理器', desc: '擅长大规模并行矩阵计算的加速芯片。' },
    'NPU': { full: 'Neural Processing Unit', zh: '神经网络处理器', desc: '手机 / 端侧芯片里专为低功耗 AI 矩阵与量化算子设计的硬件单元。' },
    'Attn': { full: 'Self-Attention', zh: '自注意力机制', desc: '让当前词按相关性动态回头融合前面所有历史词信息的模块。' },
    'Transformer': { full: 'Transformer Architecture', zh: '变换器架构', desc: '由多组「归一化 → 注意力 → 归一化 → 前馈网络」串联堆叠的现代大模型主干。' },
    'Query': { full: 'Query Vector (Q)', zh: '查询向量', desc: '当前词发出的「我在找什么信息」的检索向量。' },
    'Key': { full: 'Key Vector (K)', zh: '键向量', desc: '历史词贴在自己身上的「我包含什么信息」的索引标签，供 Q 点积匹配。' },
    'Value': { full: 'Value Vector (V)', zh: '值向量', desc: '历史词实际携带的语义内容，按注意力权重加权汇总给当前词。' },
    'Rank': { full: 'Merge Rank', zh: '合并优先级编号', desc: 'BPE 训练时学到的先后次序（new_id 越小优先级越高）。' },
    'Padding': { full: 'Sequence Padding', zh: '序列补齐填充', desc: '批量训练时给短句末尾补 0 对齐长度的占位位置。' },
    'Critic': { full: 'Critic Value Network', zh: '价值评估网络', desc: '传统 PPO 强化学习中专门预测预期回报的独立神经网络，GRPO 省去了它。' },
    'Logit Lens': { full: 'Logit Lens (Intermediate Layer Projection)', zh: '中间层透视猜词', desc: '把第 L 层的中间向量提前送进输出头 LM Head，观察模型跑到这一层时心里在猜什么词。' },
    'Residual': { full: 'Residual Connection (Skip Connection)', zh: '残差连接', desc: '把子模块增量直接加回原输入 h_out = h_in + Δ，让 24 层深网络梯度顺畅回传不消失。' },
    'AGC': { full: 'Automatic Gain Control', zh: '自动增益控制', desc: '通信接收机里把输入信号功率稳在恒定水平的电路，类比 RMSNorm 对向量能量的稳压作用。' },
    'SiLU': { full: 'Sigmoid Linear Unit (Swish)', zh: '平滑门控激活函数', desc: '公式 z·σ(z)，负区平滑抑制、正区线性放行，是 SwiGLU 软阀门的核心激活函数。' },
    'FFN': { full: 'Feed-Forward Network', zh: '前馈神经网络', desc: 'Transformer 层内紧接注意力之后的非线性知识变换模块（现代模型用 SwiGLU 实现）。' },
    'Pre-Norm': { full: 'Pre-Layer Normalization', zh: '前置归一化架构', desc: '先归一化再进子模块，保留残差直通高速路 x + F(Norm(x))，深层网络极易稳定收敛。' },
    'Post-Norm': { full: 'Post-Layer Normalization', zh: '后置归一化架构', desc: '老式 Transformer 写法 Norm(x + F(x))，梯度主干被归一化截断，深层难训。' },
    'Cross-Entropy': { full: 'Cross-Entropy Loss', zh: '交叉熵损失', desc: '衡量预测概率与真实答案的偏差 −ln(p)，猜错越离谱扣分越呈指数飙升。' },
    'Warmup': { full: 'Learning Rate Warmup', zh: '学习率线性预热', desc: '训练最初几步从小学习率缓慢升到峰值，避免随机初始阶段的剧烈梯度炸毁权重。' },
    'Cosine Decay': { full: 'Cosine Annealing Decay', zh: '余弦退火学习率衰减', desc: '预热结束后按余弦曲线平滑降低学习率，让模型中后期稳步滑入低 Loss 谷底。' },
    'Gradient Clipping': { full: 'Global Gradient Norm Clipping', zh: '全局梯度范数裁剪', desc: '当单步梯度模长超过阈值 τ（如 1.0）时等比缩小，像保险丝一样防脏数据炸网。' },
    'PPL': { full: 'Perplexity', zh: '困惑度', desc: '等于 e^Loss，物理含义是模型平均在几个候选词之间犹豫不决（1.0 代表完全笃定）。' },
    'Chat Template': { full: 'Chat Conversation Template', zh: '聊天对话模板', desc: '后台给用户输入自动包裹的角色暗号（如 <|im_start|>user…assistant），用来触发问答模式。' },
    'Loss Mask': { full: 'Loss Masking (ignore_index = -100)', zh: '损失掩码', desc: 'SFT 训练时把提问区标签设为 -100，让模型完整看题但只对回答与 EOS 算分更新权重。' },
    'Reference Model': { full: 'Frozen Reference Policy Model', zh: '冻结参考模型', desc: '后训练中权重锁定不动的原版模型副本，像橡皮筋一样防止微调偏离过头导致语言坍塌。' },
    'Chosen': { full: 'Preferred / Chosen Response (y_w)', zh: '好回答（正样本）', desc: '偏好对比数据集中人类或裁判更认可的优质回答，DPO 训练时拉高其相对概率。' },
    'Rejected': { full: 'Dispreferred / Rejected Response (y_l)', zh: '坏回答（负样本）', desc: '偏好对比数据集中应避免的低质或有害回答，DPO 训练时压低其相对概率。' },
    'PPO': { full: 'Proximal Policy Optimization', zh: '近端策略优化', desc: '经典强化学习算法，通过截断概率比防止单步更新过大；传统 RLHF 需同时驻留 4 个大模型。' },
    'Reward Model': { full: 'Reward Model (RM)', zh: '奖励打分模型', desc: '传统 RLHF 中专门训练出来给回答打分的独立大模型，DPO 与 GRPO 已可省去它。' },
    'Reward': { full: 'Scalar Reward Signal (r)', zh: '奖励分数', desc: '强化学习中环境或客观验证器（如数学/代码裁判）给模型单次作答打出的标量分数。' },
    'Advantage': { full: 'Relative Advantage (A_i)', zh: '相对优势', desc: '衡量某次作答比平均水平好多少（正数鼓励放大、负数压低淘汰），GRPO 用同组均值直接算。' },
    'TTFT': { full: 'Time To First Token', zh: '首字延迟', desc: '用户发出提问到屏幕上蹦出第 1 个字的等待时间，主要由 Prefill 计算耗时决定。' },
    'Temperature': { full: 'Sampling Temperature (T)', zh: '采样温度', desc: '在 Softmax 前将打分除以 T：低温更确定死板，高温更发散随机。' },
    'Top-P': { full: 'Nucleus Sampling (Top-P)', zh: '核采样阈值', desc: '按概率从高到低累加至 p（如 0.9），只从头部候选词里抽奖，动态过滤低分长尾词。' },
    'Low-Rank': { full: 'Low-Rank Matrix Decomposition', zh: '低秩分解', desc: '用两块极窄的瘦矩阵 B×A 近似大矩阵改变量 ΔW，大幅削减微调参数量与显存。' },
    'Absmax': { full: 'Absolute Maximum Quantization', zh: '绝对最大值对称量化', desc: '以张量最大绝对值除以整数上限 Qmax 作为缩放因子 s，将 0 精确映射到 0。' },
    'Group Quantization': { full: 'Group-wise Quantization (e.g. Group-32)', zh: '分组量化', desc: '每 32~128 个相邻权重独享 1 个缩放因子，将单点异常值影响隔离在局部小组内。' },
    'Outlier': { full: 'Weight / Activation Outlier', zh: '异常离群值', desc: '数值比周围大 10 倍以上的个别参数，在全局量化时会拉大尺子导致正常权重被四舍五入归零。' },
    'Roofline': { full: 'Roofline Performance Model', zh: '屋顶线性能模型', desc: '按算术强度划分内存带宽受限斜坡与算力受限屋顶的经典硬件瓶颈分析图。' },
    'Arithmetic Intensity': { full: 'Arithmetic Intensity (FLOPs / Byte)', zh: '算术强度', desc: '芯片每从内存搬运 1 字节数据所执行的浮点运算次数，决定程序卡在带宽还是算力。' },
    'Bandwidth Wall': { full: 'Memory Bandwidth Wall', zh: '内存带宽墙', desc: '单路 Decode 阶段算力核心大部分时间在干等权重从显存/DDR 搬运，吞吐受限于内存带宽。' }
  };

  let glossPopEl = null;
  function ensurePop() {
    if (glossPopEl) return glossPopEl;
    glossPopEl = document.createElement('div');
    glossPopEl.className = 'gloss-pop';
    glossPopEl.setAttribute('role', 'tooltip');
    glossPopEl.hidden = true;
    document.body.appendChild(glossPopEl);
    document.addEventListener('click', e => {
      if (!e.target.closest('.term') && !e.target.closest('.gloss-pop')) glossPopEl.hidden = true;
    });
    window.addEventListener('scroll', () => { if (glossPopEl) glossPopEl.hidden = true; }, { passive: true });
    return glossPopEl;
  }

  function showTermPop(el) {
    const key = el.dataset.term;
    const item = GLOSSARY[key];
    if (!item) return;
    const pop = ensurePop();
    pop.innerHTML = `<div class="gp-head"><b>${esc(key)}</b><span>${esc(item.zh)}</span></div>` +
      `<div class="gp-full">${esc(item.full)}</div>` +
      `<div class="gp-desc">${esc(item.desc)}</div>`;
    pop.hidden = false;
    const r = el.getBoundingClientRect();
    const pw = Math.min(310, window.innerWidth - 24);
    pop.style.width = pw + 'px';
    const ph = pop.offsetHeight || 96;
    const left = Math.max(12, Math.min(window.innerWidth - pw - 12, r.left + r.width / 2 - pw / 2));
    const top = (r.top > ph + 16) ? (r.top - ph - 8) : (r.bottom + 8);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  /**
   * 扫描指定容器内的说明文本，自动为术语简称加全称悬浮/点击提示（跳过代码/公式/链接/按钮）
   */
  function decorateTerms(root) {
    if (!root) return;
    const keys = Object.keys(GLOSSARY).sort((a, b) => b.length - a.length);
    const re = new RegExp(`(?<![A-Za-z0-9_-])(${keys.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![A-Za-z0-9_-])`, 'g');
    const skipSel = 'script,style,code,pre,.katex,svg,a,button,input,textarea,.term,.gloss-drawer,.gloss-pop,.f-legend';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const p = node.parentElement;
        if (!p || p.closest(skipSel)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      const txt = node.nodeValue;
      re.lastIndex = 0;
      if (!re.test(txt)) return;
      re.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0, m;
      while ((m = re.exec(txt)) !== null) {
        if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
        const abbr = document.createElement('abbr');
        abbr.className = 'term';
        abbr.dataset.term = m[1];
        abbr.tabIndex = 0;
        abbr.textContent = m[1];
        frag.appendChild(abbr);
        last = m.index + m[0].length;
      }
      if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
  }

  let glossBound = false;
  function bindTermEvents() {
    if (glossBound) return;
    glossBound = true;
    document.addEventListener('mouseover', e => {
      const t = e.target.closest('.term');
      if (t) showTermPop(t);
    });
    document.addEventListener('mouseout', e => {
      const t = e.target.closest('.term');
      if (t && glossPopEl) glossPopEl.hidden = true;
    });
    document.addEventListener('click', e => {
      const t = e.target.closest('.term');
      if (t) { e.preventDefault(); e.stopPropagation(); showTermPop(t); }
    });
    document.addEventListener('focusin', e => {
      const t = e.target.closest('.term');
      if (t) showTermPop(t);
    });
  }

  /**
   * 初始化本页术语全称表（挂在 .gloss-host 上，默认折叠，点击展开）+ 正文自动悬停全称提示
   */
  function initGlossary(termKeys, hostId) {
    bindTermEvents();
    const main = document.querySelector('main');
    if (main) decorateTerms(main);
    const host = hostId ? document.getElementById(hostId) : document.getElementById('glossaryHost');
    if (!host || !Array.isArray(termKeys) || !termKeys.length) return;
    const list = termKeys.filter(k => GLOSSARY[k]);
    host.innerHTML = `
      <details class="gloss-drawer">
        <summary>本页术语全称速查（共 ${list.length} 项 · 正文带虚线缩写也可点看）</summary>
        <div class="gloss-grid">
          ${list.map(k => {
            const it = GLOSSARY[k];
            return `<div class="gloss-item"><div class="gi-top"><b>${esc(k)}</b><span>${esc(it.zh)}</span></div><div class="gi-full">${esc(it.full)}</div><p>${esc(it.desc)}</p></div>`;
          }).join('')}
        </div>
      </details>`;
  }

  /**
   * 将含 $...$ 的短文本安全渲染为 HTML（支持行内 KaTeX，其余自动转义）
   */
  function rich(str) {
    return String(str).replace(/\$([^$]+)\$/g, (_, m) => `\x00TEX:${m}\x00`)
      .split(/(\x00TEX:[^\x00]+\x00)/g)
      .map(part => {
        if (part.startsWith('\x00TEX:') && part.endsWith('\x00')) {
          return tex(part.slice(5, -1), false);
        }
        return esc(part);
      }).join('');
  }

  /**
   * 渲染 LaTeX 数学公式（基于本地自托管 KaTeX，未加载时安全降级）
   */
  function tex(expr, displayMode = false) {
    if (window.katex && typeof window.katex.renderToString === 'function') {
      return window.katex.renderToString(expr, {
        displayMode: Boolean(displayMode),
        throwOnError: false,
        strict: false
      });
    }
    return `<code>${esc(expr)}</code>`;
  }

  window.LLM_KIT = { initLesson, mountSidebar, getLessonState, readStore, tex, rich, initGlossary, decorateTerms, GLOSSARY };
})();
