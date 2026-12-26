// ===== 学习页分组渲染：将「基础知识」与「平台与工具」清晰分区 =====
(function () {
  const D = window.DADA;
  if (!D) return;
  const host = document.getElementById('studyGroups');
  if (!host) return;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const STATUS = { live: '已上线', wip: '进行中', planned: '规划中' };

  const GROUPS = [
    { key: 'basics', title: '基础知识', sub: 'Demo · Colab · 词表对比' },
    { key: 'tools', title: '平台与工具', sub: '端侧部署与开源社区' }
  ];

  const studyItems = D.ITEMS.filter(i => i.cat === 'study');

  function card(it) {
    const c = D.CATS[it.cat];
    return `<a class="item c-${c.color}" href="../${esc(it.href)}">
      ${it.cover ? `<div class="item-cover"><img src="../${esc(it.cover)}" alt="" loading="lazy"></div>` : ''}
      <div class="row"><span class="pill">${c.name}</span><span class="status ${it.status}">${STATUS[it.status]}</span></div>
      <h3>${esc(it.title)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</h3>
      <p>${esc(it.desc)}</p>
      <div class="tags">${it.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
    </a>`;
  }

  host.innerHTML = GROUPS.map(g => {
    const list = studyItems.filter(i => (i.section || 'basics') === g.key);
    if (!list.length) return '';
    return `<section class="study-sec">
      <div class="sec-h">
        <h2>${esc(g.title)}</h2>
        <span class="crumb">${esc(g.sub)}</span>
      </div>
      <div class="grid study-grid-2">${list.map(card).join('')}</div>
    </section>`;
  }).join('');
})();
