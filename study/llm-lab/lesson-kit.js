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

  function initLesson(cfg) {
    const stages = ['demo', 'lab', 'quiz'];
    const stagePanels = document.querySelectorAll('[data-stage]');
    const stageTabs = document.querySelectorAll('.snav-l [data-stage-tab]');
    const subTabs = document.querySelectorAll('[data-sub-tab]');
    const subPanels = document.querySelectorAll('[data-sub-panel]');
    const subMap = new Set(cfg.subTabs || []);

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
          ${cfg.nextLesson ? `<a class="lab-btn" href="${esc(cfg.nextLesson.href)}">${esc(cfg.nextLesson.label)}</a>` : '<a class="lab-btn" href="./">返回目录 ‹</a>'}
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

  window.LLM_KIT = { initLesson, getLessonState, readStore, tex, rich };
})();
