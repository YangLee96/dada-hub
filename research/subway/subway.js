// 地铁形态图谱：图解切换
(function () {
  const FIGS = [
    ['01-topology', '01 线路拓扑', 'T1–T6：下一站候选集，列车演示方向、分叉、折返与跨站'],
    ['02-interval', '02 区间形态', 'S1–S5：每张配同步速度曲线，最后一格是「提前报」触发条件'],
    ['03-station-signal', '03 车站与信号', 'C1–C6：基站覆盖、小区切换时间轴、分层剖面、站名归一化'],
    ['04-china-japan', '04 中日对比', '中国单线单运营商 vs 日本一趟车跨 3 家公司，8 项差异对比表'],
    ['05-japan-only', '05 日本独有', 'J1–J10：每项标出对应的已有形态，J4 列车分割 / 并合为全新形态']
  ];
  const tabs = document.getElementById('tabs'), fig = document.getElementById('fig');
  if (!tabs || !fig) return;
  tabs.innerHTML = FIGS.map((f, i) => `<button class="tab" data-i="${i}">${f[1]}</button>`).join('');
  function show(i) {
    const [file, , desc] = FIGS[i];
    fig.src = 'figures/' + file + '.html';
    document.getElementById('figDesc').textContent = desc;
    document.getElementById('figOpen').href = 'figures/' + file + '.html';
    document.getElementById('figGif').href = 'figures/' + file + '.gif';
    tabs.querySelectorAll('.tab').forEach((b, j) => b.classList.toggle('on', j === i));
  }
  tabs.addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) show(+b.dataset.i); });
  show(0);
})();
