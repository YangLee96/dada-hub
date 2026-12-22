// ============================================================
// 创意台内容登记表：新增一个作品 / 研究 / 学习笔记，只需在 ITEMS 里加一条。
//   cat     分类：game | research | study
//   href    相对站点根目录的路径，或完整外链（https://...）
//   status  live（已上线）| wip（进行中）| planned（规划中）
//   date    最近更新日期，首页「最近更新」按它排序
//   parent  可选：属于哪个条目。带 parent 的只在分类页出现（分类页里用它们代替 parent），不进首页的列表
//   group   可选：同组的条目在列表里挨在一起（地铁和公交都是 transit）
// ============================================================
window.DADA = {
  CATS: {
    game: {
      name: '游戏', en: 'GAME', color: 'pink', href: 'game/',
      desc: '纯前端网页游戏，打开即玩。'
    },
    research: {
      name: '研究', en: 'RESEARCH', color: 'cyan', href: 'research/', cover: 'research/subway/figures/subway-cover.jpg',
      desc: '以专题的形式，把一个问题拆到底：形态分类、真实数据、可视化。'
    },
    study: {
      name: '学习', en: 'STUDY', color: 'yellow', href: 'study/',
      desc: '学习笔记与知识整理。'
    }
  },
  ITEMS: [
    {
      id: 'arcade', cat: 'game', status: 'live', date: '2026-12-22',
      title: 'DADA.YOU ARCADE', sub: '热血字节 · 鹈鹕狂飙 · 星海山海',
      desc: '霓虹街机风的网页游戏厅，打开就能玩。现在有三款：办公室动作肉鸽《热血字节》、3D 机车格斗竞速《鹈鹕狂飙》、山海经塔防《星海山海》。',
      tags: ['像素', '街机', '网页游戏'],
      href: 'https://game.dada.you/'
    },
    {
      id: 'byte-fighter', parent: 'arcade', cat: 'game', status: 'live', date: '2026-12-22',
      title: '热血字节', sub: '2.5D 像素动作肉鸽',
      desc: '拿起机械键盘和黄金期权大剑，从 1F 一路打到 10F。每层一位大老板，打赢才能坐电梯上楼。',
      tags: ['像素', '动作', '肉鸽'],
      cover: 'game/covers/byte-fighter.jpg',
      href: 'https://game.dada.you/byte-fighter/'
    },
    {
      id: 'pelican-rumble', parent: 'arcade', cat: 'game', status: 'live', date: '2026-12-13',
      title: '鹈鹕狂飙', sub: '3D 机车格斗竞速',
      desc: '8 只鹈鹕骑机车沿海岸飙车，边飙边扇翅膀。捡到的鱼可以吐出去砸人，也可以吞下去开氮气。能联机。',
      tags: ['3D', '竞速', '联机'],
      cover: 'game/covers/pelican-rumble.jpg',
      href: 'https://game.dada.you/pelican-rumble/'
    },
    {
      id: 'cosmic-shanhai', parent: 'arcade', cat: 'game', status: 'wip', date: '2026-12-06',
      title: '星海山海', sub: '360° 星轨塔防',
      desc: '山海异兽涌向你的星球。在三圈星轨上布阵，用五行相生相克镇住它们。还在重制，可以抢先试玩。',
      tags: ['像素', '塔防', '山海经'],
      cover: 'game/covers/cosmic-shanhai.jpg',
      href: 'https://game.dada.you/cosmic-shanhai/'
    },
    {
      id: 'subway', cat: 'research', status: 'live', date: '2026-12-22', group: 'transit',
      title: '地铁', sub: '形态分析 · 车站知识库 · 站间距',
      desc: '一个专题看懂地铁：15 种线路形态（环线、分叉、套索线、快慢车、超短区间……），配中国、日本、美国、英国的真实线路与地图；外加北上广深、15 座新一线城市和东京、纽约、伦敦共 22 城的全部车站和站间距。',
      tags: ['地铁', '线路形态', '车站', '站间距', 'OpenStreetMap', 'Wikidata', '中国', '日本', '美国', '英国'],
      cover: 'research/subway/figures/subway-cover.jpg',
      href: 'research/subway/'
    },
    {
      id: 'bus', cat: 'research', status: 'wip', date: '2026-12-22', group: 'transit',
      title: '公交', sub: '北京 · 深圳公交线路图',
      desc: '北京、深圳的公交线路画在一张图上，点一条线看它的站：站隔多远、线有多长、绕不绕，哪条线最长、哪个站线路最多。线路数据来自 OpenStreetMap。',
      tags: ['公交', '北京', '深圳', '站间距', 'OpenStreetMap', '中国'],
      cover: 'research/bus/cover.jpg?v=2',
      href: 'research/bus/'
    },
    {
      id: 'ai', cat: 'research', status: 'live', date: '2026-12-21',
      title: 'AI 行业全景', sub: '6 层垂直链路 · 86 项深度档案 · 180+ 份一手资料',
      desc: '从光刻芯片、智算云、大模型到应用与物理世界的 6 层全球 AI 产业链研究：每项产品配白话解读、技术路线、护城河与挑战、可点击上下游关联及一手官网论文，另附三分钟导读与 28 个术语词典。',
      tags: ['AI', '产业链', '大模型', '算力芯片', '具身智能', '论文资料'],
      cover: 'research/ai/cover.svg',
      href: 'research/ai/'
    },
    {
      id: 'ai-tokenizer', cat: 'study', status: 'live', date: '2026-12-21',
      title: '词元大全', sub: 'AI 基础 · 10 套官方词典实时分词',
      desc: '输入任意中英文、生僻字或代码，离线实时对比 GPT-2、GPT-4、Llama-3.1、GPT-4o、Gemma 2、DeepSeek-V3、Qwen2.5、Gemma 3、Llama 4 与 Kimi K2 的精确分词切分、Token ID 与中英文占比。',
      tags: ['AI 基础', '词元', 'Tokenizer', 'BPE', '中英文占比'],
      cover: 'study/ai/cover.svg',
      href: 'study/ai/'
    }
  ]
};
