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

  function mountLessonNav(navInfo) {
    const prevLive = (navInfo.prev && navInfo.prev.status === 'live' && navInfo.prev.href) ? navInfo.prev : null;
    const nextLive = (navInfo.next && navInfo.next.status === 'live' && navInfo.next.href) ? navInfo.next : null;

    // 1. 顶部吸顶栏（.snav）注入紧凑「上一课 / 下一课」快捷切换（Demo / Colab / Quiz 全阶段可见）
    const snav = document.querySelector('.snav');
    const snavWrap = snav && snav.querySelector('.wrap');
    const snavBack = snavWrap && snavWrap.querySelector('.snav-back');
    if (snav && snavWrap && snavBack && (prevLive || nextLive) && !snavWrap.querySelector('.snav-jump')) {
      const jump = document.createElement('div');
      jump.className = 'snav-jump';
      jump.setAttribute('role', 'group');
      jump.setAttribute('aria-label', '相邻课程');
      const items = [];
      if (prevLive) {
        const name = prevLive.short || prevLive.title;
        items.push(`<a class="snav-jbtn is-prev" href="${esc(prevLive.href)}" title="上一课：${esc(prevLive.no)} ${esc(prevLive.title)}"><span class="sr-only">上一课：</span><span aria-hidden="true">‹</span><span>${esc(prevLive.no)}</span><span class="snav-jname"> ${esc(name)}</span></a>`);
      }
      if (nextLive) {
        const name = nextLive.short || nextLive.title;
        items.push(`<a class="snav-jbtn is-next" href="${esc(nextLive.href)}" title="下一课：${esc(nextLive.no)} ${esc(nextLive.title)}"><span class="sr-only">下一课：</span><span>${esc(nextLive.no)}</span><span class="snav-jname"> ${esc(name)}</span><span aria-hidden="true">›</span></a>`);
      }
      jump.innerHTML = items.join('');
      snavBack.insertAdjacentElement('afterend', jump);
      snav.classList.add('snav-has-jump');
    }

    // 2. 正文底部持久翻页栏（位于 #glossaryHost 之前，跨 Demo / Colab / Quiz 始终可见）
    const main = document.querySelector('main');
    if (main && !main.querySelector('.lesson-pager') && (navInfo.cur || prevLive || nextLive)) {
      const prevHtml = prevLive
        ? `<a class="lp-card lp-prev" href="${esc(prevLive.href)}"><span class="lp-meta"><span aria-hidden="true">‹ </span>上一课 · ${esc(prevLive.no)}</span><strong class="lp-title">${esc(prevLive.title)}</strong></a>`
        : `<a class="lp-card lp-prev lp-home" href="./"><span class="lp-meta"><span aria-hidden="true">‹ </span>返回目录</span><strong class="lp-title">大模型基础 · 全部课程</strong></a>`;

      let nextHtml;
      if (nextLive) {
        const labelMeta = nextLive.no ? `下一课 · ${esc(nextLive.no)}` : '下一课';
        nextHtml = `<a class="lp-card lp-next" href="${esc(nextLive.href)}"><span class="lp-meta">${labelMeta}<span aria-hidden="true"> ›</span></span><strong class="lp-title">${esc(nextLive.title)}</strong></a>`;
      } else if (navInfo.next) {
        const partHash = navInfo.next.partId ? `#${esc(navInfo.next.partId)}` : '';
        nextHtml = `<a class="lp-card lp-next is-plan" href="./${partHash}"><span class="lp-meta">下一课 · ${esc(navInfo.next.no)}（规划中）· 查看目录<span aria-hidden="true"> ›</span></span><strong class="lp-title">${esc(navInfo.next.title)}</strong></a>`;
      } else {
        nextHtml = `<a class="lp-card lp-next lp-home" href="./"><span class="lp-meta">已到最后一课 · 返回目录<span aria-hidden="true"> ›</span></span><strong class="lp-title">大模型基础 · 全部课程</strong></a>`;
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

    const navInfo = resolveLessonNav(cfg.id, cfg.nextLesson);
    const { nextLive } = mountLessonNav(navInfo);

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

    // 底部步骤跳转按钮
    document.querySelectorAll('[data-goto-stage]').forEach(btn => {
      btn.addEventListener('click', () => {
        switchStage(btn.dataset.gotoStage, true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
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
            <span class="lab-lesson-tag">下方 Cell 可在浏览器直接试跑</span>
          </div>
          <div class="lab-ctrl">
            ${colabHtml}
            <button type="button" class="lab-btn" data-goto-stage="quiz">Quiz →</button>
          </div>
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
              <div class="nb-out" aria-live="polite"><span class="nb-placeholder">点击「▶ Run」查看输出与断言结果</span></div>
            </article>
          `).join('')}
        </div>`;

      // 绑定新渲染的「去自测」按钮
      labHost.querySelectorAll('[data-goto-stage]').forEach(btn => {
        btn.addEventListener('click', () => {
          switchStage(btn.dataset.gotoStage, true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      });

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
      const nextBtnHtml = nextLive
        ? `<a class="lab-btn" href="${esc(nextLive.href)}">下一课：${esc(nextLive.no ? `${nextLive.no} ${nextLive.short || nextLive.title}` : nextLive.title)} →</a>`
        : (cfg.nextLesson
          ? `<a class="lab-btn" href="${esc(cfg.nextLesson.href)}">${esc(cfg.nextLesson.label)}</a>`
          : '<a class="lab-btn" href="./">返回目录 ‹</a>');
      box.innerHTML = `
        <div class="chk-left">
          <div class="chk-pills">
            <span class="chk-pill${st.demo ? ' on' : ''}">${st.demo ? '✓' : '○'} Demo</span>
            <span class="chk-pill${st.lab ? ' on' : ''}">${st.lab ? '✓' : '○'} Colab</span>
            <span class="chk-pill${st.quiz ? ' on' : ''}">${st.quiz ? '✓' : '○'} Quiz</span>
          </div>
          <span class="chk-note">完成记录保存在当前浏览器本地。</span>
        </div>
        <div class="chk-actions">
          <button type="button" class="lab-btn ${done ? 'btn-done' : 'primary'}" id="toggleDoneBtn">
            ${done ? '已完成（点击取消）' : '标记完成'}
          </button>
          ${nextBtnHtml}
        </div>`;

      const doneBtn = document.getElementById('toggleDoneBtn');
      if (doneBtn) {
        doneBtn.addEventListener('click', () => {
          st = patchLessonState(cfg.id, { done: !st.done });
          renderCheckCard();
        });
      }
    }

    if (quizHost && Array.isArray(cfg.quizzes)) {
      const letters = ['A', 'B', 'C', 'D'];
      quizHost.innerHTML = `
        <header class="lab-head">
          <div class="lab-title-row">
            <h1><span class="grad">Quiz</span></h1>
            <span class="lab-lesson-tag" id="quizScoreTag">0 / ${cfg.quizzes.length}</span>
          </div>
          <button type="button" class="lab-btn" data-goto-stage="lab">‹ Colab</button>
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

      quizHost.querySelectorAll('[data-goto-stage]').forEach(btn => {
        btn.addEventListener('click', () => {
          switchStage(btn.dataset.gotoStage, true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      });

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
    'PPL': { full: 'Perplexity', zh: '困惑度', desc: '等于 e^Loss，物理含义是模型平均在几个候选词之间犹豫不决（1.0 代表完全笃定）。' }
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

  window.LLM_KIT = { initLesson, getLessonState, readStore, tex, rich, initGlossary, decorateTerms, GLOSSARY };
})();
