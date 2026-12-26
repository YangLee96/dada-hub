// ===== 大模型基础课 · 置顶全貌活图引擎 + 课程总览页渲染 =====
(function () {
  // 兼容旧链接：直接访问旧锚点时无缝跳至第 1 课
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

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ==========================================================
  // 1. 置顶交互全貌活图（8 步完整走完 1 轮前向 + 自回归回环）
  // ==========================================================
  const PIPE_STEPS = [
    {
      node: 0, sub: -1, layer: '重复 × 24 层', gen: '今天天气',
      title: '第 1 站 · BPE 分词（把文字压成数字编号）',
      io: '"今天天气"  →  [1006, 4218]',
      desc: '模型不认识汉字，先按词表把文字切成整数 ID。此时每个编号只是门牌号，还没有任何语义。',
      cta: { text: '打开 01 BPE Demo ›', href: '01-bpe.html' }
    },
    {
      node: 1, sub: -1, layer: '重复 × 24 层', gen: '今天天气',
      title: '第 2 站 · 词嵌入查表（每个 ID 领一条特征向量）',
      io: '[1006, 4218]  →  矩阵 [2 个词, 896 维浮点数]',
      desc: '用每个编号去查词嵌入表，领到一条 896 维向量。接下来无论经过多少层，张量形状都保持 [2, 896]。',
      cta: null
    },
    {
      node: 2, sub: 0, layer: '第 1 / 24 层', gen: '今天天气',
      title: '第 3 站 · 单层 ① RMSNorm（进门先稳住数值幅度）',
      io: '[2, 896]  →  按均方根缩放，使幅度稳定在 ~1.0',
      desc: '连乘 24 层很容易数值爆炸或消失，进注意力前先统一量纲，保证训练与推理数值稳定。',
      cta: { text: '打开 RMSNorm Demo ›', href: '02-attention.html#norm' }
    },
    {
      node: 2, sub: 1, layer: '第 1 / 24 层', gen: '今天天气',
      title: '第 3 站 · 单层 ② RoPE + GQA 注意力 + 残差相加',
      io: '算出 Q/K/V → RoPE 旋转注入位置 → 「天气」回头吸收「今天」的信息 → 加回原向量',
      desc: '全模型唯一让「词与词互相交流」的地方：每个词只能回头看前面（因果遮罩），并把结果加回主干。',
      cta: { text: '打开 RoPE / GQA Demo ›', href: '02-attention.html#gqa' }
    },
    {
      node: 2, sub: 2, layer: '第 1 / 24 层', gen: '今天天气',
      title: '第 3 站 · 单层 ③ 二次 RMSNorm（进思考层前再稳幅）',
      io: '[2, 896]  →  再次把幅度拉齐到 ~1.0',
      desc: '词与词串完门并加上残差后，重新整理幅度，准备送进每个词独立的思考网络。',
      cta: null
    },
    {
      node: 2, sub: 3, layer: 'Layer 1 → 24 循环', gen: '今天天气',
      title: '第 3 站 · 单层 ④ SwiGLU 思考 + 串联重复 24 遍！',
      io: '896 → 升维 4864 门控提取知识 → 降回 896 → 重复 24 层（每层独立权重）',
      desc: '注意力管「看上下文」，SwiGLU 管「调脑中知识」。同一套 4 小步首尾串联跑完 24 层，语义逐层变深。',
      cta: null
    },
    {
      node: 3, sub: -1, layer: '24 层完成', gen: '今天天气',
      title: '第 4 站 · Final Norm + 词表打分（LM Head + Softmax）',
      io: '取最后一个词的 896 维向量  →  给词表全部 151,936 个候选词算概率',
      desc: '最后一个词已经吸收了整句话的全部信息，拿它与词表矩阵相乘：算出 "真" 62%、"很" 21%、"不" 9%…',
      cta: null
    },
    {
      node: 4, sub: -1, layer: '↺ 下一轮', gen: '今天天气 → 真',
      title: '第 5 站 · 采样吐出 1 个词 + 回环续写（KV Cache 加速）',
      io: '输出 "真" → 拼成 "今天天气真" 喂回第 1 站 → 再跑一圈吐出 "好"… 直到结束符 EOS',
      desc: '大模型写一整篇文章，本质就是把上面 1~5 站循环几十上百次；推理时把历史 K/V 缓存起来就不用重算旧词。',
      cta: null
    }
  ];

  let pipeIdx = 0;
  let pipePlaying = false;
  let pipeTimer = null;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function renderPipe() {
    const s = PIPE_STEPS[pipeIdx];
    document.querySelectorAll('[data-pnode]').forEach(el => {
      el.classList.toggle('active', Number(el.dataset.pnode) === s.node);
    });
    for (let k = 0; k < 4; k++) {
      const el = document.getElementById('psub' + k);
      if (el) el.classList.toggle('lit', k === s.sub);
    }
    const lp = document.getElementById('pipeLayerPill');
    if (lp) lp.textContent = s.layer;
    const gt = document.getElementById('pipeGenText');
    if (gt) gt.textContent = s.gen;

    const detail = document.getElementById('pipeDetail');
    if (detail) {
      const ctaHtml = s.cta ? `<a class="pipe-cta" href="${esc(s.cta.href)}">${esc(s.cta.text)}</a>` : '';
      detail.innerHTML = `
        <div class="pipe-detail-top">
          <strong>${esc(s.title)}</strong>
          <span class="pipe-step-num">步骤 ${pipeIdx + 1} / ${PIPE_STEPS.length}</span>
        </div>
        <div class="pipe-detail-io">${esc(s.io)}</div>
        <div class="pipe-detail-bot">
          <span>${esc(s.desc)}</span>
          ${ctaHtml}
        </div>`;
      if (window.LLM_KIT && window.LLM_KIT.decorateTerms) window.LLM_KIT.decorateTerms(detail);
    }
  }

  function startPipe() {
    if (pipeTimer) clearInterval(pipeTimer);
    pipePlaying = true;
    const btn = document.getElementById('pipeToggle');
    if (btn) btn.textContent = '暂停';
    pipeTimer = setInterval(() => {
      pipeIdx = (pipeIdx + 1) % PIPE_STEPS.length;
      renderPipe();
    }, 2400);
  }

  function stopPipe() {
    if (pipeTimer) { clearInterval(pipeTimer); pipeTimer = null; }
    pipePlaying = false;
    const btn = document.getElementById('pipeToggle');
    if (btn) btn.textContent = '播放';
  }

  const toggleBtn = document.getElementById('pipeToggle');
  if (toggleBtn) toggleBtn.addEventListener('click', () => (pipePlaying ? stopPipe() : startPipe()));
  const nextBtn = document.getElementById('pipeNext');
  if (nextBtn) nextBtn.addEventListener('click', () => { stopPipe(); pipeIdx = (pipeIdx + 1) % PIPE_STEPS.length; renderPipe(); });

  document.querySelectorAll('[data-pnode]').forEach(el => {
    el.addEventListener('click', () => {
      stopPipe();
      const targetNode = Number(el.dataset.pnode);
      // 如果当前就在第 3 站（4 个微步骤），再次点击在 4 个微步骤间顺次切换
      if (targetNode === 2 && PIPE_STEPS[pipeIdx].node === 2) {
        const nextSub = pipeIdx + 1;
        pipeIdx = (nextSub < PIPE_STEPS.length && PIPE_STEPS[nextSub].node === 2) ? nextSub : 2;
      } else {
        const found = PIPE_STEPS.findIndex(x => x.node === targetNode);
        if (found >= 0) pipeIdx = found;
      }
      renderPipe();
    });
  });

  renderPipe();
  if (!reducedMotion) startPipe();
  else stopPipe();

  // ==========================================================
  // 2. 课程总览目录渲染
  // ==========================================================
  const data = window.LLM_LAB;
  const host = document.getElementById('courseParts');
  if (!data || !host) return;

  // 读取访客本地浏览器打卡进度（零服务端）
  let progress = {};
  try {
    const raw = localStorage.getItem('dada_llm_lab_progress_v1');
    if (raw) progress = JSON.parse(raw);
  } catch (_e) {}

  const allLessons = data.PARTS.flatMap(p => p.lessons);
  const liveCount = allLessons.filter(l => l.status === 'live').length;
  const doneCount = allLessons.filter(l => l.status === 'live' && progress[l.id] && progress[l.id].done).length;
  const statEl = document.getElementById('courseStats');
  if (statEl) {
    statEl.innerHTML = `<span>已上线 <b>${liveCount}</b> / ${allLessons.length}</span><span>已完成 <b>${doneCount}</b> / ${liveCount}</span>`;
  }

  function renderPart(part) {
    const cards = part.lessons.map(l => {
      const isLive = l.status === 'live';
      const isDone = isLive && progress[l.id] && progress[l.id].done;
      const tag = isDone ? 'tag-done' : (isLive ? 'tag-live' : 'tag-plan');
      const label = isDone ? '已完成' : (isLive ? '已上线' : '规划中');
      const body = `
        <div class="lesson-top">
          <span class="lesson-no">${esc(l.no)}</span>
          <span class="lesson-st ${tag}">${label}</span>
        </div>
        <h3>${esc(l.title)}</h3>
        <p>${esc(l.desc)}</p>
        <div class="lesson-views">${l.views.map(v => `<span>${esc(v)}</span>`).join('')}</div>
        ${isLive ? '<span class="lesson-go">Demo · Colab · Quiz ›</span>' : ''}`;
      return isLive
        ? `<a class="lesson-card is-live${isDone ? ' is-done' : ''}" href="${esc(l.href)}">${body}</a>`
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

  function renderCourses(filterPart) {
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
      renderCourses(target);
    });
  });

  renderCourses('all');
  if (window.LLM_KIT && window.LLM_KIT.initGlossary) {
    window.LLM_KIT.initGlossary([
      'Byte-Level BPE', 'UTF-8', 'Token', 'Embedding', 'Transformer',
      'RMSNorm', 'RoPE', 'GQA', 'Attn', 'MLP', 'SwiGLU', 'LM Head', 'Softmax',
      'Prefill', 'Decode', 'KV Cache', 'EOS', 'LoRA', 'INT8', 'INT4',
      'mmap', 'GEMV', 'SIMD', 'SFT', 'DPO', 'GRPO', 'KL', 'Critic'
    ], 'glossaryHost');
  }
})();
