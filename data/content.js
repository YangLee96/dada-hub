// ============================================================
// 创意台内容登记表：新增一个作品 / 研究 / 学习笔记，只需在 ITEMS 里加一条。
//   cat     分类：game | research | finance | study
//   href    相对站点根目录的路径，或完整外链（https://...）
//   status  live（已上线）| wip（进行中）| planned（规划中）
//   date    最近更新日期，首页「最近更新」按它排序
//   group   可选：同组的条目在列表里挨在一起（地铁和公交都是 transit）
// ============================================================
window.DADA = {
  CATS: {
    game: {
      name: '游戏', en: 'GAME', color: 'pink', href: 'https://game.dada.you/',
      desc: '三款网页游戏。'
    },
    research: {
      name: '研究', en: 'RESEARCH', color: 'cyan', href: 'research/', cover: 'research/subway/figures/subway-cover.jpg',
      desc: '地铁、公交、AI 行业全景。'
    },
    finance: {
      name: '财经', en: 'FINANCE', color: 'green', href: 'finance/',
      desc: '美股与 A 股价值红利 Top 10、SEC 财报解读、Google 深度拆解。'
    },
    study: {
      name: '学习', en: 'STUDY', color: 'yellow', href: 'study/',
      desc: '大模型基础、词元大全、Qualcomm AI Hub、Hugging Face。'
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
      id: 'value-top10', cat: 'finance', status: 'live', date: '2026-12-26',
      title: '价值与红利 Top 10', sub: '美股 5 + A 股 5 · 复利护城河与红利防雷',
      desc: '基于美股 SEC 10-K 与 A 股经审计年报的双轨价值投资观察池：输出最新价值思路、5 年 FCF 派息防雷雷达、安全边际估值器与 10 年股息再投资模拟。',
      tags: ['价值投资', '红利股', '美股', 'A股', '自由现金流', '护城河'],
      cover: 'finance/value/cover.svg',
      href: 'finance/value/'
    },
    {
      id: 'earnings', cat: 'finance', status: 'live', date: '2026-12-24',
      title: '财报解读', sub: '10 家美股科技与 AI 龙头 · SEC 10-K / 10-Q',
      desc: '直连美国证监会 SEC EDGAR 官方财报，同屏对比 NVIDIA、微软、谷歌、亚马逊、苹果、Meta、博通、AMD、特斯拉、CoreWeave 近 8 季度营收、利润率、CapEx 与自由现金流。',
      tags: ['美股', '财报', 'SEC', 'AI 龙头', 'CapEx', '自由现金流'],
      cover: 'finance/earnings/cover.svg',
      href: 'finance/earnings/'
    },
    {
      id: 'google-deep', cat: 'finance', status: 'live', date: '2026-12-25',
      title: 'Google / Alphabet 拆解', sub: '发展史 · CEO · 商业模式 · 22 年财报与股价',
      desc: '基于 SEC 2004–2026 官方 10-K/10-Q/S-1 原件，拆解 28 年发展史、皮查伊履历与双层股权、分部赚钱逻辑、16 项业务及 22 年复权股价。',
      tags: ['Google', 'Alphabet', 'GOOGL', '财报原件', '商业模式', 'AI 云'],
      cover: 'finance/google/cover.svg',
      href: 'finance/google/'
    },
    {
      id: 'llm-lab', cat: 'study', section: 'basics', status: 'live', date: '2026-12-29',
      title: '大模型基础', sub: '全套 10 课已全部上线 · 架构预训练 + 推理量化 + C++ 端侧 + 后训练',
      desc: '单次前向 24 层实测、单层 19 算子解剖，以及 BPE、Attention、预训练、KV Cache、LoRA、量化、C++ 端侧推理与 SFT/DPO/GRPO 全套 10 课 Demo、Colab 与 Quiz。',
      tags: ['基础知识', 'Demo', 'Colab', 'Quiz', 'BPE', 'KV Cache', 'LoRA', '量化', 'C++推理', 'GRPO'],
      cover: 'study/llm-lab/cover.svg',
      href: 'study/llm-lab/'
    },
    {
      id: 'ai-tokenizer', cat: 'study', section: 'basics', status: 'live', date: '2026-12-21',
      title: '词元大全', sub: '10 个模型的分词对比',
      desc: '输入文字，看 GPT-4o、DeepSeek-V3、Qwen2.5、Kimi K2 等 10 个模型的词典怎么切分，附 Token ID、中英文占比和词典反查。',
      tags: ['基础知识', '词元', 'Tokenizer', 'BPE', '中英文占比'],
      cover: 'study/ai/cover.svg',
      href: 'study/ai/'
    },
    {
      id: 'qai-hub', cat: 'study', section: 'tools', status: 'live', date: '2026-12-23',
      title: 'Qualcomm AI Hub', sub: '官方入口 · 动图入门 · 云端真机用法',
      desc: '高通端侧 AI 平台入口汇总与小白图解：动图看懂云端真机与 NPU 加速、5 分钟上手步骤、交互式脚本生成与运行时选型。',
      tags: ['端侧 AI', 'Qualcomm', 'NPU', 'QNN', 'Workbench'],
      cover: 'study/qai-hub/cover.svg',
      href: 'study/qai-hub/'
    },
    {
      id: 'huggingface', cat: 'study', section: 'tools', status: 'live', date: '2026-12-23',
      title: 'Hugging Face', sub: '官方入口 · 动图入门 · hf 用法速查',
      desc: '开源 AI 社区入门与入口导航：动图看懂 Models / Datasets / Spaces 四大板块、新版 hf CLI 5 分钟上手与交互式命令生成。',
      tags: ['Hugging Face', '开源模型', 'hf CLI', 'Transformers', 'Datasets'],
      cover: 'study/huggingface/cover.svg',
      href: 'study/huggingface/'
    }
  ]
};
