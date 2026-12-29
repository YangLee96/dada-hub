// ===== 大模型基础课 · 统一课程登记表（后续新增第 3、4 课只需在此改为 live） =====
window.LLM_LAB = {
  PARTS: [
    {
      id: 'part1',
      code: 'PART 1',
      title: '大模型核心架构',
      sub: '从文字进模型，到训练、推理、微调与量化',
      lessons: [
        {
          no: '01',
          id: 'bpe',
          short: 'BPE',
          title: 'Byte-Level BPE 分词',
          desc: '看懂汉字如何从 3 个 UTF-8 字节逐轮合并成 1 个 Token，对照编码顺序坑与词表代价。',
          href: '01-bpe.html',
          status: 'live',
          views: ['步进合体', '编码顺序', '词表权衡']
        },
        {
          no: '02',
          id: 'attention',
          short: 'Attention',
          title: 'RMSNorm、RoPE 与 GQA 注意力',
          desc: 'RMSNorm 幅度缩放、RoPE 二维旋转相对距离不变性、因果掩码与 GQA 分组显存对比。',
          href: '02-attention.html',
          status: 'live',
          views: ['RMSNorm', 'RoPE', 'GQA', '单层流向']
        },
        {
          no: '03',
          id: 'pretrain',
          short: '预训练',
          title: 'Mini-Qwen 组装与预训练',
          desc: 'SwiGLU 门控、Pre-Norm 残差高速路、错位预测下一词与 Warmup + Cosine 收敛。',
          href: '03-pretrain.html',
          status: 'live',
          views: ['SwiGLU & 残差', '错位算 Loss', '训练收敛']
        },
        {
          no: '04',
          id: 'kv-cache',
          short: 'KV Cache',
          title: 'Prefill / Decode 与 KV Cache',
          desc: '左右双轨赛跑对比「每次重算」与「缓存复用」，互动调节 Temperature 与 Top-P 采样。',
          href: '04-kv-cache.html',
          status: 'live',
          views: ['双轨赛跑', 'KV 缓存槽', '采样调节']
        },
        {
          no: '05',
          id: 'lora',
          short: 'LoRA',
          title: 'LoRA 低秩微调与无损合并',
          desc: '直观拆解瘦矩阵 A×B 旁路、B=0 零扰动初始化以及部署前无损合并。',
          href: '05-lora.html',
          status: 'live',
          views: ['低秩拆解', 'B=0 意义', '合并对比']
        },
        {
          no: '06',
          id: 'quant',
          short: '量化',
          title: 'INT8 / INT4 分组量化',
          desc: '切换位宽看权重锯齿误差，注入单点异常值对比 Per-Tensor 与 Group-32 抗噪能力。',
          href: '06-quant.html',
          status: 'live',
          views: ['位宽滑块', '异常值爆表', 'Group-32']
        }
      ]
    },
    {
      id: 'part2',
      code: 'PART 2',
      title: '纯 C++ 端侧推理',
      sub: '脱离 Python，直面内存带宽墙与算子优化',
      lessons: [
        {
          no: '07',
          id: 'cpp-infer',
          short: 'C++ 推理',
          title: 'mmap 零拷贝与 Roofline 带宽墙',
          desc: '对比融合反量化 GEMV、单核与多核 SIMD 吞吐曲线，看懂 Decode 为何卡在内存带宽。',
          href: '07-cpp-infer.html',
          status: 'live',
          views: ['mmap 映射', 'Q4 融合 GEMV', '带宽天花板']
        }
      ]
    },
    {
      id: 'part3',
      code: 'PART 3',
      title: '后训练与强化学习',
      sub: '从听懂指令到偏好对齐与推理涌现',
      lessons: [
        {
          no: '08',
          id: 'sft',
          short: 'SFT',
          title: 'SFT 指令微调与 Loss Mask',
          desc: '对比裸喂与聊天暗号外壳，切换 -100 掩码开关，亲看误屏蔽 EOS 闭嘴符的失控现场。',
          href: '08-sft.html',
          status: 'live',
          views: ['聊天暗号', 'Loss Mask', 'EOS 陷阱']
        },
        {
          no: '09',
          id: 'dpo',
          short: 'DPO',
          title: 'DPO 直接偏好优化',
          desc: '拖动好/坏回答涨幅与 β 橡皮筋，对照 RTX 5080 有无参考约束的真实坍塌实验与显存瘦身。',
          href: '09-dpo.html',
          status: 'live',
          views: ['偏好拉扯', '橡皮筋实测', 'PPO vs DPO']
        },
        {
          no: '10',
          id: 'grpo',
          short: 'GRPO',
          title: 'GRPO 群体相对策略优化',
          desc: '拖动 4 分身得分看组内正负优势，回看 RTX 5080 从 0/6 到 6/6 自发打草稿涌现与 k3 KL。',
          href: '10-grpo.html',
          status: 'live',
          views: ['4 分身归一', '涌现实测', '截断与 k3 KL']
        }
      ]
    }
  ]
};
