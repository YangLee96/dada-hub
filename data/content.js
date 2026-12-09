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
      desc: '以专题的形式，把一个问题拆到底：形态分类、真实数据、可视化。'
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
      title: '地铁形态研究', sub: '专题 · 面向到站识别',
      desc: '17 种会让到站识别出错的地铁形态，逐一讲解，并配上中国、日本、美国、英国的真实线路与地图。',
      tags: ['地铁', '到站识别', 'OpenStreetMap', '中国', '日本', '美国', '英国'],
      cover: 'research/subway/figures/cover.jpg',
      href: 'research/subway/'
    },
    {
      id: 'subway-stations', cat: 'research', status: 'live', date: '2026-12-09',
      title: '地铁车站知识库', sub: '地铁形态研究 · 22 城车站',
      desc: '北上广深、15 座新一线城市和东京、纽约、伦敦的全部地铁车站：经过的线路、前后站和站距、附近车站，以及每个站对到站识别有哪些难点。',
      tags: ['地铁', '车站', '到站识别', 'OpenStreetMap', 'Wikidata'],
      href: 'research/subway/stations.html'
    }
  ]
};
