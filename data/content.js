// ============================================================
// 创意台内容登记表：新增一个作品 / 研究 / 学习笔记，只需在 ITEMS 里加一条。
//   cat     分类：game | research | study
//   href    相对站点根目录的路径，或完整外链（https://...）
//   status  live（已上线）| wip（进行中）| planned（规划中）
//   date    最近更新日期，首页「最近更新」按它排序
// ============================================================
window.DADA = {
  CATS: {
    game: {
      name: '游戏', en: 'GAME', color: 'pink', href: 'game/',
      desc: '纯前端网页游戏，打开即玩。'
    },
    research: {
      name: '研究', en: 'RESEARCH', color: 'cyan', href: 'research/', cover: 'research/subway/figures/cover.jpg',
      desc: '把一个问题拆到底：形态分类、真实数据、可视化。'
    },
    study: {
      name: '学习', en: 'STUDY', color: 'yellow', href: 'study/',
      desc: '学习笔记与知识整理。'
    }
  },
  ITEMS: [
    {
      id: 'arcade', cat: 'game', status: 'live', date: '2026-12-06',
      title: 'DADA.YOU ARCADE', sub: '独立像素游戏厅',
      desc: '霓虹街机风的网页游戏卡带柜，第一款《热血字节》已上线。',
      tags: ['像素', '街机', '网页游戏'],
      href: 'https://game.dada.you/'
    },
    {
      id: 'subway-forms', cat: 'research', status: 'live', date: '2026-12-08',
      title: '地铁形态图谱', sub: '面向到站识别',
      desc: '按「破坏了识别方案的哪个假设」分层：拓扑 6 种、区间 5 种、车站与信号 6 种，另有中日对比与日本独有特点。5 张 4K 动态图解。',
      tags: ['地铁', '到站识别', '中国', '日本'],
      href: 'research/subway/'
    },
    {
      id: 'subway-cities', cat: 'research', status: 'planned', date: '2026-12-08',
      title: '全球地铁真实线路', sub: '形态 × 城市',
      desc: '采集各国地铁的真实线路与车站，逐城市标注命中的形态。首批 10 个代表城市。',
      tags: ['地铁', '开放数据', 'OpenStreetMap', 'GTFS'],
      href: 'research/subway/#cities'
    }
  ]
};
