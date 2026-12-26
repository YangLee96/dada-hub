// ===== 大模型基础课 · 课程总览页渲染与旧锚点兼容跳转 =====
(function () {
  // 兼容旧链接：直接访问 #step / #order / #tradeoff 时无缝跳至第 1 课
  function checkLegacyHash() {
    const legacy = location.hash.replace('#', '');
    if (legacy === 'step' || legacy === 'order' || legacy === 'tradeoff') {
      location.replace('01-bpe.html#' + legacy);
      return true;
    }
    return false;
  }
  if (checkLegacyHash()) return;
  window.addEventListener('hashchange', checkLegacyHash);

  const data = window.LLM_LAB;
  const host = document.getElementById('courseParts');
  if (!data || !host) return;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const allLessons = data.PARTS.flatMap(p => p.lessons);
  const liveCount = allLessons.filter(l => l.status === 'live').length;

  const statEl = document.getElementById('courseStats');
  if (statEl) {
    statEl.innerHTML = `<span>已上线 <b>${liveCount}</b> / ${allLessons.length} 课</span><span>纯前端零代码可交互</span>`;
  }

  function renderPart(part) {
    const cards = part.lessons.map(l => {
      const isLive = l.status === 'live';
      const tag = isLive ? 'tag-live' : 'tag-plan';
      const label = isLive ? '已上线' : '待解锁';
      const body = `
        <div class="lesson-top">
          <span class="lesson-no">${esc(l.no)}</span>
          <span class="lesson-st ${tag}">${label}</span>
        </div>
        <h3>${esc(l.title)}</h3>
        <p>${esc(l.desc)}</p>
        <div class="lesson-views">${l.views.map(v => `<span>${esc(v)}</span>`).join('')}</div>
        ${isLive ? '<span class="lesson-go">进入互动实验 ›</span>' : ''}`;
      return isLive
        ? `<a class="lesson-card is-live" href="${esc(l.href)}">${body}</a>`
        : `<div class="lesson-card is-plan" aria-disabled="true">${body}</div>`;
    }).join('');

    return `<section class="part-sec" id="${esc(part.id)}">
      <div class="part-head">
        <span class="part-code">${esc(part.code)}</span>
        <h2>${esc(part.title)}</h2>
        <span class="part-sub">${esc(part.sub)}</span>
      </div>
      <div class="lesson-grid">${cards}</div>
    </section>`;
  }

  function render(filterPart) {
    const list = filterPart === 'all' ? data.PARTS : data.PARTS.filter(p => p.id === filterPart);
    host.innerHTML = list.map(renderPart).join('');
  }

  const navLinks = document.querySelectorAll('.snav-l [data-part]');
  navLinks.forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      const target = a.dataset.part;
      navLinks.forEach(x => {
        const on = x === a;
        x.classList.toggle('on', on);
        if (on) x.setAttribute('aria-current', 'page');
        else x.removeAttribute('aria-current');
      });
      render(target);
    });
  });

  render('all');
})();
