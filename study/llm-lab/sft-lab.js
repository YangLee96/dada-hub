// ===== 大模型基础 · 第 08 课（SFT 指令微调与 Loss Mask -100） =====
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tex = (expr, display = false) => window.LLM_KIT && window.LLM_KIT.tex ? window.LLM_KIT.tex(expr, display) : `<code>${esc(expr)}</code>`;

  // ==========================================================
  // 视图 8a：聊天暗号外壳（本机 Qwen2.5-0.5B 真实实测）
  // ==========================================================
  const TPL_CASES = {
    bare: {
      inBadge: '7 字裸文本（无外壳）',
      inText: '中国的首都是？',
      outBadge: '跑偏：顺手出 ABCD 考卷',
      outCls: 'badge-warn-txt',
      outText: '____\nA. 北京\nB. 上海\nC. 深圳\nD. 广',
      note: '没有聊天暗号，哪怕已经训好的 Qwen2.5-0.5B 也以为你在出地理试卷，顺着接龙续写 ABCD 选项。'
    },
    chat: {
      inBadge: '后台自动包裹 33 个暗号词',
      inText:
        '<|im_start|>system\nYou are Qwen, created by Alibaba Cloud. You are a helpful assistant.<|im_end|>\n' +
        '<|im_start|>user\n中国的首都是？<|im_end|>\n' +
        '<|im_start|>assistant\n',
      outBadge: '乖乖答题 + 自动吐 <|im_end|> 闭嘴',
      outCls: 'norm-ok-badge',
      outText: '中国的首都是北京。<|im_end|>\n  └─ 末尾 Token ID = 151645，软件收到立刻停止输出！',
      note: '后台把提问和 <|im_start|>assistant 一起喂进去，触发 SFT 肌肉记忆：老实答完并吐闭嘴符停机。'
    }
  };
  let curTMode = 'bare';

  function renderTpl() {
    const c = TPL_CASES[curTMode];
    $('tplInBadge').textContent = c.inBadge;
    $('tplInBox').textContent = c.inText;
    $('tplOutBadge').textContent = c.outBadge;
    $('tplOutBadge').className = 'card-sub ' + c.outCls;
    $('tplOutBox').textContent = c.outText;
    $('tplNote').textContent = c.note;
  }

  document.querySelectorAll('[data-tmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-tmode]').forEach(x => x.classList.toggle('on', x === btn));
      curTMode = btn.dataset.tmode;
      renderTpl();
    });
  });

  // ==========================================================
  // 视图 8b：Loss Mask (-100) 评分表交互
  // ==========================================================
  const MASK_TOKS = [
    { txt: '<|im_start|>user', role: 'prompt' },
    { txt: '中国的', role: 'prompt' },
    { txt: '首', role: 'prompt' },
    { txt: '都是', role: 'prompt' },
    { txt: '？', role: 'prompt' },
    { txt: '<|im_end|>', role: 'prompt' },
    { txt: '<|im_start|>assistant', role: 'prompt' },
    { txt: '北京', role: 'ans' },
    { txt: '。', role: 'ans' },
    { txt: '<|im_end|>', role: 'eos' }
  ];
  let curMMode = 'good';

  function renderMask() {
    let scored = 0;
    const html = MASK_TOKS.map(item => {
      let active = false;
      if (curMMode === 'good') active = item.role === 'ans' || item.role === 'eos';
      else if (curMMode === 'nomask') active = true;
      else active = item.role === 'ans';
      if (active) scored++;
      const cls = active ? (item.role === 'eos' ? 'mk-tok is-eos' : 'mk-tok is-on') : 'mk-tok is-off';
      const lbl = active ? (item.role === 'eos' ? '算分 (EOS)' : '算分 ✔') : '-100 忽略';
      return `<div class="${cls}"><b>${esc(item.txt)}</b><span>${lbl}</span></div>`;
    }).join('');
    $('maskTokens').innerHTML = html;
    $('maskStatBadge').textContent = `计分：${scored} / ${MASK_TOKS.length} 词`;

    const notes = {
      good: '完美配置：前面 7 个词照常输入给模型看，只在评分表里标 -100；模型专注学「答北京 + 吐 <|im_end|> 闭嘴」。',
      nomask: '常见错误：强迫模型去猜“用户接下来想问什么”，既浪费宝贵容量去背提问，又容易学会自问自答。',
      noeos: '致命 Bug：漏掉了 <|im_end|>！闭嘴暗号梯度为 0，模型答完「北京。」后根本不知道该停下来。'
    };
    $('maskNote').textContent = notes[curMMode];

    const denom = scored;
    $('sftFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① Masked Cross-Entropy（SFT 掩码损失）</span>
        <div class="f-eq">${tex('\\mathcal{L}_{\\text{SFT}} = -\\frac{1}{\\sum m_t}\\sum_{t} m_t \\cdot \\ln P_\\theta(x_{t+1} \\mid x_{\\le t})', true)}</div>
        <div class="f-live">${tex(`\\text{当前有效计分词数 } \\sum m_t = \\textcolor{${curMMode === 'good' ? '#30d158' : '#ffd60a'}}{${denom}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② PyTorch 忽略掩码规则</span>
        <div class="f-eq">${tex('m_t = \\begin{cases} 0 & \\text{label}_t = -100\\;(\\text{提问区}) \\\\ 1 & \\text{label}_t \\ne -100\\;(\\text{答案 + EOS}) \\end{cases}', true)}</div>
        <div class="f-live">${tex('\\text{F.cross\\_entropy(..., ignore\\_index = -100)}', true)}</div>
      </div>` +
      `<div class="f-legend">
        <span class="f-leg-item">${tex('m_t')} 掩码开关（0=只看不扣分，1=计入梯度）</span>
        <span class="f-leg-item"><b>EOS</b>：End of Sequence（Qwen2.5 为 <code>&lt;|im_end|&gt;</code>，ID=151645）</span>
      </div>`;
  }

  document.querySelectorAll('[data-mmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-mmode]').forEach(x => x.classList.toggle('on', x === btn));
      curMMode = btn.dataset.mmode;
      renderMask();
    });
  });

  // ==========================================================
  // 视图 8c：EOS 闭嘴符陷阱动态对比
  // ==========================================================
  const GOOD_SEQ = ['中国', '的首都是', '北京', '。', '<|im_end|>'];
  const BAD_SEQ = ['中国', '的首都是', '北京', '。', '\nuser: 法国的首都是？', '\nassistant: 巴黎。', '\nuser: 日本的首都是？', '\nassistant: 东京… (直到撞 max_tokens 才被强切!)'];
  let eosStep = BAD_SEQ.length;
  let eosTimer = null;

  function stopEos() {
    if (eosTimer) { clearInterval(eosTimer); eosTimer = null; }
    $('eosPlayBtn').textContent = '▶ 对比生成过程';
  }

  function renderEos() {
    const gPart = GOOD_SEQ.slice(0, Math.min(eosStep, GOOD_SEQ.length));
    const bPart = BAD_SEQ.slice(0, Math.min(eosStep, BAD_SEQ.length));
    const gDone = gPart.includes('<|im_end|>');
    $('eosGoodSt').textContent = gDone ? '第 5 步收到 EOS 自动停机' : `生成中 (${gPart.length} 步)`;
    $('eosBadSt').textContent = eosStep >= BAD_SEQ.length ? '撞 max_tokens 强制截断' : `停不下来 (${bPart.length} 步)`;
    $('eosGoodOut').innerHTML =
      `<div class="pt-term-prompt"><span class="pt-tag-in">Prompt</span>中国的首都是？</div>` +
      `<div class="pt-term-out"><span class="pt-tag-out">Output</span><span>${esc(gPart.join(''))}</span></div>` +
      `<div class="pt-term-note">${gDone ? '吐出 <|im_end|> 后立刻优雅收工，省时省算力。' : '逐词生成中…'}</div>`;
    $('eosBadOut').innerHTML =
      `<div class="pt-term-prompt"><span class="pt-tag-in">Prompt</span>中国的首都是？</div>` +
      `<div class="pt-term-out"><span class="pt-tag-out" style="background:rgba(255,55,95,.2);color:#ff6b86">失控</span><span style="white-space:pre-wrap">${esc(bPart.join(''))}</span></div>` +
      `<div class="pt-term-note">因为训练时误屏蔽了 EOS，答完「北京。」不会停，自己扮演起 user 无限自问自答。</div>`;
  }

  $('eosPlayBtn').addEventListener('click', () => {
    if (eosTimer) { stopEos(); return; }
    eosStep = 1;
    renderEos();
    $('eosPlayBtn').textContent = '⏸ 暂停';
    eosTimer = setInterval(() => {
      if (eosStep >= BAD_SEQ.length) { stopEos(); return; }
      eosStep++;
      renderEos();
    }, 520);
  });
  $('eosResetBtn').addEventListener('click', () => { stopEos(); eosStep = 1; renderEos(); });

  renderTpl();
  renderMask();
  renderEos();

  if (window.LLM_KIT) {
    const colabBase = 'https://colab.research.google.com/github/YangLee96/dada-hub/blob/main/study/llm-lab/notebooks/';
    window.LLM_KIT.initLesson({
      id: 'sft',
      subTabs: ['tpl', 'mask', 'eos'],
      onStageChange: stage => { if (stage !== 'demo') stopEos(); },
      colabUrl: colabBase + '01_sft_loss_mask.ipynb',
      nextLesson: { href: '09-dpo.html', label: '下一课：09 DPO 直接偏好优化 →' },
      cells: [
        {
          title: '用例 1 · 构造 SFT labels（-100 掩码位置）',
          hint: '输入 prompt 长度 6，总序列长度 10（末尾为 EOS 151645），对比正确构造与忘留 EOS',
          modes: [
            {
              label: '[-100]*6 + full[6:]（正确）',
              codeHtml:
                'full   = [1, 2, 3, 4, 5, 6, 100, 101, 102, 151645]\n' +
                '<mark class="hl-ok">labels = [-100]*6 + full[6:]</mark>\n' +
                'assert labels[:6] == [-100]*6 and labels[-1] == 151645',
              run: () => ({
                pass: true,
                stdout: 'labels = [-100, -100, -100, -100, -100, -100, 100, 101, 102, 151645]\n计分 4 词（含末尾 EOS=151645），断言通过！',
                explain: '前 6 格提问照常留在 input_ids 里供注意力读取，只在 labels 里标 -100，答案与闭嘴符全参与梯度。'
              })
            },
            {
              label: '误把末尾 EOS 也标 -100（踩坑）',
              codeHtml:
                'full   = [1, 2, 3, 4, 5, 6, 100, 101, 102, 151645]\n' +
                '<mark class="hl-err">labels = [-100]*6 + full[6:-1] + [-100]</mark>\n' +
                'assert labels[-1] == 151645',
              run: () => ({
                pass: false,
                stdout: 'labels[-1] = -100\nAssertionError: 闭嘴符 EOS 被屏蔽，梯度=0，上线推理将停不下来！',
                explain: '工程中最常见的新手坑之一：把 pad_token 和 eos_token 共用同一 ID 时，按 pad 屏蔽不小心把真实 EOS 也屏蔽掉了！'
              })
            }
          ]
        },
        {
          title: '用例 2 · Shift-by-1 错位后还剩几个有效词？',
          hint: '检查模型最后一个提问词 assistant 恰好负责预测答案第 1 个词的索引对齐',
          modes: [
            {
              label: 'shift_labels = labels[1:]（正确）',
              codeHtml:
                'inputs = ["user", "首都?", "asst", "北京", "EOS"]\n' +
                'labels = [-100,   -100,   -100,  68990, 151645]\n' +
                '<mark class="hl-ok">pairs  = list(zip(inputs[:-1], labels[1:]))</mark>',
              run: () => ({
                pass: true,
                stdout: '("user" -> -100), ("首都?" -> -100), ("asst" -> 68990 ✔), ("北京" -> 151645 ✔)\n恰好从 "asst" 位置开始预测 "北京"，分毫不差！',
                explain: '错开 1 格后，"assistant" 那个位置的 logits 刚好对应预测答案第 1 个字 "北京"。'
              })
            },
            {
              label: '多屏蔽 1 格（答案首字丢失）',
              codeHtml:
                'labels = [-100, -100, -100, <mark class="hl-err">-100</mark>, 151645]  # 边界算错 +1\n' +
                'assert labels[3] == 68990',
              run: () => ({
                pass: false,
                stdout: 'AssertionError: 答案第 1 个字 "北京" 被吃掉，模型看到 "asst" 没学会怎么开口！',
                explain: '切分边界差 1 格（off-by-one）会让模型丢掉回答首词的监督信号，导致开口吞字或乱码。'
              })
            }
          ]
        },
        {
          title: '用例 3 · pad_token == eos_token 经典生产踩坑',
          hint: 'Qwen/Llama 默认 pad_token_id == eos_token_id，批量补齐时若写 labels[labels == pad] = -100 会瞬间误杀真实 EOS！',
          modes: [
            {
              label: '只屏蔽第 1 个 EOS 之后的 pad（正确）',
              codeHtml:
                'seq = [68990, 151645, 151645, 151645]  # 1 个真 EOS + 2 个 pad\n' +
                '<mark class="hl-ok">keep_first_eos = [68990, 151645, -100, -100]</mark>',
              run: () => ({
                pass: true,
                stdout: '处理后 labels = [68990, 151645, -100, -100]\n保留第 1 个真 EOS（学会闭嘴），屏蔽后面 2 个填充 pad！',
                explain: '当 pad 与 eos 共用 ID 时，必须用 attention_mask 定位真实结尾，保住第一个 EOS、仅掩盖后续 pad。'
              })
            },
            {
              label: '粗暴 labels[labels == pad_id] = -100（全灭）',
              codeHtml:
                'seq = [68990, 151645, 151645, 151645]\n' +
                '<mark class="hl-err">labels = [-100 if x == 151645 else x for x in seq]</mark>',
              run: () => ({
                pass: false,
                stdout: '处理后 labels = [68990, -100, -100, -100]\nAssertionError: 真正的 EOS 也被一锅端清零了！',
                explain: '全行业无数微调脚本踩过的真实大坑：一句省事的全局替换直接把模型训成了不会闭嘴的话痨。'
              })
            }
          ]
        }
      ],
      quizzes: [
        {
          q: '为什么对着刚预训练完的基座模型直接输入「中国的首都是？」，它经常不直接回答而是顺着出 ABCD 选择题？',
          options: [
            '因为基座模型压根没背过中国的首都是北京',
            '因为基座模型本质是互联网接龙机器，没有聊天暗号外壳就以为你在续写试卷题库',
            '因为中文句子里不能出现中文问号'
          ],
          answer: 1,
          explain: '知识已经存在权重里了，只是缺少 SFT 训练出的「看到 <|im_start|>user…assistant 就进入答题模式」的条件反射。'
        },
        {
          q: 'SFT 训练里把提问部分的 labels 设为 $-100$，模型在前向计算时还能看到用户的提问吗？',
          options: [
            '能完整看到！input_ids 一个字没删，-100 只是让交叉熵 Loss 忽略提问区不扣分',
            '看不到，-100 会把提问从输入向量里直接清零删掉',
            '只能看到提问的最后一个字，前面的字都被遮住了'
          ],
          answer: 0,
          explain: '输入照常喂进去供注意力机制读懂题意，-100 涂黑的只是阅卷老师的评分表（不因为没猜中用户问什么而扣分）。'
        },
        {
          q: '如果粗心把助手回答末尾的结束符 EOS（<|im_end|>）也标成了 $-100$，训出来的模型会出现什么典型症状？',
          options: [
            '模型完全无法启动加载权重',
            '模型答完正确答案后不知道该停下，开始自问自答或废话连篇直到撞上 max_tokens',
            '模型的中文翻译能力反而会翻倍'
          ],
          answer: 1,
          explain: 'EOS 被屏蔽后梯度恒为 0，模型永远学不会在说完答案后吐出停止信号。'
        },
        {
          q: '为什么很多开源模型在批量 SFT 写 labels[labels == pad_token_id] = -100 会触发严重 Bug？',
          options: [
            '因为 PyTorch 不允许数组里出现负数 -100',
            '因为很多词表把 pad_token 和 eos_token 设成了同一个 ID，一刀切会把句尾真正的 EOS 一并误杀',
            '因为 pad_token 必须全部参与计算梯度才能收敛'
          ],
          answer: 1,
          explain: '必须按真实有效长度只保留第 1 个 EOS，仅将后续补齐用的 pad 位置标为 -100。'
        },
        {
          q: 'SFT 用的损失函数公式与第 3 课预训练的公式有什么本质区别？',
          options: [
            '完全是同一个交叉熵公式 $-\\ln P_\\theta(x_{t+1}\\mid x_{\\le t})$，只换了对话格式数据并加了掩码 $m_t$',
            'SFT 彻底放弃了交叉熵，改用均方误差 MSE 训练',
            'SFT 需要同时在显存里放 4 个大模型互相对抗'
          ],
          answer: 0,
          explain: 'SFT 没有发明新数学目标，只是用高质量问答数据 + Loss Mask 重塑模型的回答习惯。'
        },
        {
          q: 'SFT 已经很强了，为什么后面还需要 DPO 和 GRPO？',
          options: [
            '因为 SFT 训完的模型最多只能输出 10 个汉字',
            'SFT 只有「拉高标准范文」的正推力，缺乏「明确按低坏回答」的负反馈，也受限于人类示范上限',
            '因为 SFT 会把模型原有的全部预训练知识清零'
          ],
          answer: 1,
          explain: 'SFT 负责教“规矩和格式”，DPO 引入好坏对比教“品味与红线”，GRPO 靠自主刷题突破人类示范上限。'
        }
      ]
    });

    if (window.LLM_KIT.initGlossary) {
      window.LLM_KIT.initGlossary([
        'SFT', 'Chat Template', 'Loss Mask', 'EOS', 'Cross-Entropy', 'Token', 'Padding', 'DPO', 'GRPO'
      ], 'glossaryHost');
    }
  }
})();
