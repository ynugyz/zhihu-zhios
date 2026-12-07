import type {
  RecallEvalRequest,
  RecallEvalResponse,
  RecallGrade,
  RecallPointEvaluation,
  RecallSampleChip,
  ZhiLabTopic
} from './contracts.js';

export interface RecallPointSpec {
  label: string;
  keywords: string[];
  hitHint: string;
  missHint: string;
}

export interface CardRecallRubric {
  cardId: string;
  questionTitle: string;
  points: [RecallPointSpec, RecallPointSpec, RecallPointSpec];
  trapPhrases: string[];
  sourceReferences: string[];
  followUpByGrade: Record<RecallGrade, string>;
  samples: [RecallSampleChip, RecallSampleChip, RecallSampleChip];
}

const NEGATION_PREFIX_RE = /(不是|并非|并不|不等于|不能|不可|别把|勿把|切勿|误把|错把|误以为|≠|不会自动|不代表|未必|不见得)/;

function normalizeCompact(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[\s,，.。!！?？;；:：'"“”‘’()（）[\]【】<>《》—\-·/\\|+*=~`]+/g, '');
}

function countMeaningfulChars(text: string): number {
  return Array.from(normalizeCompact(text)).length;
}

/**
 * Character 3-gram overlap detector to catch verbatim / near-verbatim copy-paste
 * of prompt, card aphorism, camp claim, or caller-provided sourceReference.
 */
export function detectVerbatimCopy(userRecall: string, references: string[]): boolean {
  const u = normalizeCompact(userRecall);
  if (u.length < 12) return false;

  const uGrams: string[] = [];
  for (let i = 0; i <= u.length - 3; i++) {
    uGrams.push(u.slice(i, i + 3));
  }
  if (uGrams.length === 0) return false;

  for (const rawRef of references) {
    const r = normalizeCompact(rawRef);
    if (r.length < 12) continue;
    if (r.includes(u) || (u.length >= 18 && u.includes(r))) {
      return true;
    }
    const rSet = new Set<string>();
    for (let i = 0; i <= r.length - 3; i++) {
      rSet.add(r.slice(i, i + 3));
    }
    let matched = 0;
    for (const g of uGrams) {
      if (rSet.has(g)) matched++;
    }
    if (matched / uGrams.length >= 0.65) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether user asserted a trap misconception without negating/refuting it.
 */
function hasUnnegatedTrap(userRecall: string, trapPhrases: string[]): boolean {
  const compact = normalizeCompact(userRecall);
  for (const rawTrap of trapPhrases) {
    const t = normalizeCompact(rawTrap);
    if (!t) continue;
    const idx = compact.indexOf(t);
    if (idx >= 0) {
      const windowBefore = compact.slice(Math.max(0, idx - 10), idx);
      if (!NEGATION_PREFIX_RE.test(windowBefore)) {
        return true;
      }
    }
  }
  return false;
}

function matchesPointKeywords(userRecall: string, keywords: string[]): boolean {
  const lower = (userRecall || '').toLowerCase();
  const compact = normalizeCompact(userRecall);
  for (const kw of keywords) {
    const k = kw.trim().toLowerCase();
    if (!k) continue;
    if (lower.includes(k)) return true;
    const kCompact = normalizeCompact(k);
    if (kCompact.length >= 2 && compact.includes(kCompact)) return true;
  }
  return false;
}

const BUILTIN_RUBRICS: Record<string, CardRecallRubric> = {
  'prob-bayes': {
    cardId: 'prob-bayes',
    questionTitle: '罕见病检测准确率高达 99% 测出阳性，为什么真患病概率可能连 10% 都不到？',
    points: [
      {
        label: '前提一 · 普筛先验基率极低',
        keywords: ['先验', '基率', '发病率', '罕见', '0.1%', '千分之一', '普筛', '健康基数', '健康人多', '9990'],
        hitHint: '已点明无症状普筛人群的极低先验基率前提。',
        missHint: '漏掉先验前提：普通人随机普筛的真实发病率极低（如 0.1%）。'
      },
      {
        label: '机制二 · 假阳性分母稀释后验',
        keywords: ['假阳', '误报', '误诊', '稀释', '淹没', '分母', '9%', '9.02%', '不到10%', '不足一成', '后验'],
        hitHint: '已讲清庞大健康基数乘误报率产生大量假阳性稀释后验。',
        missHint: '漏掉核心机制：健康基数 × 1% 误报会产生远超真患者的假阳性分母。'
      },
      {
        label: '边界三 · 高危分诊或独立复检反转',
        keywords: ['复检', '二次', '重测', '再查', '高危', '门诊', '专科', '症状', '家族史', '先验升高', '先验抬升', '90%'],
        hitHint: '已补齐高危人群或独立二次复检令后验跃升的反转边界。',
        missHint: '未写出反转条件：换成专科高危人群或独立二次复检后，真患病率即冲上 90%+。'
      }
    ],
    trapPhrases: [
      '肯定就是99%',
      '肯定99%',
      '就是99%概率确诊',
      '就是99%确诊',
      '99%概率得病',
      '99%中招',
      '只剩1%机器误差',
      '只剩1%的机器误差',
      '几乎100%确诊'
    ],
    sourceReferences: [
      '普通人普筛（发病率 0.1%，灵敏度 99%，特异度 99%）拿到阳性单，真患病率大约多少？',
      '脱离先验基率谈检出率，所有高精度筛查都会变成制造焦虑的假阳性放大器。',
      '单看 99% 准确率毫无意义：当罕见病先验发病率仅 0.1% 时，每万人里 9990 个健康人按 1% 误报就会制造约 100 个假阳性，把仅有的 10 个真患者彻底淹没。',
      '把检验灵敏度 P(+|D)=99% 直接当成阳性后验概率 P(D|+)，忽略了 99.9% 健康基数乘以 1% 误报率产生的庞大假阳性分母。'
    ],
    followUpByGrade: {
      green: '闭卷过关！顺手心算：若紧接着用独立同精度试剂再测一次仍呈阳性，后验概率会跳到多少？（提示：新先验已是 9.02%）',
      yellow: '已抓到基率与假阳性，但还差临门一脚：什么现实条件下医生的确会把阳性当 90%+ 高危看待？',
      red: '先停一停直觉：每 10,000 个普通人里只有 10 个真病人，剩下 9,990 个健康人按 1% 误报会造出多少张假阳性单？'
    },
    samples: [
      {
        kind: 'red',
        buttonLabel: '填一段常见踩坑说法（测红灯）',
        sampleText: '试剂盒准确率都高达 99% 了，测出阳性肯定就是 99% 概率确诊得病，只剩 1% 的机器误差。'
      },
      {
        kind: 'yellow',
        buttonLabel: '填一段漏前提说法（测黄灯）',
        sampleText: '因为罕见病在普通人里先验发病率极低，健康人基数太大产生很多假阳性，所以真患病率不到 10%。'
      },
      {
        kind: 'green',
        buttonLabel: '填一段精准复述（测绿灯）',
        sampleText: '无症状普筛的先验基率极低，健康大基数下的 1% 误报会产生十倍假阳性把后验稀释到约 9%；唯有专科高危人群或独立二次复检才会反转超 90%。'
      }
    ]
  },

  'finance-rrr': {
    cardId: 'finance-rrr',
    questionTitle: '央行降准 0.5%，为什么市场并不会立刻多出理论乘数倍的大水漫灌？',
    points: [
      {
        label: '前提一 · 1/r 仅是零摩擦理论上限',
        keywords: ['理论上限', '课本', '教科书', '1/r', '理想上限', '理想态', '法定准备金', '换科目', '基础货币'],
        hitHint: '已区分教科书 1/r 理想上限与现实银行准备金科目解冻。',
        missHint: '需先厘清：课本 1/r=10× 仅在零超储、零提现的极端理想态成立。'
      },
      {
        label: '机制二 · 超储惜贷与持现漏损截留',
        keywords: ['超储', '超额准备金', '惜贷', '漏损', '提现', '持现', '截留', '派生衰减', '两倍', '2.14', '2.44'],
        hitHint: '已点明银行惜贷超储率 e 与公众持现漏损率 c 对派生存款的压缩。',
        missHint: '漏掉核心摩擦：商业银行囤积超储 e 与公众持现漏损 c 会令派生存款迅速衰减。'
      },
      {
        label: '边界三 · 实体有效信贷需求决定反转',
        keywords: ['信贷需求', '融资需求', '借钱', '放贷', '宽信用', '有效需求', '资产负债表', '顺畅放贷', '开口借'],
        hitHint: '已补齐实体信贷需求回暖、顺畅放贷才能由宽货币转宽信用的边界。',
        missHint: '未点出反转条件：只有实体融资需求旺盛、银行把超储真正贷出去，乘数才会放大。'
      }
    ],
    trapPhrases: [
      '乘数就是10倍',
      '肯定直接印出10万亿',
      '直接印出10倍',
      '直接撒钱10倍',
      '等于直接往社会撒钱'
    ],
    sourceReferences: [
      '法定准备金率 r=10%，遇上银行惜贷超储(e=25%)与公众持现漏损(c=22%)，真实货币乘数 m 还剩几倍？',
      '央行能给商业银行松绑准备金，却无法强迫资产负债表受损的部门开口借钱。',
      '机械套用教科书极端简式 m = 1/r_d = 10×，忽视了当银行惜贷囤积超额准备金 r_e 时，派生存款链条在前 3 轮就急剧衰减。'
    ],
    followUpByGrade: {
      green: '闭卷过关！延伸思考：若居民提前还房贷潮加剧，T 型账里哪一项参数会继续压低真实货币乘数？',
      yellow: '已看穿 1/r 与超储摩擦，再补半句：满足什么现实前提时，降准释放的头寸才会真正放大成社会宽信用？',
      red: '回看左侧银行 T 型账：央行解冻的准备金如果趴在银行超储账户里没人借走，社会上会凭空多出存款吗？'
    },
    samples: [
      {
        kind: 'red',
        buttonLabel: '填一段常见踩坑说法（测红灯）',
        sampleText: '法定准备金率 10% 乘数就是 10 倍，央行降准释放基础货币等于直接往社会撒钱 10 倍大水漫灌。'
      },
      {
        kind: 'yellow',
        buttonLabel: '填一段漏前提说法（测黄灯）',
        sampleText: '课本 1/r 十倍只是理想上限，现实里银行惜贷囤积超额准备金加上现金漏损，真实乘数只有两倍多。'
      },
      {
        kind: 'green',
        buttonLabel: '填一段精准复述（测绿灯）',
        sampleText: '课本 1/r 只是零摩擦理论上限，银行惜贷超储与现金漏损会截断存款派生；唯有实体信贷需求回暖并顺畅放贷，宽货币才会转为宽信用。'
      }
    ]
  },

  'finance-duration': {
    cardId: 'finance-duration',
    questionTitle: '面值 1,000 元 20 年期长债在降息 200bp 时，为什么真实涨幅比修正久期线性预测还多一块正凸性红利？',
    points: [
      {
        label: '前提一 · 修正久期仅是一阶切线近似',
        keywords: ['久期', '切线', '一阶', '线性近似', '线性预测', '斜率'],
        hitHint: '已点明修正久期只是初始收益率处的一阶线性切线近似。',
        missHint: '需先说明：修正久期只是价格曲线的一阶切线近似，并非精确现值。'
      },
      {
        label: '机制二 · 二阶正凸性带来涨多跌少',
        keywords: ['凸性', '二阶', '弯曲', '弧度', '涨多跌少', '红利', '缓冲', '切线上方', '45'],
        hitHint: '已讲清债券现值曲线向上弯曲（正凸性）产生涨多跌少红利。',
        missHint: '漏掉核心机制：现值贴现曲线具有二阶正凸性，大幅波动时真实价格始终高于线性切线。'
      },
      {
        label: '边界三 · 期限长度与冲击幅度决定红利大小',
        keywords: ['期限', '长债', '20年', '30年', '零息', '大幅', '200bp', '冲击', '短债'],
        hitHint: '已补齐长久期与大幅利率冲击放大凸性红利、短债微波动近似为零的边界。',
        missHint: '未指出反转尺度：期限越长、利率冲击 Δy 越大红利越厚，短债微幅波动则几乎贴合切线。'
      }
    ],
    trapPhrases: ['完全线性', '没有任何额外红利', '永远等于修正久期', '久期就是精确涨幅'],
    sourceReferences: [
      '面值 1,000 元 20 年期长债在降息 200bp 时，真实涨幅比「修正久期线性预测」多出多少正凸性红利？',
      '正凸性红利实证：线性久期估算与精确凸现值之间多出涨多跌少缓冲。'
    ],
    followUpByGrade: {
      green: '闭卷过关！追问一步：如果反过来遭遇加息 +200bp，正凸性对长债持有人是加剧亏损还是提供抗跌护垫？',
      yellow: '已理解切线与正凸性，再补一句：为什么 1 年期短债降息 10bp 时几乎感受不到这块凸性红利？',
      red: '观察图版绿线与红虚线：贴现公式分母 (1+y)^T 是非线性曲线，大幅降息时曲线为什么会翘在切线上方？'
    },
    samples: [
      {
        kind: 'red',
        buttonLabel: '填一段常见踩坑说法（测红灯）',
        sampleText: '债券价格变动完全线性，永远等于修正久期乘以收益率变化，降息时没有任何额外红利。'
      },
      {
        kind: 'yellow',
        buttonLabel: '填一段漏前提说法（测黄灯）',
        sampleText: '修正久期只是切线的一阶线性近似，因为债券现值曲线有正凸性，真实价格会高于切线出现涨多跌少红利。'
      },
      {
        kind: 'green',
        buttonLabel: '填一段精准复述（测绿灯）',
        sampleText: '修正久期仅是一阶切线近似，债券贴现曲线的二阶正凸性令其涨多跌少；且期限越长的长债在大幅利率冲击下凸性红利越显著。'
      }
    ]
  },

  'cs-dijkstra': {
    cardId: 'cs-dijkstra',
    questionTitle: '图里明明没有负权环，只出现一条负权边，Dijkstra 为什么还是会算错？',
    points: [
      {
        label: '前提一 · 零负环仅保证最短路存在',
        keywords: ['无环', '无负环', '零负环', 'dag', '存在真解', '不死循环', '一条负权边', '单条负边', '单负边'],
        hitHint: '已区分“无负环最短路良定存在”与“贪心算法正确性前提”。',
        missHint: '需先厘清：全图零负环只保证真最短路存在，并不保证贪心算法不翻车。'
      },
      {
        label: '机制二 · 首次出堆锁死集合 S 漏掉负边反超',
        keywords: ['出堆', '锁死', '定型', '集合s', '不再更新', '不重展', '贪心', '反超', '抄近道', '漏掉'],
        hitHint: '已讲透标准 Dijkstra 出堆即永久锁死集合 S，无法被晚到的负边路径修正。',
        missHint: '漏掉核心机制：标准实现首次出堆即将顶点锁入集合 S，后续经负边反超的更短路不再重算下游。'
      },
      {
        label: '边界三 · 非负边前提与 Bellman-Ford 替代边界',
        keywords: ['非负', 'bellman', '松弛', '阈值', '临界', '重入堆', 'spfa', '指数', 'w>=0', 'w ≥ 0'],
        hitHint: '已补齐边权非负安全前提及含负边改用 Bellman-Ford（重入堆最坏指数退化）边界。',
        missHint: '未说明反转边界：唯有边权非负（或负边未越过反超阈值）才保贪心最优，含负边应改用 Bellman-Ford。'
      }
    ],
    trapPhrases: ['没有负权环就不会错', '无负环照样算对', '只要没负环就一定对', '负边必然死循环', '肯定卡死队列'],
    sourceReferences: [
      '无负环只保证人间有真解，非负边才保证贪心第一步不锁死退路。',
      '把「最短路良定存在条件（无可达负环）」与「Dijkstra 出堆即最优证明条件（所有未访问边 w ≥ 0）」混为一谈。',
      '标准 Dijkstra 快就快在每个点第一次从优先队列弹出时，立即锁死最短路永不返工。'
    ],
    followUpByGrade: {
      green: '闭卷过关！面试追问：如果强行删掉 vis 锁死标记允许节点反复重入优先队列，在精心构造的负边链上时间复杂度会退化成什么？',
      yellow: '已抓到出堆锁死机制，再补半句：满足什么边权条件标准 Dijkstra 才绝对安全，含负边时该换什么算法？',
      red: '对照图版 4 个节点：S→B=2 先出堆锁死后，晚一步算完的 S→A(3)→B(-3)=0 还能叫醒已经定型的 B 去更新汇点 T 吗？'
    },
    samples: [
      {
        kind: 'red',
        buttonLabel: '填一段常见踩坑说法（测红灯）',
        sampleText: '只要是有向无环图没有负权环，不能无限刷分，标准 Dijkstra 贪心选最近点无负环照样算对。'
      },
      {
        kind: 'yellow',
        buttonLabel: '填一段漏前提说法（测黄灯）',
        sampleText: '哪怕零负环 DAG 只有一条负权边，标准 Dijkstra 第一次出堆就把节点锁死进集合 S，漏掉后面负边反超的近道。'
      },
      {
        kind: 'green',
        buttonLabel: '填一段精准复述（测绿灯）',
        sampleText: '零负环只保证最短路存在，标准 Dijkstra 首次出堆即锁死节点无法响应后续负边反超；唯有边权非负才保贪心正确，含负边应改用 Bellman-Ford。'
      }
    ]
  },

  'math-eigen': {
    cardId: 'math-eigen',
    questionTitle: '矩阵的特征值和特征向量除了考试算 det(A−λI)=0，在空间里到底有什么直觉意义？',
    points: [
      {
        label: '前提一 · 非对角耦合拽偏原坐标轴与一般方向',
        keywords: ['偏转', '拧歪', '拽偏', '非对角', '耦合', '坐标轴', '0°', '90°', '一般方向', 'sin'],
        hitHint: '已点明含非对角耦合项时，一般方向乃至原 0°/90° 坐标轴都会发生偏转。',
        missHint: '需先破除错觉：存在非对角耦合项时，原 0°/90° 坐标轴方向同样会被线性变换拽偏。'
      },
      {
        label: '机制二 · 特征主轴方向严格共线纯伸缩 Av=λv',
        keywords: ['共线', '不偏转', '方向不变', '主轴', '特征向量', '伸缩', '缩放', '标量', '45°', '135°', 'av=λv', '脊梁'],
        hitHint: '已讲清落在特征向量主轴上的向量严格共线不偏转，退化为标量伸缩 Av=λv。',
        missHint: '漏掉核心几何意义：唯独特征向量所在主轴在变换前后严格共线，矩阵乘法退化为按 λ 纯伸缩。'
      },
      {
        label: '边界三 · 实特征根存在前提（纯旋转无实主轴）',
        keywords: ['纯旋转', '无实', '没有实', '判别式', '实特征', '复数', '实平面', '实对称', '正交'],
        hitHint: '已补齐实对称矩阵正交主轴与纯旋转矩阵（Δ<0）实空间无不变主轴的存在边界。',
        missHint: '未指出失效边界：仅当判别式 Δ≥0 时实平面才有不变主轴，纯旋转矩阵在实空间一根都没有。'
      }
    ],
    trapPhrases: ['x轴和y轴肯定就是不变主轴', '任何二维矩阵都有两根实主轴', '对称矩阵处处不偏转'],
    sourceReferences: [
      '看懂特征向量，就是在一团拧麻花的线性变换里抓出那几根绝不转向的脊梁。',
      '误以为原坐标轴 0°/90° 天然保持方向不变，或误以为旋转矩阵在实平面上也有不变特征轴。',
      '对对称矩阵 A = [2.2, 0.9; 0.9, 2.2]，输入向量 v 指向哪个角度，输出 Av 才完全不偏转（共线锁定）？'
    ],
    followUpByGrade: {
      green: '闭卷过关！几何直觉追问：为什么实对称矩阵的两根特征主轴（45° 与 135°）总是恰好互相垂直（90° 正交）？',
      yellow: '已抓准共线纯伸缩主轴，再补一句：是不是任意 2×2 矩阵在二维实平面上都一定找得到不变特征主轴？',
      red: '试着把圆环上的向量拖到 90° 纵轴：算出 Av=(0.9, 2.2) 后，输出箭头还留在原来的 y 轴上吗？'
    },
    samples: [
      {
        kind: 'red',
        buttonLabel: '填一段常见踩坑说法（测红灯）',
        sampleText: '既然矩阵对角线都是 2.2，那 x轴和y轴肯定就是不变主轴，而且任何二维矩阵都有两根实主轴。'
      },
      {
        kind: 'yellow',
        buttonLabel: '填一段漏前提说法（测黄灯）',
        sampleText: '因为存在非对角耦合项，0° 和 90° 坐标轴都会被拽偏，只有落在 45°/135° 特征向量主轴上才共线纯伸缩。'
      },
      {
        kind: 'green',
        buttonLabel: '填一段精准复述（测绿灯）',
        sampleText: '非对角耦合会把原坐标轴拽偏，唯有落在 45°/135° 特征主轴上的向量才严格共线并按 λ 纯伸缩；且实对称矩阵主轴正交，纯旋转矩阵则无实主轴。'
      }
    ]
  },

  'hot-ai-junior': {
    cardId: 'hot-ai-junior',
    questionTitle: 'AI 编程工具大规模普及后，初级程序员的岗位会消失还是迎来门槛重构？',
    points: [
      {
        label: '前提杆一 · 长尾软件需求价格弹性（杰文斯效应）',
        keywords: ['弹性', '长尾', '杰文斯', '新项目', '新增需求', '扩容', '成本下降', '付不起', '增量'],
        hitHint: '已纳入开发成本下降能否激发长尾新项目（杰文斯需求弹性）前提。',
        missHint: '漏掉前提杆 P1：研发成本下降是否激发海量中小企业长尾数字化增量需求。'
      },
      {
        label: '前提杆二 · 生产容错与线上事故人类追责门槛',
        keywords: ['追责', '兜底', '事故', '容错', '把关', '验收', '线上', '生产环境', '责任', '边界'],
        hitHint: '已纳入生产系统容错率与线上事故仍需人类工程师验收兜底前提。',
        missHint: '漏掉前提杆 P2：核心生产链路事故无法由 AI 背锅，仍需人类工程师把关验收。'
      },
      {
        label: '反转边界 · 纯样板 CRUD 占比决定萎缩或重构',
        keywords: ['crud', '样板', '搬砖', '模板', '增删改查', '存量', '缩编', '反转', '转型', '重构'],
        hitHint: '已点明纯样板 CRUD 占比过高且总需求锁死时岗位萎缩、反之升级为边界验收官的反转线。',
        missHint: '漏掉前提杆 P3 与反转线：若业务全是纯重复 CRUD 且存量锁死则缩编，反之转向架构与验收。'
      }
    ],
    trapPhrases: ['初级程序员100%归零', '计算机专业明年就可以直接撤销', '初级岗100%消失', '完全不需要人类程序员'],
    sourceReferences: [
      '工具消灭的从来不是年轻工程师，而是把背诵模板当护城河的旧分工。',
      '把软件开发简化为孤立的敲语法工时，忽略了长尾需求价格弹性与生产环境事故追责边界才是决定岗位存亡的关键拨杆。',
      '把两派高赞拆成3根前提拨杆实测：仅当假设软件总需求锁死+纯CRUD占80%+零线上追责时初级岗才会萎缩。'
    ],
    followUpByGrade: {
      green: '闭卷过关！结合两派核心前提（需求扩张 vs 编制收缩）的分歧：你所在细分领域更接近“长尾增量爆发”还是“存量控编”？',
      yellow: '已抓到部分核心变量，对照 6 节点前提图补齐最后一根杆：什么业务结构下大厂校招确实会先缩编？',
      red: '跳出“AI 三秒写代码=岗位归零”的静态外推：结合左侧 3 根前提杆想想，写完代码后线上出故障谁来兜底？'
    },
    samples: [
      {
        kind: 'red',
        buttonLabel: '填一段常见踩坑说法（测红灯）',
        sampleText: 'AI 三秒钟就能写完几百行代码，初级程序员100%归零，计算机专业明年就可以直接撤销了。'
      },
      {
        kind: 'yellow',
        buttonLabel: '填一段漏前提说法（测黄灯）',
        sampleText: '开发成本下降会释放过去付不起的长尾软件增量需求，而且生产环境出线上事故还需要人类工程师验收兜底。'
      },
      {
        kind: 'green',
        buttonLabel: '填一段精准复述（测绿灯）',
        sampleText: '初级岗走向取决于三根前提：若长尾软件需求弹性释放且生产事故需人类追责兜底，岗位会升级为验收把关；唯独存量锁死且全是纯样板 CRUD 搬砖时才会缩编。'
      }
    ]
  },

  'hot-ev-war': {
    cardId: 'hot-ev-war',
    questionTitle: '新能源汽车价格战持续白热化，长期看究竟利好普通消费者还是少数头部车企？',
    points: [
      {
        label: '前提杆一 · 降价源于电池与规模真降本比例',
        keywords: ['电池', '碳酸锂', '规模', '真降本', '良率', '技术降本', '成本下行', '技术普惠'],
        hitHint: '已纳入降价来自技术/原材料真降本还是亏现金硬撑的前提。',
        missHint: '漏掉前提杆 P1：需区分降价是源于电池与规模化真降本，还是恶性贴钱肉搏。'
      },
      {
        label: '前提杆二 · 车企退市断供与全周期残值风险',
        keywords: ['退市', '断供', '烂尾', '售后', '维保', '残值', '保费', '8年', '全周期', '耐用品'],
        hitHint: '已纳入耐用品 8 年持有周期内的品牌退市售后断供与二手残值风险。',
        missHint: '漏掉前提杆 P2：汽车是 8–10 年耐用品，买中退市边缘品牌会遭遇售后断供与残值腰斩。'
      },
      {
        label: '反转边界 · 供应链压价折损与头尾部品牌分化',
        keywords: ['供应链', '零部件', '账期', '压价', '减配', '用料', '头部', '尾部', '分化', '反转'],
        hitHint: '已讲清买稳健头部享真降本利好、买压榨供应链的边缘品牌反遭反噬的反转边界。',
        missHint: '漏掉前提杆 P3 与分化结论：供应链极限压价会带来隐性折损，买头部真降本赚、买尾部退市亏。'
      }
    ],
    trapPhrases: ['消费者闭眼买就永远稳赚不赔', '只要降价消费者就100%稳赚'],
    sourceReferences: [
      '快消品降价看小票，十年耐用品降价得看五年后谁还给你供配件。',
      '把 8 年耐用品当成一锤子快消品，漏算了品牌退市售后断供、二手残值折损与供应链极限压价带来的隐性成本。'
    ],
    followUpByGrade: {
      green: '闭卷过关！买车实操追问：面对同价位降价 3 万的两款车型，你会查哪两个指标来排除“烂尾车”隐性成本？',
      yellow: '已意识到耐用品维保或真降本，再补齐第 3 根前提杆：上游零部件超长账期压价会怎样传导给车主？',
      red: '汽车不是买完即走的一锤子快消品：如果省了 2 万块却在 3 年后遇到车企退市断供配件，全周期账面还赚吗？'
    },
    samples: [
      {
        kind: 'red',
        buttonLabel: '填一段常见踩坑说法（测红灯）',
        sampleText: '只要车企打价格战降价，消费者闭眼买就永远稳赚不赔，根本不用管车企退不退市。'
      },
      {
        kind: 'yellow',
        buttonLabel: '填一段漏前提说法（测黄灯）',
        sampleText: '如果降价来自电池成本下行和规模真降本确实利好，但汽车要用八年，车企退市会导致售后断供和残值暴跌。'
      },
      {
        kind: 'green',
        buttonLabel: '填一段精准复述（测绿灯）',
        sampleText: '价格战净福利取决于三项前提：技术与电池真降本配稳健头部车企确实让利消费者；但若靠极限压榨供应链账期且品牌退市断供，残值与维保反噬会吞没新车降幅。'
      }
    ]
  },

  'hot-rto': {
    cardId: 'hot-rto',
    questionTitle: '远程办公工具已经如此成熟，为什么国内外科技大厂纷纷强制员工重返办公室（RTO）？',
    points: [
      {
        label: '前提杆一 · 业务 0→1 模糊探索与带教耦合密度',
        keywords: ['0→1', '0到1', '白板', '探索', '带新人', '带教', '耦合', '暗默知识', '非正式', '碰撞'],
        hitHint: '已纳入高耦合 0→1 创新试错与新人带教对线下白板碰撞的真实需求。',
        missHint: '漏掉前提杆 P1：需区分团队处于 0→1 模糊创新高频白板期，还是成熟模块独立交付期。'
      },
      {
        label: '前提杆二 · 跨地域到岗仍开线上视频会空转率',
        keywords: ['异地', '跨城', '跨地域', '视频会', '线上会', '网会', '耳机', '分布式', '空转'],
        hitHint: '已点明分布式团队坐进工位仍戴耳机开跨城视频会的协作空转。',
        missHint: '漏掉前提杆 P2：若团队本身跨城分布，到工位依然全天开线上会，线下协同收益即归零。'
      },
      {
        label: '反转边界 · 通勤损耗与零赔偿隐性缩编动机',
        keywords: ['通勤', '裁员', '缩编', '控编', 'n+1', '离职', '过滤', '反转', '损耗'],
        hitHint: '已补齐长通勤损耗压倒收益时，强制 RTO 实质转为零赔偿软性缩编过滤器的边界。',
        missHint: '漏掉前提杆 P3 与动机反转：叠加高昂通勤损耗与控编压力时，RTO 净效率转负且隐性缩编占主导。'
      }
    ],
    trapPhrases: ['100%只是老板想看着你满足控制欲', '线下办公在任何岗位都全面碾压'],
    sourceReferences: [
      '如果走进办公室的第一件事是戴上耳机连异地会议室，那通勤消耗的就是纯粹的社会无谓损失。',
      '忽视任务耦合度与跨地域工位错配：让分布式成熟维护团队每天挤 2 小时地铁去工位开视频会，净产出必然为负。'
    ],
    followUpByGrade: {
      green: '闭卷过关！组织诊断追问：若让你给混合办公定一条客观分界规则，哪类会议必须线下、哪类交付严禁强制坐班？',
      yellow: '已看清部分协作与通勤矛盾，再补齐最后一根杆：什么组织信号最能暴露 RTO 其实是“省 N+1 软性控编”？',
      red: '避免非黑即白一刀切：对比“同层 5 人早期 0→1 创业队”与“跨三城成熟维护组”，五天坐班的净效应一样吗？'
    },
    samples: [
      {
        kind: 'red',
        buttonLabel: '填一段常见踩坑说法（测红灯）',
        sampleText: '不管什么研发岗位，强制坐班100%只是老板想看着你满足控制欲，线下协作没有任何正面作用。'
      },
      {
        kind: 'yellow',
        buttonLabel: '填一段漏前提说法（测黄灯）',
        sampleText: '早期 0→1 创新和带新人确实需要线下白板碰撞，但如果团队跨城到工位还得戴耳机开视频会就是纯空转。'
      },
      {
        kind: 'green',
        buttonLabel: '填一段精准复述（测绿灯）',
        sampleText: '同地短通勤且处于 0→1 高耦合探索期时线下白板确实提效；一旦跨城团队到岗仍开视频会且叠加长通勤损耗，协作净收益转负，实为省赔偿的隐性缩编。'
      }
    ]
  }
};

const STOP_SEGMENTS = new Set([
  '核心',
  '现实',
  '真实',
  '正向',
  '负向',
  '比例',
  '占比',
  '程度',
  '强度',
  '门槛',
  '业务',
  '当前',
  '前提',
  '条件',
  '驱动',
  '约束',
  '折价',
  '风险',
  '问题',
  '知乎',
  '讨论',
  '高赞'
]);

function extractDynamicKeywords(phrase: string): string[] {
  const clean = phrase.replace(/[（(][^）)]*[）)]/g, ' ').trim();
  const rawParts = clean
    .split(/[\s/、·,，:：\-—与和及或的之]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const tokens = new Set<string>();
  for (const part of rawParts) {
    if (!STOP_SEGMENTS.has(part) && part.length <= 6) {
      tokens.add(part.toLowerCase());
    }
    // Also extract 2-char Chinese sub-anchors for compound phrases >= 4 chars
    const cjk = part.replace(/[^\u4e00-\u9fa5]/g, '');
    if (cjk.length >= 4) {
      const head = cjk.slice(0, 2);
      const tail = cjk.slice(-2);
      if (!STOP_SEGMENTS.has(head)) tokens.add(head);
      if (!STOP_SEGMENTS.has(tail)) tokens.add(tail);
    }
  }

  if (tokens.size === 0 && clean.length >= 2) {
    tokens.add(clean.slice(0, Math.min(4, clean.length)).toLowerCase());
  }
  return Array.from(tokens).slice(0, 8);
}

function shortLeverTitle(raw: string, fallback: string): string {
  const base = (raw || fallback).split(/[（(]/)[0].trim();
  return Array.from(base).slice(0, 18).join('') || fallback;
}

export function resolveCardAlias(cardId: string, useSisterDuration = false): string {
  const id = (cardId || '').trim().toLowerCase();
  if (useSisterDuration || id === 'duration' || id === 'finance-duration' || id === 'cart-02-duration') {
    return 'finance-duration';
  }
  if (id === 'bayes' || id === 'prob-bayes' || id === 'cart-01') return 'prob-bayes';
  if (id === 'multiplier' || id === 'finance-rrr' || id === 'cart-02') return 'finance-rrr';
  if (id === 'dijkstra' || id === 'cs-dijkstra' || id === 'cart-03') return 'cs-dijkstra';
  if (id === 'eigen' || id === 'math-eigen' || id === 'cart-04') return 'math-eigen';
  if (id === 'hot-ai-junior') return 'hot-ai-junior';
  if (id === 'hot-ev-war') return 'hot-ev-war';
  if (id === 'hot-rto') return 'hot-rto';
  return cardId || 'custom-counterfactual';
}

/**
 * Builds a complete 3-point recall rubric + 3 quick judge sample chips for ANY built-in
 * or live/offline dynamic CART 05 topic based on its 3 premise levers!
 */
export function buildRubricForTopic(topic: ZhiLabTopic, useSisterDuration = false): CardRecallRubric {
  const resolved = resolveCardAlias(topic.id, useSisterDuration);
  if (BUILTIN_RUBRICS[resolved]) {
    return BUILTIN_RUBRICS[resolved];
  }

  const levers = topic.counterfactualSpec?.levers;
  const customPts =
    topic.recallPoints && topic.recallPoints.length === 3 && topic.recallPoints.every((p) => p && p.trim())
      ? topic.recallPoints
      : null;

  const p1Raw = customPts?.[0] || levers?.[0]?.label || '增量红利弹性';
  const p2Raw = customPts?.[1] || levers?.[1]?.label || '现实转换摩擦成本';
  const p3Raw = customPts?.[2] || levers?.[2]?.label || '样本幸存者偏差';

  const l1 = shortLeverTitle(p1Raw, '增量红利弹性');
  const l2 = shortLeverTitle(p2Raw, '现实转换摩擦成本');
  const l3 = shortLeverTitle(p3Raw, '临界反转边界');

  const kw1 = [
    ...extractDynamicKeywords(p1Raw),
    ...extractDynamicKeywords(levers?.[0]?.label || ''),
    '红利',
    '增量',
    '降本',
    '收益',
    '效率'
  ];
  const kw2 = [
    ...extractDynamicKeywords(p2Raw),
    ...extractDynamicKeywords(levers?.[1]?.label || ''),
    '摩擦',
    '成本',
    '风险',
    '断供',
    '残值',
    '代价',
    '阻力'
  ];
  const kw3 = [
    ...extractDynamicKeywords(p3Raw),
    ...extractDynamicKeywords(levers?.[2]?.label || ''),
    '幸存者',
    '偏差',
    '反转',
    '临界',
    '边界',
    '分化',
    '取决于',
    '切换'
  ];

  return {
    cardId: topic.id,
    questionTitle: topic.questionTitle,
    points: [
      {
        label: `要点一 · ${l1}`,
        keywords: Array.from(new Set(kw1)),
        hitHint: `已点明核心前提「${l1}」对正方结论的支撑。`,
        missHint: `漏掉要点一：需说明「${l1}」充足时支持派才成立。`
      },
      {
        label: `要点二 · ${l2}`,
        keywords: Array.from(new Set(kw2)),
        hitHint: `已计入现实约束「${l2}」对长期结果的折损。`,
        missHint: `漏掉要点二：需计入「${l2}」偏高时对纸面收益的侵蚀。`
      },
      {
        label: `反转边界 · ${l3}`,
        keywords: Array.from(new Set(kw3)),
        hitHint: `已讲清「${l3}」越过临界线令正反两派易位的边界。`,
        missHint: `未指出反转边界：当「${l3}」显著放大越过 50% 临界线时，审慎反方即反超占优。`
      }
    ],
    trapPhrases: ['非黑即白', '根本不用看约束前提', '无条件100%成立', '100%稳赚不赔', '闭眼买就永远稳赚'],
    sourceReferences: [
      topic.falsifyTarget.aphorism,
      topic.falsifyTarget.trapSummary,
      topic.falsifyTarget.commentDraft,
      topic.zhidaOneLiner || '',
      topic.camps[0]?.coreClaim || ''
    ].filter(Boolean),
    followUpByGrade: {
      green: `闭卷过关！对照 6 节点前提小图：在你的真实处境里，「${l1}」与「${l2}」哪一根拨杆权重更大？`,
      yellow: `已抓到前两项关键变量，再补最后一块拼图：「${l3}」越过什么临界情形会让正反派结论当场反转？`,
      red: `别急着非黑即白站队结论：试着结合「${l1}」「${l2}」「${l3}」三条要点，写出两派各自成立的条件。`
    },
    samples: [
      {
        kind: 'red',
        buttonLabel: '填一段常见踩坑说法（测红灯）',
        sampleText: '这件事非黑即白，根本不用看约束前提，单边结论在任何场景下都无条件100%成立。'
      },
      {
        kind: 'yellow',
        buttonLabel: '填一段漏前提说法（测黄灯）',
        sampleText: `这要看「${l1}」带来的正向空间够不够大，同时还得扣除「${l2}」造成的现实风险与阻力。`
      },
      {
        kind: 'green',
        buttonLabel: '填一段精准复述（测绿灯）',
        sampleText: `结论取决于三条前提：唯有「${l1}」充足且「${l2}」可控时正方才占优；一旦「${l3}」放大越过临界线，反方结论即刻反转成立。`
      }
    ]
  };
}

export function buildRubricFromRequest(req: RecallEvalRequest): CardRecallRubric {
  const resolved = resolveCardAlias(req.cardId);
  const base = BUILTIN_RUBRICS[resolved];

  if (base && (!req.requiredPoints || req.requiredPoints.length < 3)) {
    return {
      ...base,
      questionTitle: req.questionTitle || base.questionTitle,
      trapPhrases: req.trapKeywords?.length ? [...base.trapPhrases, ...req.trapKeywords] : base.trapPhrases,
      sourceReferences: req.sourceReference ? [...base.sourceReferences, req.sourceReference] : base.sourceReferences
    };
  }

  const rawPoints =
    req.requiredPoints && req.requiredPoints.length >= 3
      ? req.requiredPoints.slice(0, 3)
      : req.levers && req.levers.length >= 3
        ? req.levers.slice(0, 3)
        : ['核心前提一（增量驱动）', '核心前提二（现实摩擦）', '临界反转条件（两派易位）'];

  const builtPoints = rawPoints.map((rp, idx) => {
    const cleanTitle = shortLeverTitle(rp, `核心要点 ${idx + 1}`);
    const kws = extractDynamicKeywords(rp);
    if (idx === 2) {
      kws.push('反转', '临界', '边界', '取决于', '切换');
    }
    const basePt = base?.points[idx];
    const mergedKws = Array.from(new Set([...(basePt?.keywords ?? []), ...kws]));
    return {
      label: basePt?.label && resolved in BUILTIN_RUBRICS ? basePt.label : `要点 ${idx + 1} · ${cleanTitle}`,
      keywords: mergedKws,
      hitHint: `已准确覆盖「${cleanTitle}」。`,
      missHint: `未覆盖关键前提：「${cleanTitle}」。`
    };
  }) as [RecallPointSpec, RecallPointSpec, RecallPointSpec];

  return {
    cardId: resolved,
    questionTitle: req.questionTitle || base?.questionTitle || '知乎争议议题前提核验',
    points: builtPoints,
    trapPhrases: [
      ...(base?.trapPhrases ?? ['非黑即白', '根本不用看约束前提', '无条件100%成立']),
      ...(req.trapKeywords ?? [])
    ],
    sourceReferences: [
      ...(base?.sourceReferences ?? []),
      ...(req.sourceReference ? [req.sourceReference] : [])
    ],
    followUpByGrade: base?.followUpByGrade ?? {
      green: '闭卷过关！你已用自己的话完整串起结论与三条反转前提。',
      yellow: '已命中主要前提，建议用自己的话再补齐第三条反转边界条件。',
      red: '建议对照实验台三根参数杆，先抓出让正反两派结论翻转的临界前提。'
    },
    samples: base?.samples ?? [
      {
        kind: 'red',
        buttonLabel: '填一段常见踩坑说法（测红灯）',
        sampleText: '这件事非黑即白，根本不用看约束前提，单边结论在所有场景下无条件100%成立。'
      },
      {
        kind: 'yellow',
        buttonLabel: '填一段漏前提说法（测黄灯）',
        sampleText: `结论需要同时考虑「${shortLeverTitle(rawPoints[0], '前提一')}」与「${shortLeverTitle(rawPoints[1], '前提二')}」两方面影响。`
      },
      {
        kind: 'green',
        buttonLabel: '填一段精准复述（测绿灯）',
        sampleText: `当「${shortLeverTitle(rawPoints[0], '前提一')}」充足且「${shortLeverTitle(rawPoints[1], '前提二')}」受控时正方成立，一旦「${shortLeverTitle(rawPoints[2], '前提三')}」越过临界线结论即刻反转。`
      }
    ]
  };
}

/**
 * Pure 0-model, 0-latency deterministic Closed-Book Recall Scoring Engine.
 * Works identically on server (`POST /api/tutor/recall`) and browser fallback.
 */
export function evaluateRecallByRules(req: RecallEvalRequest): RecallEvalResponse {
  const rubric = buildRubricFromRequest(req);
  const rawRecall = String(req.userRecall ?? '').trim();
  const charCount = countMeaningfulChars(rawRecall);

  if (charCount < 4) {
    const emptyPoints = rubric.points.map((pt) => ({
      label: pt.label,
      status: 'miss' as const,
      hint: pt.missHint
    })) as [RecallPointEvaluation, RecallPointEvaluation, RecallPointEvaluation];

    return {
      ok: true,
      cardId: rubric.cardId,
      grade: 'red',
      gradeLabel: '待输入复述 · 请用 1–2 句话讲清前提',
      points: emptyPoints,
      summary: '输入为空或过短（不足 4 个有效字符）：请用 1–2 句自己的话写出结论与反转前提，或点上方 3 枚样句芯片秒测。',
      modeState: 'empty',
      coachingNote: rubric.followUpByGrade.red,
      quotaProtected: true,
      degraded: false,
      copiedDetected: false,
      trapTriggered: false,
      isEmptyInput: true,
      hitCount: 0,
      evaluationSource: 'deterministic_rules'
    };
  }

  const copiedDetected = detectVerbatimCopy(rawRecall, rubric.sourceReferences);
  const trapTriggered = hasUnnegatedTrap(rawRecall, rubric.trapPhrases);

  let hitCount = 0;
  const evaluatedPoints = rubric.points.map((pt) => {
    const matched = matchesPointKeywords(rawRecall, pt.keywords);
    if (matched) {
      hitCount++;
      if (copiedDetected) {
        return {
          label: pt.label,
          status: 'partial' as const,
          hint: '命中字面词但与提示原句高度重合，请换成自己的话重述反转边界。'
        };
      }
      return {
        label: pt.label,
        status: 'hit' as const,
        hint: pt.hitHint
      };
    }
    return {
      label: pt.label,
      status: 'miss' as const,
      hint: pt.missHint
    };
  }) as [RecallPointEvaluation, RecallPointEvaluation, RecallPointEvaluation];

  let grade: RecallGrade;
  let gradeLabel: string;
  let summary: string;

  if (trapTriggered && hitCount < 3) {
    grade = 'red';
    gradeLabel = '红灯预警 · 踩中高频直觉误区';
    summary = '复述落入了评论区高频直觉误区，尚未抓出决定结论成立的隐含前提与反转阈值。';
  } else if (hitCount === 3 && !copiedDetected) {
    grade = 'green';
    gradeLabel = '绿灯过关 · 三要点齐备（真实掌握）';
    summary = '精准过关：已用自己的话完整讲清核心结论、作用机制与前提反转边界（3/3 要点齐备）。';
  } else if (copiedDetected && hitCount >= 2) {
    grade = 'yellow';
    gradeLabel = '黄灯提醒 · 偏机械照抄原句';
    summary = '检测到与卡片提示原句高度重合（机械复读）：请脱开原句措辞，用 1–2 句大白话讲清何时结论会反转。';
  } else if (hitCount === 2) {
    grade = 'yellow';
    gradeLabel = '黄灯提醒 · 漏掉 1 项关键反转前提';
    const missed = evaluatedPoints.find((p) => p.status === 'miss');
    summary = `已抓住 2/3 核心要点，但漏掉了「${missed ? missed.label.replace(/^[^·]+·\s*/, '') : '反转边界'}」，补齐后即可闭环。`;
  } else {
    grade = 'red';
    gradeLabel = '红灯预警 · 缺失核心前提要点';
    summary = `仅覆盖 ${hitCount}/3 项关键前提：尚未讲出支撑结论与触发反转的核心变量，请结合下方逐点提示补正。`;
  }

  return {
    ok: true,
    cardId: rubric.cardId,
    grade,
    gradeLabel,
    points: evaluatedPoints,
    summary,
    modeState: 'success',
    coachingNote: rubric.followUpByGrade[grade],
    quotaProtected: true,
    degraded: false,
    copiedDetected,
    trapTriggered,
    isEmptyInput: false,
    hitCount,
    evaluationSource: 'deterministic_rules'
  };
}
