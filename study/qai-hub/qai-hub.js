// ===== Qualcomm AI Hub 学习页：一键复制、交互式脚本生成、子导航联动 =====
(function () {
  const $ = id => document.getElementById(id);

  // ---------- 0. 动图速看切换 ----------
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

  // ---------- 1. 一键复制 ----------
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
    const btn = e.target.closest('.qh-copy-btn');
    if (!btn) return;
    const target = $(btn.dataset.copy);
    if (target) copyText(target.textContent, btn);
  });

  // ---------- 2. 交互式脚本生成器 ----------
  const state = { mode: 'onnx' };
  const modeSeg = $('modeSeg');
  const selDevice = $('selDevice');
  const selRuntime = $('selRuntime');
  const inpName = $('inpName');
  const inpShape = $('inpShape');
  const selModel = $('selModel');
  const selCliPrec = $('selCliPrec');
  const chkQuant = $('chkQuant');
  const selQuant = $('selQuant');
  const chkProfile = $('chkProfile');
  const chkInfer = $('chkInfer');
  const chkDownload = $('chkDownload');
  const customSpecRow = $('customSpecRow');
  const catalogRow = $('catalogRow');
  const stepsRow = $('stepsRow');
  const genLang = $('genLang');
  const genCode = $('genCode');

  // 清洗输入名与 Shape，确保生成的 Python 代码始终合法
  function parseInputName() {
    const raw = (inpName.value || '').trim().replace(/[^a-zA-Z0-9_.-]/g, '');
    return raw || 'input';
  }

  function parseShape() {
    const dims = (inpShape.value || '')
      .split(/[,\s×xX]+/)
      .map(s => parseInt(s, 10))
      .filter(n => Number.isFinite(n) && n > 0);
    return dims.length ? dims : [1, 3, 224, 224];
  }

  function buildCatalogCli() {
    const [mod, pkg] = selModel.value.split('|');
    const device = selDevice.value;
    const runtime = selRuntime.value;
    const prec = selCliPrec.value;
    const lines = [
      `# 1. 安装对应官方模型包`,
      `pip install "qai-hub-models[${pkg}]"`,
      ``,
      `# 2. 一键导出、云端真机编译并跑 Profile`,
      `python -m qai_hub_models.models.${mod}.export \\`,
      `  --device "${device}" \\`,
      `  --target-runtime ${runtime} \\`,
      `  --precision ${prec}`
    ];
    return { lang: 'Shell · qai-hub-models', code: lines.join('\n') };
  }

  function buildPythonScript() {
    const device = selDevice.value;
    const runtime = selRuntime.value;
    const name = parseInputName();
    const dims = parseShape();
    const shapeTuple = dims.length === 1 ? `(${dims[0]},)` : `(${dims.join(', ')})`;
    const isPt = state.mode === 'pytorch';
    const useQuant = chkQuant.checked;
    const useProfile = chkProfile.checked;
    const useInfer = chkInfer.checked;
    const useDownload = chkDownload.checked;
    const needNumpy = useQuant || useInfer;

    const lines = ['import qai_hub as hub'];
    if (useQuant) lines.push('from qai_hub import QuantizeDtype');
    if (needNumpy) lines.push('import numpy as np');
    if (isPt) lines.push('import torch');

    lines.push('', `device = hub.Device("${device}")`, `input_shape = ${shapeTuple}`);

    if (isPt) {
      lines.push(
        '',
        '# 1. 准备并 Trace PyTorch 模型（替换为你的实际模型）',
        'torch_model.eval()',
        'traced_model = torch.jit.trace(torch_model, torch.rand(input_shape))'
      );
    } else {
      lines.push('', '# 1. 指定本地 ONNX 模型路径', 'source_model = "model.onnx"');
    }

    let compileInputVar = isPt ? 'traced_model' : 'source_model';
    let step = 2;

    if (useQuant) {
      const actDtype = selQuant.value === 'w8a16' ? 'QuantizeDtype.INT16' : 'QuantizeDtype.INT8';
      lines.push(
        '',
        `# ${step++}. 云端量化（请用真实代表性样本替换随机张量）`,
        `calib_samples = [np.random.randn(*input_shape).astype(np.float32) for _ in range(16)]`,
        `quantize_job = hub.submit_quantize_job(`,
        `    model=${compileInputVar},`,
        `    calibration_data={"${name}": calib_samples},`,
        `    weights_dtype=QuantizeDtype.INT8,`,
        `    activations_dtype=${actDtype},`,
        `)`,
        `quantized_model = quantize_job.get_target_model()`
      );
      compileInputVar = 'quantized_model';
    }

    lines.push(
      '',
      `# ${step++}. 提交云端编译任务`,
      `compile_job = hub.submit_compile_job(`,
      `    model=${compileInputVar},`,
      `    device=device,`,
      `    input_specs={"${name}": input_shape},`,
      `    options="--target_runtime ${runtime}",`,
      `)`,
      `target_model = compile_job.get_target_model()`,
      `print("编译详情:", compile_job.url)`
    );

    if (useProfile) {
      lines.push(
        '',
        `# ${step++}. 提交云端真机性能分析（Profile）`,
        `profile_job = hub.submit_profile_job(`,
        `    model=target_model,`,
        `    device=device,`,
        `)`,
        `profile_job.wait()`,
        `print("真机报告:", profile_job.url)`
      );
    }

    if (useInfer) {
      lines.push(
        '',
        `# ${step++}. 提交云端真机推理并拉回输出张量核对精度`,
        `sample = np.random.randn(*input_shape).astype(np.float32)`,
        `infer_job = hub.submit_inference_job(`,
        `    model=target_model,`,
        `    device=device,`,
        `    inputs={"${name}": [sample]},`,
        `)`,
        `outputs = infer_job.download_output_data()`,
        `print("输出键名:", list(outputs.keys()))`
      );
    }

    if (useDownload) {
      lines.push(
        '',
        `# ${step}. 下载编译后的端侧模型产物`,
        `target_model.download("./compiled_model")`
      );
    }

    return { lang: 'run_aihub.py · Python', code: lines.join('\n') };
  }

  function renderCode() {
    const isCatalog = state.mode === 'catalog';
    customSpecRow.hidden = isCatalog;
    stepsRow.hidden = isCatalog;
    catalogRow.hidden = !isCatalog;
    selQuant.hidden = !chkQuant.checked;

    const out = isCatalog ? buildCatalogCli() : buildPythonScript();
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
    [selDevice, selRuntime, inpName, inpShape, selModel, selCliPrec, chkQuant, selQuant, chkProfile, chkInfer, chkDownload]
      .forEach(el => {
        el.addEventListener('change', renderCode);
        if (el.tagName === 'INPUT' && el.type === 'text') el.addEventListener('input', renderCode);
      });
    renderCode();
  }

  // ---------- 3. 子导航随滚动高亮 ----------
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
