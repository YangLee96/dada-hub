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
      desc: '三款网页游戏。'
    },
    research: {
      name: '研究', en: 'RESEARCH', color: 'cyan', href: 'research/', cover: 'research/subway/figures/subway-cover.jpg',
      desc: '地铁、公交、AI 行业全景。'
    },
    study: {
      name: '学习', en: 'STUDY', color: 'yellow', href: 'study/',
      desc: '词元大全。'
    }
  },
  ITEMS: [
    {
      id: 'arcade', cat: 'game', status: 'live', date: '2026-12-22',
      title: 'DADA.YOU ARCADE', sub: '热血字节 · 鹈鹕狂飙 · 星海山海',
      desc: '三款网页游戏：《热血字节》动作，《鹈鹕狂飙》赛车，《星海山海》塔防。',
      tags: ['像素', '街机', '网页游戏'],
      href: 'https://game.dada.you/'
    },
    {
      id: 'byte-fighter', parent: 'arcade', cat: 'game', status: 'live', date: '2026-12-22',
      title: '热血字节', sub: '2.5D 像素动作肉鸽',
      desc: '办公室题材，共 10 层，每层一个 Boss。',
      tags: ['像素', '动作', '肉鸽'],
      cover: 'game/covers/byte-fighter.jpg',
      href: 'https://game.dada.you/byte-fighter/'
    },
    {
      id: 'pelican-rumble', parent: 'arcade', cat: 'game', status: 'live', date: '2026-12-13',
      title: '鹈鹕狂飙', sub: '3D 机车格斗竞速',
      desc: '8 只鹈鹕骑摩托比赛，可以漂移、扇人、吐鱼。5 条赛道，能联机。',
      tags: ['3D', '竞速', '联机'],
      cover: 'game/covers/pelican-rumble.jpg',
      href: 'https://game.dada.you/pelican-rumble/'
    },
    {
      id: 'cosmic-shanhai', parent: 'arcade', cat: 'game', status: 'wip', date: '2026-12-06',
      title: '星海山海', sub: '360° 星轨塔防',
      desc: '山海经题材，五行相克，5 个关卡。还在重做，可以先玩。',
      tags: ['像素', '塔防', '山海经'],
      cover: 'game/covers/cosmic-shanhai.jpg',
      href: 'https://game.dada.you/cosmic-shanhai/'
    },
    {
      id: 'subway', cat: 'research', status: 'live', date: '2026-12-22', group: 'transit',
      title: '地铁', sub: '形态分析 · 车站知识库 · 站间距',
      desc: '国内 19 城和东京、纽约、伦敦的全部车站和站间距；15 种线路形态；北京、纽约的时刻表。',
      tags: ['地铁', '线路形态', '车站', '站间距', 'OpenStreetMap', 'Wikidata', '中国', '日本', '美国', '英国'],
      cover: 'research/subway/figures/subway-cover.jpg',
      href: 'research/subway/'
    },
    {
      id: 'bus', cat: 'research', status: 'wip', date: '2026-12-22', group: 'transit',
      title: '公交', sub: '北京 · 深圳公交线路图',
      desc: '北京、深圳的公交线路图，点一条线看站点、长度和站距。数据来自 OpenStreetMap。',
      tags: ['公交', '北京', '深圳', '站间距', 'OpenStreetMap', '中国'],
      cover: 'research/bus/cover.jpg?v=2',
      href: 'research/bus/'
    },
    {
      id: 'ai', cat: 'research', status: 'live', date: '2026-12-21',
      title: 'AI 行业全景', sub: '6 层 · 86 个产品',
      desc: '从芯片、算力云、模型到应用，86 个产品的介绍、上下游关系和官网、论文链接，附 28 个术语解释。',
      tags: ['AI', '产业链', '大模型', '算力芯片', '具身智能', '论文资料'],
      cover: 'research/ai/cover.svg',
      href: 'research/ai/'
    },
    {
      id: 'ai-tokenizer', cat: 'study', status: 'live', date: '2026-12-21',
      title: '词元大全', sub: '10 个模型的分词对比',
      desc: '输入文字，看 GPT-4o、DeepSeek-V3、Qwen2.5、Kimi K2 等 10 个模型的词典怎么切分，附 Token ID、中英文占比和词典反查。',
      tags: ['AI 基础', '词元', 'Tokenizer', 'BPE', '中英文占比'],
      cover: 'study/ai/cover.svg',
      href: 'study/ai/'
    }
  ]
};
