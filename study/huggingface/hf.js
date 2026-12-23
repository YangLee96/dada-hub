// ===== Hugging Face 学习页：动图切换、一键复制、交互式命令生成、子导航联动 =====
(function () {
  const $ = id => document.getElementById(id);

  // ---------- 1. 动图速看切换 ----------
  const gifTabs = $('gifTabs');
  const gifImg = $('gifImg');
  const gifDesc = $('gifDesc');
  const gifDl = $('gifDl');
  if (gifTabs && gifImg) {
    gifTabs.addEventListener('click', e => {
      const btn = e.target.closest('button[data-src]');
      if (!btn) return;
      gifTabs.querySelectorAll('button').forEach(b => {
        const on = b === btn;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
      });
      gifImg.src = btn.dataset.src;
      gifImg.alt = btn.dataset.alt || '';
      if (gifDesc) gifDesc.textContent = btn.dataset.desc || '';
      if (gifDl) gifDl.href = btn.dataset.dl || btn.dataset.src;
    });
  }

  // ---------- 2. 一键复制 ----------
  function copyText(text, btn) {
    const done = () => {
      const old = btn.dataset.label || btn.textContent;
      btn.dataset.label = old;
      btn.textContent = '已复制';
      btn.classList.add('ok');
      clearTimeout(btn._t);
      btn._t = setTimeout(() => { btn.textContent = old; btn.classList.remove('ok'); }, 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, onDone) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); onDone(); } finally { ta.remove(); }
  }

  document.addEventListener('click', e => {
    const btn = e.target.closest('.hf-copy-btn');
    if (!btn) return;
    const target = $(btn.dataset.copy);
    if (target) copyText(target.textContent, btn);
  });

  // ---------- 3. 交互式命令 / 脚本生成器 ----------
  const state = { mode: 'download', task: 'text-generation' };
  const modeSeg = $('modeSeg');
  const selPreset = $('selPreset');
  const selRepoType = $('selRepoType');
  const inpRepo = $('inpRepo');
  const inpDir = $('inpDir');
  const inpInclude = $('inpInclude');
  const chkMirror = $('chkMirror');
  const chkAuth = $('chkAuth');
  const chkLocal = $('chkLocal');
  const chkLocalWrap = $('chkLocalWrap');
  const localDirField = $('localDirField');
  const filterField = $('filterField');
  const genLang = $('genLang');
  const genCode = $('genCode');

  const safeRepo = () => (inpRepo.value || '').trim().replace(/[^a-zA-Z0-9._/-]/g, '') || 'Qwen/Qwen3-0.6B';
  const safeDir = () => (inpDir.value || '').trim().replace(/["'`$\\;]/g, '') || './models/demo';
  const safeGlob = () => (inpInclude.value || '').trim().replace(/["'`$\\;]/g, '');

  function buildDownload() {
    const repo = safeRepo();
    const type = selRepoType.value;
    const dir = safeDir();
    const inc = safeGlob();
    const lines = [];

    if (chkMirror.checked) {
      lines.push('# 如直连较慢，可先指定国内镜像端点', 'export HF_ENDPOINT="https://hf-mirror.com"', '');
    }
    if (chkAuth.checked) {
      lines.push('# 受限仓库（Gated）需先登录（请使用 Read 权限 Token）', 'hf auth login', '');
    }

    const parts = [`hf download ${repo}`];
    if (type !== 'model') parts.push(`--repo-type ${type}`);
    if (inc) parts.push(`--include "${inc}"`);
    if (chkLocal.checked) parts.push(`--local-dir "${dir}"`);

    lines.push('# 下载到本地', parts.join(' \\\n  '));
    return { lang: 'Shell · hf download', code: lines.join('\n') };
  }

  function buildPython() {
    const repo = safeRepo();
    const type = selRepoType.value;
    const lines = [];

    if (chkMirror.checked) {
      lines.push('import os', 'os.environ["HF_ENDPOINT"] = "https://hf-mirror.com"', '');
    }

    if (type === 'dataset') {
      lines.push(
        'from datasets import load_dataset',
        '',
        `# 加载数据集并查看第 1 条样本`,
        `ds = load_dataset("${repo}", split="train[:5]")`,
        'print(ds[0])'
      );
      return { lang: 'run_dataset.py · Python', code: lines.join('\n') };
    }

    lines.push('from transformers import pipeline', '');
    if (chkAuth.checked) {
      lines.push('# 运行前请先在终端执行 hf auth login 完成认证', '');
    }
    if (state.task === 'automatic-speech-recognition') {
      lines.push(
        `asr = pipeline("automatic-speech-recognition", model="${repo}")`,
        'result = asr("sample.wav")',
        'print(result["text"])'
      );
    } else if (state.task === 'feature-extraction') {
      lines.push(
        `embed = pipeline("feature-extraction", model="${repo}")`,
        'vec = embed("Hugging Face 开源模型社区")',
        'print("向量维度:", len(vec[0][0]))'
      );
    } else {
      lines.push(
        `pipe = pipeline("text-generation", model="${repo}")`,
        'out = pipe("用两句话解释什么是开源模型：", max_new_tokens=80)',
        'print(out[0]["generated_text"])'
      );
    }
    return { lang: 'run_model.py · Python', code: lines.join('\n') };
  }

  function buildUpload() {
    const repo = safeRepo();
    const type = selRepoType.value;
    const dir = safeDir();
    const lines = [
      '# 1. 登录具备 Write 权限的账号令牌（切勿将 Token 写入脚本）',
      'hf auth login',
      ''
    ];
    if (chkMirror.checked) {
      lines.push('export HF_ENDPOINT="https://hf-mirror.com"', '');
    }
    const parts = [`hf upload ${repo} "${dir}" .`];
    if (type !== 'model') parts.push(`--repo-type ${type}`);
    lines.push('# 2. 将本地文件夹推送到对应仓库', parts.join(' \\\n  '));
    return { lang: 'Shell · hf upload', code: lines.join('\n') };
  }

  function renderCode() {
    const isDl = state.mode === 'download';
    const isPy = state.mode === 'python';
    filterField.hidden = !isDl;
    chkLocalWrap.hidden = !isDl;
    localDirField.hidden = isPy;

    const out = isDl ? buildDownload() : (isPy ? buildPython() : buildUpload());
    genLang.textContent = out.lang;
    genCode.textContent = out.code;
  }

  if (modeSeg) {
    modeSeg.addEventListener('click', e => {
      const btn = e.target.closest('button[data-mode]');
      if (!btn) return;
      state.mode = btn.dataset.mode;
      modeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn));
      renderCode();
    });

    selPreset.addEventListener('change', () => {
      const [repo, type, task] = selPreset.value.split('|');
      inpRepo.value = repo;
      selRepoType.value = type;
      state.task = task;
      const slug = repo.split('/').pop().toLowerCase();
      inpDir.value = (type === 'dataset' ? './datasets/' : './models/') + slug;
      renderCode();
    });

    [selRepoType, inpRepo, inpDir, inpInclude, chkMirror, chkAuth, chkLocal].forEach(el => {
      el.addEventListener('change', renderCode);
      if (el.tagName === 'INPUT' && el.type === 'text') el.addEventListener('input', renderCode);
    });
    renderCode();
  }

  // ---------- 4. 子导航随滚动高亮 ----------
  const subnav = $('subnav');
  if (subnav && 'IntersectionObserver' in window) {
    const links = [...subnav.querySelectorAll('a[href^="#"]')];
    const map = new Map(links.map(a => [a.getAttribute('href').slice(1), a]));
    const sections = [...map.keys()].map(id => $(id)).filter(Boolean);
    const setOn = id => {
      links.forEach(a => a.classList.toggle('on', a === map.get(id)));
    };
    const io = new IntersectionObserver(entries => {
      const hit = entries.find(e => e.isIntersecting);
      if (hit) setOn(hit.target.id);
    }, { rootMargin: '-22% 0px -65% 0px', threshold: 0 });
    sections.forEach(sec => io.observe(sec));
  }
})();
