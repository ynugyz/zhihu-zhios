import type {
  ClaimSource,
  FallacySource,
  ZhiLabTopic,
  ZhihuCollectionItem,
  ZhihuHotItem,
  ZhihuSearchItem
} from '../../shared/contracts.js';

function zhihuSearchUrl(query: string): string {
  return `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(query.trim())}`;
}

export const EVERGREEN_TOPICS: ZhiLabTopic[] = [
  {
    id: 'prob-bayes',
    category: '概率·认知热议',
    featured: true,
    isDemoSample: true,
    claimSource: 'demo_sample',
    shortTitle: '99% 准确率体检阳性 ≠ 确诊',
    questionTitle: '罕见病检测准确率高达 99% 测出阳性，为什么真患病概率可能连 10% 都不到？',
    questionUrl: zhihuSearchUrl('罕见病检测准确率高达 99% 测出阳性，为什么真患病概率可能连 10% 都不到？'),
    heatLabel: '精选演示样本',
    divergenceTag: '先验基率 P(D) vs 单次检出灵敏度',
    labKind: 'bayes',
    plateNo: 'PLATE I',
    plateTitle: '贝叶斯基率面积图与超低先验微缩放大镜',
    plateSubtitleEn: 'Bayes Base-Rate Area & Ultra-Low Prior Micro-Width Callout',
    camps: [
      {
        id: 'bayes-camp-1',
        campTag: '流行病学·基率派',
        authorName: '流行病学视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '4',
        url: zhihuSearchUrl('罕见病检测准确率高达 99% 测出阳性，为什么真患病概率可能连 10% 都不到？'),
        coreClaim: '单看 99% 准确率毫无意义：当罕见病先验发病率仅 0.1% 时，每万人里 9990 个健康人按 1% 误报就会制造约 100 个假阳性，把仅有的 10 个真患者彻底淹没。',
        hiddenPremise: '受检者属于无症状普通人群随机筛查（先验基率 P(D) ≈ 0.1% 极低）',
        claimSource: 'demo_sample'
      },
      {
        id: 'bayes-camp-2',
        campTag: '门诊分诊·高危派',
        authorName: '临床分诊视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '3',
        url: zhihuSearchUrl('罕见病检测准确率高达 99% 测出阳性，为什么真患病概率可能连 10% 都不到？'),
        coreClaim: '临床上医生绝不会把阳性当 9% 看待，因为走到专科做这项检查的人往往已有典型症状或家族史，先验早就超过 10%，此时一次阳性真患病率高达 90%！',
        hiddenPremise: '门诊预筛选已将受检人群先验基率 P(D) 抬升至 ≥ 10%，或已完成独立二次复检',
        claimSource: 'demo_sample'
      },
      {
        id: 'bayes-camp-3',
        campTag: '直觉经验·误读派',
        authorName: '常见直觉样本',
        authorHeadline: '演示样本 · 常见直觉误区',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '2',
        url: zhihuSearchUrl('罕见病检测准确率高达 99% 测出阳性，为什么真患病概率可能连 10% 都不到？'),
        coreClaim: '试剂盒说明书白纸黑字写着灵敏度 99%、特异度 99%，既然查出来是阳性，那不就是 99% 概率生病、只剩 1% 机器出错吗？',
        hiddenPremise: '偷偷把 P(+ | 患病) 与 P(患病 | +) 划等号（仅在先验恰好 50% 时才碰巧相等）',
        claimSource: 'demo_sample'
      }
    ],
    commentFallacy: {
      quote: '试剂盒准确率都 99% 了，测出阳性怎么可能才 9% 真得病？肯定就是 99% 概率确诊！',
      likes: 0,
      flawTag: '基率忽略谬误 · 混淆 P(+|D) 与后验 P(D|+)',
      source: 'demo_sample'
    },
    betConfig: {
      prompt: '1 秒直觉押注：普通人普筛（发病率 0.1%、双 99% 精度）拿到一张阳性单，真患病率大约多少？',
      unit: '%',
      options: [
        { id: 'b99', label: '≈ 95% 几乎确诊', sub: '相信 99% 仪器精度', numericValue: 0.95, isCommonTrap: true },
        { id: 'b50', label: '≈ 50% 对半开', sub: '真阳假阳五五开', numericValue: 0.50, isCommonTrap: true },
        { id: 'b09', label: '< 10% 多半误报', sub: '极低基率稀释后验', numericValue: 0.09 }
      ]
    },
    falsifyTarget: {
      trapSummary: '把检验灵敏度 P(+|D)=99% 直接当成阳性后验概率 P(D|+)，忽略了 99.9% 健康基数乘以 1% 误报率产生的庞大假阳性分母。',
      verifiedCampIndex: 0,
      boundaryFormula: 'P(D|+) = TP / (TP + FP) = (0.001×0.99) / (0.001×0.99 + 0.999×0.01) = 9.02%',
      aphorism: '脱离先验基率谈检出率，所有高精度筛查都会变成制造焦虑的假阳性放大器。',
      commentDraft: '用实验面积图实测了边界：灵敏度99%、误报率1%下，若属无症状普筛(先验0.1%)，每万人9.9真阳vs99.9假阳，真患病率仅9.02%；唯独门诊高危人群(先验≥10%)或独立复检，后验才超90%。两派分歧全在先验P(D)！'
    }
  },
  {
    id: 'finance-rrr',
    category: '金融·宏观热议',
    featured: true,
    isDemoSample: true,
    claimSource: 'demo_sample',
    shortTitle: '央行降准 0.5% ≠ 理论乘数漫灌',
    questionTitle: '央行降准 0.5%，为什么市场并不会立刻多出理论乘数倍的大水漫灌？',
    questionUrl: zhihuSearchUrl('央行降准 0.5%，为什么市场并不会立刻多出理论乘数倍的大水漫灌？'),
    heatLabel: '精选演示样本',
    divergenceTag: '教科书 1/r_d 上限 vs 商业银行超储率 r_e 惜贷',
    labKind: 'multiplier',
    plateNo: 'PLATE II',
    plateTitle: '商业银行 T 型账与多倍存款创造乘数',
    plateSubtitleEn: 'Bank T-Account & Multi-Round Deposit Creation Multiplier',
    sisterLab: {
      kind: 'duration',
      plateNo: 'PLATE II-B',
      title: '债券久期切线与正凸性红利（F = 1,000）',
      subtitleEn: 'Bond Duration Tangent & Positive Convexity Bonus',
      switchLabel: '切姊妹图版：降息与长债久期凸性 →',
      backLabel: '← 切回：降准 T 型账与货币乘数',
      questionSub: '延伸热议：降息 200bp 时，为什么 30 年长债实际涨幅比「修正久期 × Δy」算出来的还要多一块红利？'
    },
    camps: [
      {
        id: 'fin-camp-1',
        campTag: '货币银行·内生信用派',
        authorName: '内生信用视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '4',
        url: zhihuSearchUrl('央行降准 0.5%，为什么市场并不会立刻多出理论乘数倍的大水漫灌？'),
        coreClaim: '降准只是把商业银行被冻结的法定准备金挪进超额准备金账户（资产端内部换科目），如果实体信贷需求弱、银行惜贷囤积超储 r_e，资金根本出不了银行间市场！',
        hiddenPremise: '完整乘数 m = (1+c)/(r_d + r_e + c) 受商业银行超储率 r_e 与实体有效融资需求硬约束',
        claimSource: 'demo_sample'
      },
      {
        id: 'fin-camp-2',
        campTag: '总量宽松·信号传导派',
        authorName: '信号传导视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '3',
        url: zhihuSearchUrl('央行降准 0.5%，为什么市场并不会立刻多出理论乘数倍的大水漫灌？'),
        coreClaim: '降准释放长期零成本负债，显著压低银行资金成本与长端国债收益率，只要按 8% 法定准备金率顺畅放贷，长期仍具备近 6–8 倍信用扩张潜力。',
        hiddenPremise: '假设银行将新增可用头寸全额放贷（超储率 r_e → 2% 低位）且公众现金漏损率 c 温和稳定',
        claimSource: 'demo_sample'
      },
      {
        id: 'fin-camp-3',
        campTag: '自媒体·简单倒数派',
        authorName: '常见直觉样本',
        authorHeadline: '演示样本 · 常见直觉误区',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '1',
        url: zhihuSearchUrl('央行降准 0.5%，为什么市场并不会立刻多出理论乘数倍的大水漫灌？'),
        coreClaim: '课本公式明摆着货币乘数 = 1 / 法定准备金率，现在准备金率降到 10% 以内，释放 1 万亿基础货币肯定直接印出 10 万亿进楼市股市啊！',
        hiddenPremise: '把极端理想上限 1/r_d（要求 r_e=0 且 c=0）误当成现实自动兑现的恒等式',
        claimSource: 'demo_sample'
      }
    ],
    commentFallacy: {
      quote: '准备金率 10% 乘数就是 10 倍，降准释放 1000 亿等于直接往社会撒钱 1 万亿，现金马上要贬值了！',
      likes: 0,
      flawTag: '外生乘数幻觉 · 忽略超额准备金 r_e 与现金漏损 c',
      source: 'demo_sample'
    },
    betConfig: {
      prompt: '1 秒直觉押注：法定准备金率 r_d=10%，但遭遇银行惜贷（超储 r_e=25%、持现漏损 c=10%），真实货币乘数还剩几倍？',
      unit: '×',
      options: [
        { id: 'm10', label: '≈ 10.0× 满额放大', sub: '按教科书简式 1/r_d', numericValue: 10.0, isCommonTrap: true },
        { id: 'm65', label: '≈ 6.5× 小幅打折', sub: '只扣少量摩擦', numericValue: 6.5, isCommonTrap: true },
        { id: 'm25', label: '< 3.0× 信用塌陷', sub: '超储惜贷吞噬乘数', numericValue: 2.44 }
      ]
    },
    falsifyTarget: {
      trapSummary: '机械套用教科书极端简式 m = 1/r_d = 10×，忽视了当银行惜贷囤积超额准备金 r_e 时，派生存款链条在前 3 轮就急剧衰减。',
      verifiedCampIndex: 0,
      boundaryFormula: 'm = (1 + c) / (r_d + r_e + c) · 当 r_d=10%, r_e=28%, c=10% 时 m 跌至 2.29×（较 1/r_d 缩水 77%）',
      aphorism: '央行能给商业银行松绑准备金，却无法强迫资产负债表受损的部门开口借钱。',
      commentDraft: '用银行T型账实测：教科书1/r_d=10倍仅在零超储+零漏损下成立。一旦信贷偏弱、银行囤积超储(r_e=25%,c=10%)，真实乘数m=(1+c)/(r_d+r_e+c)即跌至2.44倍，宽货币≠宽信用。'
    }
  },
  {
    id: 'cs-dijkstra',
    category: '算法·CS 热议',
    featured: true,
    isDemoSample: true,
    claimSource: 'demo_sample',
    shortTitle: '无负环仅 1 条负边击穿 Dijkstra',
    questionTitle: '图里明明没有负权环，只出现一条负权边，Dijkstra 为什么还是会算错？',
    questionUrl: zhihuSearchUrl('图里明明没有负权环，只出现一条负权边，Dijkstra 为什么还是会算错？'),
    heatLabel: '精选演示样本',
    divergenceTag: '单次出堆贪心锁死集合 S vs 负边事后抄近道',
    labKind: 'dijkstra',
    plateNo: 'PLATE III',
    plateTitle: 'Dijkstra 贪心定型 vs 负权边反例与 Bellman-Ford 松弛对照',
    plateSubtitleEn: 'Greedy S-Finalization Breach vs. Bellman-Ford Relaxation',
    camps: [
      {
        id: 'dij-camp-1',
        campTag: '算法理论·不变量派',
        authorName: '算法不变量视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '4',
        url: zhihuSearchUrl('图里明明没有负权环，只出现一条负权边，Dijkstra 为什么还是会算错？'),
        coreClaim: '标准 Dijkstra 快就快在「每个点第一次从优先队列弹出时，立即锁死最短路永不返工」——这依赖所有后续路径越走越长（w ≥ 0）。哪怕在零环 DAG 里放一条负边，晚出堆的远点也能借负边事后反超已锁死的点！',
        hiddenPremise: '标准单次出堆实现一旦将顶点 B 并入已定型集合 S，后续即使上游更新也绝不再重展 B 的出边',
        claimSource: 'demo_sample'
      },
      {
        id: 'dij-camp-2',
        campTag: '工程刷题·允许重入堆派',
        authorName: '重入队列视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '3',
        url: zhihuSearchUrl('图里明明没有负权环，只出现一条负权边，Dijkstra 为什么还是会算错？'),
        coreClaim: '平时部分优先队列模板遇到更小距离就重新塞回堆里，没负环时跑结果看似是对的，但很多人没分清「教科书不重入 Dijkstra」和「退化成指数级 SPFA 变体」的区别。',
        hiddenPremise: '删掉了 vis[u] 锁死集合 S（算法已不再是 O((V+E)logV) 的 Dijkstra，构造负边链可卡成 O(2^V) 指数爆炸）',
        claimSource: 'demo_sample'
      }
    ],
    commentFallacy: {
      quote: '负权边只有形成负权环能无限刷分才会错吧？只要是有向无环图（DAG），贪心选当前最近点怎么可能翻车？',
      likes: 0,
      flawTag: '混淆「最短路存在性（无负环）」与「贪心单调前提（边权非负）」',
      source: 'demo_sample'
    },
    betConfig: {
      prompt: '1 秒直觉押注：4 点无环图 S→A(3), S→B(2), B→T(2)，若加一条负边 A→B(w = −3)，标准 Dijkstra 算汇点 T 会偏多少？',
      unit: '',
      options: [
        { id: 'd0', label: '误差 Δ = 0（照样算对）', sub: '无负环就不会翻车', numericValue: 0, isCommonTrap: true },
        { id: 'd1', label: '误差 Δ = +2.0（B、T 锁死）', sub: 'B=2 抢先出堆漏掉 3−3=0', numericValue: 2.0 },
        { id: 'd4', label: '死循环无法终止', sub: '负边必然卡死队列', numericValue: 4.5, isCommonTrap: true }
      ]
    },
    falsifyTarget: {
      trapSummary: '把「最短路良定存在条件（无可达负环）」与「Dijkstra 出堆即最优证明条件（所有未访问边 w ≥ 0）」混为一谈。',
      verifiedCampIndex: 0,
      boundaryFormula: '当 w(S→A) + w(A→B) < w(S→B)（即 w < 2 − w_SA）时，先出堆锁死 d[B]=2 造成下游永久失真 Δ = 2 − (w_SA + w)',
      aphorism: '无负环只保证人间有真解，非负边才保证贪心第一步不锁死退路。',
      commentDraft: '实测4点无环图(S→A=3,S→B=2,B→T=2)：全图零负环，但只要跨支边w(A→B)拖过-1(如-3)，标准Dijkstra第2步将d[B]=2锁入S，导致T错算为4而漏掉真解2！重入堆最坏退化指数级。'
    }
  },
  {
    id: 'math-eigen',
    category: '数学·科普热议',
    featured: true,
    isDemoSample: true,
    claimSource: 'demo_sample',
    shortTitle: '特征向量在空间里到底锁住了什么',
    questionTitle: '矩阵的特征值和特征向量除了考试算 det(A−λI)=0，在空间里到底有什么直觉意义？',
    questionUrl: zhihuSearchUrl('矩阵的特征值和特征向量除了考试算 det(A−λI)=0，在空间里到底有什么直觉意义？'),
    heatLabel: '精选演示样本',
    divergenceTag: '一般方向旋转偏转 (sin θ ≠ 0) vs 不变主轴纯伸缩',
    labKind: 'eigen',
    plateNo: 'PLATE IV',
    plateTitle: '特征向量不变主轴、共线锁定与瑞利商',
    plateSubtitleEn: 'Eigenvector Invariant Axes, Collinearity Lock & Rayleigh Quotient',
    camps: [
      {
        id: 'eig-camp-1',
        campTag: '几何变换·不变脊梁派',
        authorName: '几何变换视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '4',
        url: zhihuSearchUrl('矩阵的特征值和特征向量除了考试算 det(A−λI)=0，在空间里到底有什么直觉意义？'),
        coreClaim: '矩阵乘向量本质是把空间揉捏拉伸：99% 的方向既变长又被拧歪（sin θ ≠ 0），唯独落在「特征向量」这几根运动脊梁上的向量，变换前后严格共线不偏转，复杂矩阵乘法瞬间退化成小学标量乘法 Av = λv！',
        hiddenPremise: '仅当矩阵存在实特征根（Δ = tr²−4det ≥ 0）时实平面才存在不变主轴；纯旋转矩阵在实空间一根都没有',
        claimSource: 'demo_sample'
      },
      {
        id: 'eig-camp-2',
        campTag: '工程模态·主成分派',
        authorName: '工程模态视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '3',
        url: zhihuSearchUrl('矩阵的特征值和特征向量除了考试算 det(A−λI)=0，在空间里到底有什么直觉意义？'),
        coreClaim: '对协方差或刚度这类对称矩阵 A = [2.2, 0.9; 0.9, 2.2]，两条特征主轴不仅共线不变，还天然互相垂直（45° 与 135°），最大特征值 λ₁ 直接对应单位圆被拉得最长的椭圆长半轴！',
        hiddenPremise: '实对称矩阵 A = Aᵀ 必可正交对角化，两条主轴正交且瑞利商 vᵀAv 极值恰为 λ₁, λ₂',
        claimSource: 'demo_sample'
      }
    ],
    commentFallacy: {
      quote: '既然矩阵 A = [2.2, 0.9; 0.9, 2.2] 对角线都是 2.2，那原来的 x 轴（0°）和 y 轴（90°）肯定就是不变主轴吧？而且任何二维矩阵总能找到两根实主轴！',
      likes: 0,
      flawTag: '坐标轴错觉 & 忽视剪切亏损 / 纯旋转无实特征轴边界',
      source: 'demo_sample'
    },
    betConfig: {
      prompt: '1 秒直觉押注：对矩阵 A = [2.2, 0.9; 0.9, 2.2]，把输入向量 v 指向哪个角度，输出 Av 才完全不偏转（共线锁定）？',
      unit: '°',
      options: [
        { id: 'e0', label: '0° / 90° 坐标轴方向', sub: '对角元相等所以沿原轴', numericValue: 90, isCommonTrap: true },
        { id: 'e20', label: '20° 任意偏角方向', sub: '对称矩阵处处不偏转', numericValue: 20, isCommonTrap: true },
        { id: 'e45', label: '45° 对角耦合主轴', sub: '非对角项 0.9 把主轴旋至 45°', numericValue: 45 }
      ]
    },
    falsifyTarget: {
      trapSummary: '误以为原坐标轴 0°/90° 天然保持方向不变（实测 90° 处 Av=(0.9, 2.2) 明显右偏），或误以为旋转矩阵在实平面上也有不变特征轴。',
      verifiedCampIndex: 0,
      boundaryFormula: 'Av = λv ⇔ sin θ = (v × Av)/‖Av‖ = 0 · 对 A=[2.2,0.9;0.9,2.2] 主轴锁在 φ = 45° (λ₁=3.10) 与 135° (λ₂=1.30)',
      aphorism: '看懂特征向量，就是在一团拧麻花的线性变换里抓出那几根绝不转向的脊梁。',
      commentDraft: '绕单位圆实测向量v：对A=[2.2,0.9;0.9,2.2]，指向0°或90°原坐标轴时Av均被非对角项0.9拽偏(sinθ≠0)；仅旋至45°(λ=3.1)或135°(λ=1.3)主轴才共线锁定，纯旋转无实主轴！'
    }
  }
];

export const CROSS_DISCIPLINARY_TOPICS: ZhiLabTopic[] = [
  {
    id: 'hot-ai-junior',
    category: '科技·职场热榜',
    featured: false,
    isDemoSample: true,
    claimSource: 'demo_sample',
    shortTitle: 'AI 编程会让初级程序员消失吗',
    questionTitle: 'AI 编程工具大规模普及后，初级程序员的岗位会消失还是迎来门槛重构？',
    questionUrl: zhihuSearchUrl('AI 编程工具大规模普及后，初级程序员的岗位会消失还是迎来门槛重构？'),
    heatLabel: '精选演示样本',
    divergenceTag: '样板代码替代率 vs 软件需求价格弹性（杰文斯悖论）',
    labKind: 'counterfactual',
    plateNo: 'PLATE V · 反事实推演',
    plateTitle: '前提敏感度反事实推演台：AI 编程对初级研发岗净效应',
    plateSubtitleEn: 'Counterfactual Premise Sensitivity Balance: Junior Dev Headcount vs. Jevons Elasticity',
    camps: [
      {
        id: 'ai-camp-1',
        campTag: '需求扩张·杰文斯悖论派',
        authorName: '需求弹性视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '4',
        url: zhihuSearchUrl('AI 编程工具大规模普及后，初级程序员的岗位会消失还是迎来门槛重构？'),
        coreClaim: '当年高级语言和云原生也没消灭程序员：开发成本降 70% 会释放过去根本付不起定制研发费用的海量长尾数字化需求，初级岗不会消失，而是从「手写 CRUD 工人」变成「懂业务边界的 AI 验收官」。',
        hiddenPremise: '长尾软件需求弹性充足（成本下降激发数倍新项目）且生产环境线上事故仍需人类工程师兜底追责',
        claimSource: 'demo_sample'
      },
      {
        id: 'ai-camp-2',
        campTag: '编制收缩·断代焦虑派',
        authorName: '存量控编视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '4',
        url: zhihuSearchUrl('AI 编程工具大规模普及后，初级程序员的岗位会消失还是迎来门槛重构？'),
        coreClaim: '别拿历史机械类比！过去带一个应届生前半年净亏资深员工精力，现在 1 个高级工程师配 Agent 就能吞掉原来 3 个初级岗的活，大厂 HC 锁死时最先砍的就是纯执行校招坑位。',
        hiddenPremise: '存量成熟业务无增量需求扩张，且企业短视削减人才培养预算、容忍未来 5 年高级人才断代',
        claimSource: 'demo_sample'
      }
    ],
    commentFallacy: {
      quote: 'AI 三秒钟写完三百行代码，计算机专业明年就可以直接撤销了，初级程序员 100% 归零！',
      likes: 0,
      flawTag: '静态总量谬误 · 把「写代码工时占比」当成「软件工程全部责任」',
      source: 'demo_sample'
    },
    betConfig: {
      prompt: '1 秒直觉押注：未来 3 年初级研发岗究竟倾向「需求扩容转型(>60%)」还是「岗位萎缩出清(<40%)」？',
      unit: '%',
      options: [
        { id: 'c20', label: '≈ 20% 断崖萎缩出清', sub: '存量博弈 · Agent 直接顶替 HC', numericValue: 20, isCommonTrap: true },
        { id: 'c50', label: '≈ 50% 结构对冲分化', sub: '大厂缩编 vs 中小微扩招抵消', numericValue: 50 },
        { id: 'c80', label: '≈ 80% 杰文斯净扩容', sub: '低成本引爆长尾软件爆发', numericValue: 80 }
      ]
    },
    falsifyTarget: {
      trapSummary: '把软件开发简化为孤立的「敲语法工时」，忽略了长尾需求价格弹性与生产环境事故追责边界才是决定岗位存亡的关键拨杆。',
      verifiedCampIndex: 0,
      boundaryFormula: '岗位转型景气度 S = 50 + 0.45×(长尾需求弹性) + 0.35×(生产事故追责严苛度) − 0.40×(纯样板CRUD占比)',
      aphorism: '工具消灭的从来不是年轻工程师，而是把背诵模板当护城河的旧分工。',
      commentDraft: '把两派高赞拆成3根前提拨杆实测：仅当假设“软件总需求锁死+纯CRUD占80%+零线上追责”时初级岗才会萎缩；只要中小企业长尾需求弹性释放且生产事故需人类兜底，初级岗本质是从手写语法升级为复杂边界验收。'
    },
    counterfactualSpec: {
      leftCampLabel: '岗位萎缩派成立 (<45%)',
      rightCampLabel: '转型扩容派成立 (>55%)',
      baseScore: 50,
      levers: [
        {
          key: 'p1',
          label: '长尾软件需求价格弹性（成本降后新增项目倍率）',
          leftHint: '存量饱和零增量',
          rightHint: '杰文斯爆发扩编',
          weight: 0.44,
          defaultVal: 68
        },
        {
          key: 'p2',
          label: '生产系统容错与事故追责门槛（金融/医疗/核心链路）',
          leftHint: '玩具脚本免追责',
          rightHint: '零容忍需人把关',
          weight: 0.36,
          defaultVal: 72
        },
        {
          key: 'p3',
          label: '业务中纯重复 CRUD 样板活占比（负向拖累项）',
          leftHint: '复杂跨域架构多',
          rightHint: '全是增删改查搬砖',
          weight: -0.42,
          defaultVal: 35
        }
      ],
      presets: [
        { id: 'jevons', label: 'AI 原生创业潮（扩容 70%）', p1: 82, p2: 74, p3: 28 },
        { id: 'bigtech', label: '成熟大厂存量控编（收缩 32%）', p1: 24, p2: 55, p3: 78 },
        { id: 'split', label: '冰火分化均衡态（52%）', p1: 54, p2: 62, p3: 52 }
      ]
    },
    betPrompt: '1 秒直觉押注：未来 3 年初级研发岗究竟倾向「需求扩容转型(>60%)」还是「岗位萎缩出清(<40%)」？',
    leverWeights: [22, 18, -21],
    recallPoints: [
      '长尾软件需求价格弹性（杰文斯效应）',
      '生产容错与线上事故人类追责门槛',
      '纯样板 CRUD 占比与存量锁死反转边界'
    ],
    zhidaOneLiner: '初级岗去留取决于长尾需求弹性与线上追责边界：存量纯 CRUD 缩编，复杂业务验收扩容。',
    zhidaOneLinerSource: 'offline_rules'
  },
  {
    id: 'hot-ev-war',
    category: '商业·产业热榜',
    featured: false,
    isDemoSample: true,
    claimSource: 'demo_sample',
    shortTitle: '新能源价格战最终利好谁',
    questionTitle: '新能源汽车价格战持续白热化，长期看究竟利好普通消费者还是少数头部车企？',
    questionUrl: zhihuSearchUrl('新能源汽车价格战持续白热化，长期看究竟利好普通消费者还是少数头部车企？'),
    heatLabel: '精选演示样本',
    divergenceTag: '短期购车让利 vs 供应链质保折损与远期寡头定价权',
    labKind: 'counterfactual',
    plateNo: 'PLATE VI · 反事实推演',
    plateTitle: '前提敏感度反事实推演台：价格战消费者净福利 vs 寡头终局',
    plateSubtitleEn: 'Counterfactual Premise Balance: Consumer Welfare vs. Supply-Chain Squeeze',
    camps: [
      {
        id: 'ev-camp-1',
        campTag: '规模经济·技术普惠派',
        authorName: '规模降本视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '3',
        url: zhihuSearchUrl('新能源汽车价格战持续白热化，长期看究竟利好普通消费者还是少数头部车企？'),
        coreClaim: '碳酸锂跌价叠加规模化智造摊薄固定研发，15 万买到三年前 30 万配置是实打实的技术帕累托改进，消费者当下落袋的购车福利远大于虚无缥缈的垄断担忧。',
        hiddenPremise: '降价主要源自电池原材料成本下行与真实良率进步，而非压榨零部件账期偷工减料',
        claimSource: 'demo_sample'
      },
      {
        id: 'ev-camp-2',
        campTag: '产业组织·隐性反噬派',
        authorName: '全周期维保视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '4',
        url: zhihuSearchUrl('新能源汽车价格战持续白热化，长期看究竟利好普通消费者还是少数头部车企？'),
        coreClaim: '汽车是要用 8–10 年的低频耐用品！低于成本的恶性内卷会导致腰部车企退市产生百万「绝版烂尾车」（售后断供、保费翻倍、二手残值腰斩），账面省 2 万最终全赔在持有周期里。',
        hiddenPremise: '所购品牌存在出清退市风险，或上游供应商被极限压价导致隐性可靠性与售后折损',
        claimSource: 'demo_sample'
      }
    ],
    commentFallacy: {
      quote: '只要车企打价格战降价，消费者闭眼买就永远稳赚不赔，管它车企亏不亏钱！',
      likes: 0,
      flawTag: '单期标价幻觉 · 忽略耐用品 8 年全生命周期维保与残值风险',
      source: 'demo_sample'
    },
    betConfig: {
      prompt: '1 秒直觉押注：综合 8 年用车全周期，激烈价格战对消费者的真实净利好度大概在哪个区间？',
      unit: '%',
      options: [
        { id: 'ev85', label: '≈ 85% 消费者稳赚不赔', sub: '只看提车开票立省', numericValue: 85, isCommonTrap: true },
        { id: 'ev55', label: '≈ 55% 买头部赚·买尾部亏', sub: '取决于成本来源与存活率', numericValue: 55 },
        { id: 'ev25', label: '≈ 25% 隐性减配与烂尾反噬', sub: '残值崩塌吞没新车降幅', numericValue: 25 }
      ]
    },
    falsifyTarget: {
      trapSummary: '把 8 年耐用品当成一锤子快消品，漏算了品牌退市售后断供、二手残值折损与供应链极限压价带来的隐性成本。',
      verifiedCampIndex: 1,
      boundaryFormula: '消费者全周期净得益 W = 50 + 0.46×(技术真降本占比) − 0.42×(品牌退市断供率) − 0.30×(供应链账期挤压度)',
      aphorism: '快消品降价看小票，十年耐用品降价得看五年后谁还给你供配件。',
      commentDraft: '拆解价格战两派高赞的3个隐含前提：若降价源于电池与规模真降本+选稳健头部车企，消费者净福利超70%；但若买中靠拉长账期硬撑的边缘品牌，二手残值腰斩与售后断供会把提车省的3万块连本带利吞没。'
    },
    counterfactualSpec: {
      leftCampLabel: '隐性反噬派成立 (<45%)',
      rightCampLabel: '技术普惠派成立 (>55%)',
      baseScore: 50,
      levers: [
        {
          key: 'p1',
          label: '降价源自电池/规模真降本比例（而非亏现金硬扛）',
          leftHint: '纯烧钱贴身肉搏',
          rightHint: '技术迭代真降本',
          weight: 0.46,
          defaultVal: 65
        },
        {
          key: 'p2',
          label: '所选车企 5 年内退市/断供维保概率（负向风险）',
          leftHint: '头部稳健现金流',
          rightHint: '边缘品牌高危出清',
          weight: -0.44,
          defaultVal: 30
        },
        {
          key: 'p3',
          label: '上游零部件极限压价与隐性用料折损度（负向）',
          leftHint: '良性工艺精简',
          rightHint: '超长账期极限压榨',
          weight: -0.32,
          defaultVal: 42
        }
      ],
      presets: [
        { id: 'tech', label: '技术降本+稳健头部（净利好 71%）', p1: 84, p2: 14, p3: 26 },
        { id: 'shakeout', label: '买中退市边缘新势力（反噬 24%）', p1: 28, p2: 86, p3: 72 },
        { id: 'mid', label: '行业出清胶着期（均衡 51%）', p1: 58, p2: 42, p3: 48 }
      ]
    },
    betPrompt: '1 秒直觉押注：综合 8 年用车全周期，激烈价格战对消费者的真实净利好度大概在哪个区间？',
    leverWeights: [23, -22, -16],
    recallPoints: [
      '降价源于电池与规模真降本比例',
      '车企退市断供与 8 年全周期残值风险',
      '供应链账期压价折损与头尾部分化边界'
    ],
    zhidaOneLiner: '价格战净福利取决于真降本成色与车企存活率：买稳健头部享技术让利，踩退市尾部赔光残值与维保。',
    zhidaOneLinerSource: 'offline_rules'
  },
  {
    id: 'hot-rto',
    category: '管理·社会热榜',
    featured: false,
    isDemoSample: true,
    claimSource: 'demo_sample',
    shortTitle: '科技大厂强制重返办公室真是为了效率吗',
    questionTitle: '远程办公工具已经如此成熟，为什么国内外科技大厂纷纷强制员工重返办公室（RTO）？',
    questionUrl: zhihuSearchUrl('远程办公工具已经如此成熟，为什么国内外科技大厂纷纷强制员工重返办公室（RTO）？'),
    heatLabel: '精选演示样本',
    divergenceTag: '跨部门暗默知识高频碰撞 vs 零赔偿软性裁员筛选',
    labKind: 'counterfactual',
    plateNo: 'PLATE VII · 反事实推演',
    plateTitle: '前提敏感度反事实推演台：RTO 协作净收益 vs 软性缩编动机',
    plateSubtitleEn: 'Counterfactual Premise Balance: Tacit Collaboration Gain vs. Attrition Motive',
    camps: [
      {
        id: 'rto-camp-1',
        campTag: '组织工程·创新耦合派',
        authorName: '高耦合探索视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '3',
        url: zhihuSearchUrl('远程办公工具已经如此成熟，为什么国内外科技大厂纷纷强制员工重返办公室（RTO）？'),
        coreClaim: '成熟模块的独立编码在家里效率更高，但从 0 到 1 探索模糊新方向和带新人时，白板前 5 分钟非正式对齐能省掉 3 天拉群排期——高耦合创新团队确实承受着远程沟通熵增。',
        hiddenPremise: '业务处于方向高频试错期、跨职能非正式白板碰撞密集，且员工单程通勤时间可控',
        claimSource: 'demo_sample'
      },
      {
        id: 'rto-camp-2',
        campTag: '博弈真相·隐性缩编派',
        authorName: '跨城控编视角样本',
        authorHeadline: '演示样本 · 非知乎真实回答',
        voteUpCount: 0,
        commentCount: 0,
        authorityLevel: '3',
        url: zhihuSearchUrl('远程办公工具已经如此成熟，为什么国内外科技大厂纷纷强制员工重返办公室（RTO）？'),
        coreClaim: '别信公关信里的企业文化修辞！很多团队坐进工位依然戴着降噪耳机跟外地同事开飞书视频会——当财报需要降本又不想付 N+1 赔偿时，强制五天坐班是最廉价的自愿离职过滤器。',
        hiddenPremise: '团队本身跨地域分布式办公（到岗仍开线上会），且管理层存在降本控编压力',
        claimSource: 'demo_sample'
      }
    ],
    commentFallacy: {
      quote: '不管什么岗位，坐班 100% 只是老板想看着你满足控制欲，对产出效率没有任何正面作用！',
      likes: 0,
      flawTag: '一刀切归因 · 混淆「0→1 高耦合探索」与「标准化模块化交付」',
      source: 'demo_sample'
    },
    betConfig: {
      prompt: '1 秒直觉押注：大厂推行五天坐班，「真实协作提效」占主导的概率有多高？',
      unit: '%',
      options: [
        { id: 'r15', label: '≈ 15% 纯控制欲/变相裁员', sub: '到工位也是戴耳机开网会', numericValue: 15 },
        { id: 'r50', label: '≈ 50% 看研发耦合与通勤', sub: '0→1 受益 · 成熟维护受损', numericValue: 50 },
        { id: 'r85', label: '≈ 85% 线下协作全面碾压', sub: '面对面沟通无可替代', numericValue: 85, isCommonTrap: true }
      ]
    },
    falsifyTarget: {
      trapSummary: '忽视任务耦合度与跨地域工位错配：让分布式成熟维护团队每天挤 2 小时地铁去工位开视频会，净产出必然为负。',
      verifiedCampIndex: 1,
      boundaryFormula: '坐班真实净效率 E = 50 + 0.45×(0→1模糊创新耦合度) − 0.40×(跨城线上会占比) − 0.36×(往返通勤损耗)',
      aphorism: '如果走进办公室的第一件事是戴上耳机连异地会议室，那通勤消耗的就是纯粹的社会无谓损失。',
      commentDraft: '用前提推演台实测：仅在“0→1高耦合创新+同地白板办公+短通勤”下坐班净效率才大于50%；一旦团队本身跨城协作(到工位仍戴耳机开视频会)且通勤超90分钟，RTO协作净收益转负，隐性控编解释力占绝对上风。'
    },
    counterfactualSpec: {
      leftCampLabel: '隐性缩编/负效派成立 (<45%)',
      rightCampLabel: '创新耦合提效派成立 (>55%)',
      baseScore: 50,
      levers: [
        {
          key: 'p1',
          label: '业务 0→1 模糊探索与新人带教密度（正向收益）',
          leftHint: '成熟接口独立交付',
          rightHint: '高频白板头脑风暴',
          weight: 0.45,
          defaultVal: 40
        },
        {
          key: 'p2',
          label: '到岗后仍需连线异地同事开视频会比例（负向空转）',
          leftHint: '全组同层面对面',
          rightHint: '坐工位全天开网会',
          weight: -0.42,
          defaultVal: 68
        },
        {
          key: 'p3',
          label: '员工日均往返通勤精力损耗（负向折损）',
          leftHint: '步行15分钟园区房',
          rightHint: '跨城2.5小时早晚高峰',
          weight: -0.36,
          defaultVal: 65
        }
      ],
      presets: [
        { id: 'stealth-cut', label: '跨城大厂+长通勤（负效 26%）', p1: 28, p2: 80, p3: 78 },
        { id: 'startup', label: '同地早期 0→1 创业队（提效 72%）', p1: 86, p2: 15, p3: 24 },
        { id: 'hybrid', label: '混合办公折中态（51%）', p1: 56, p2: 44, p3: 45 }
      ]
    },
    betPrompt: '1 秒直觉押注：大厂推行五天坐班，「真实协作提效」占主导的概率有多高？',
    leverWeights: [23, -21, -18],
    recallPoints: [
      '业务 0→1 模糊探索与带教耦合密度',
      '跨地域到岗仍开线上视频会空转率',
      '往返通勤损耗与零赔偿隐性缩编反转线'
    ],
    zhidaOneLiner: '同地短通勤 0→1 团队坐班确能提效；跨城团队到岗仍开网会叠加长通勤，实为软性控编过滤器。',
    zhidaOneLinerSource: 'offline_rules'
  }
];

export const ALL_CURATED_TOPICS: ZhiLabTopic[] = [
  ...EVERGREEN_TOPICS,
  ...CROSS_DISCIPLINARY_TOPICS
];

export const OFFLINE_HOT_LIST: ZhihuHotItem[] = [
  {
    Title: 'AI 编程工具大规模普及后，初级程序员的岗位会消失还是迎来门槛重构？',
    Url: zhihuSearchUrl('AI 编程工具大规模普及后，初级程序员的岗位会消失还是迎来门槛重构？'),
    ThumbnailUrl: '',
    Summary: 'Cursor、Claude Code 与各类编程智能体进入日常研发流，校招初级岗需求弹性与能力模型引发热议。',
    topicId: 'hot-ai-junior',
    heatText: '精选演示议题',
    category: '科技·职场'
  },
  {
    Title: '新能源汽车价格战持续白热化，长期看究竟利好普通消费者还是少数头部车企？',
    Url: zhihuSearchUrl('新能源汽车价格战持续白热化，长期看究竟利好普通消费者还是少数头部车企？'),
    ThumbnailUrl: '',
    Summary: '终端售价下探与车企毛利率分化并行，全生命周期维保、残值与供应链账期成为争论焦点。',
    topicId: 'hot-ev-war',
    heatText: '精选演示议题',
    category: '商业·汽车'
  },
  {
    Title: '远程办公工具已经如此成熟，为什么国内外科技大厂纷纷强制员工重返办公室（RTO）？',
    Url: zhihuSearchUrl('远程办公工具已经如此成熟，为什么国内外科技大厂纷纷强制员工重返办公室（RTO）？'),
    ThumbnailUrl: '',
    Summary: '非正式白板创新效率与零赔偿隐性控编两派观点交锋激烈。',
    topicId: 'hot-rto',
    heatText: '精选演示议题',
    category: '管理·职场'
  },
  {
    Title: '央行降准 0.5%，为什么市场并不会立刻多出理论乘数倍的大水漫灌？',
    Url: zhihuSearchUrl('央行降准 0.5%，为什么市场并不会立刻多出理论乘数倍的大水漫灌？'),
    ThumbnailUrl: '',
    Summary: '从商业银行 T 型账与超额准备金率拆解“宽货币”到“宽信用”的传导摩擦。',
    topicId: 'finance-rrr',
    heatText: '精选演示议题',
    category: '金融·宏观'
  },
  {
    Title: '罕见病检测准确率高达 99% 测出阳性，为什么真患病概率可能连 10% 都不到？',
    Url: zhihuSearchUrl('罕见病检测准确率高达 99% 测出阳性，为什么真患病概率可能连 10% 都不到？'),
    ThumbnailUrl: '',
    Summary: '医学筛查中最违反直觉的贝叶斯基率陷阱与复检决策边界。',
    topicId: 'prob-bayes',
    heatText: '精选演示议题',
    category: '概率·科普'
  }
];

export const DEMO_RUSTY_COLLECTIONS: ZhihuCollectionItem[] = [
  {
    ContentType: 'answer',
    Url: zhihuSearchUrl('罕见病检测准确率高达 99% 测出阳性，为什么真患病概率可能连 10% 都不到？'),
    CreatedAt: 1738200000,
    FavTime: 1748500000,
    LikeCount: 0,
    CommentCount: 0,
    FavoriteCount: 0,
    Title: '罕见病检测准确率高达 99% 测出阳性，为什么真患病概率可能连 10% 都不到？',
    Summary: '收藏夹演示样本（硬核数理防坑）：看完觉得贝叶斯公式很顺，但被问“复检一次阳性后验升到多少”90% 的人仍会口算翻车。',
    Favlists: [{ UrlToken: 881024, Title: '硬核数理防坑（演示样本）', Url: '' }],
    Author: {
      Name: '演示样本',
      UrlToken: '',
      Url: '',
      Gender: 0,
      Headline: '收藏夹前提验真演示样本'
    },
    zhilabTopicId: 'prob-bayes',
    illusionRiskPct: 94,
    illusionReason: '极易混淆灵敏度 99% 与低先验阳性后验',
    daysDusty: 164
  },
  {
    ContentType: 'answer',
    Url: zhihuSearchUrl('央行降准 0.5%，为什么市场并不会立刻多出理论乘数倍的大水漫灌？'),
    CreatedAt: 1740100000,
    FavTime: 1751200000,
    LikeCount: 0,
    CommentCount: 0,
    FavoriteCount: 0,
    Title: '央行降准 0.5%，为什么市场并不会立刻多出理论乘数倍的大水漫灌？（含债基久期延伸）',
    Summary: '收藏夹演示样本（宏观与固收笔记）：记住了“宽货币紧信用”口号，却没亲手拉过超储率 r_e 对 T 型账的定量压缩。',
    Favlists: [{ UrlToken: 881025, Title: '宏观与固收笔记（演示样本）', Url: '' }],
    Author: {
      Name: '演示样本',
      UrlToken: '',
      Url: '',
      Gender: 0,
      Headline: '收藏夹前提验真演示样本'
    },
    zhilabTopicId: 'finance-rrr',
    illusionRiskPct: 89,
    illusionReason: '常把 1/r_d 当真实乘数、漏算长债凸性红利',
    daysDusty: 128
  },
  {
    ContentType: 'answer',
    Url: zhihuSearchUrl('图里明明没有负权环，只出现一条负权边，Dijkstra 为什么还是会算错？'),
    CreatedAt: 1742000000,
    FavTime: 1754000000,
    LikeCount: 0,
    CommentCount: 0,
    FavoriteCount: 0,
    Title: '图里明明没有负权环，只出现一条负权边，Dijkstra 为什么还是会算错？',
    Summary: '收藏夹演示样本（秋招算法八股急救）：背熟了“不能有负权边”，但面试官让你当场画一个 4 点无环反例时容易卡壳。',
    Favlists: [{ UrlToken: 881026, Title: '秋招算法八股急救（演示样本）', Url: '' }],
    Author: {
      Name: '演示样本',
      UrlToken: '',
      Url: '',
      Gender: 0,
      Headline: '收藏夹前提验真演示样本'
    },
    zhilabTopicId: 'cs-dijkstra',
    illusionRiskPct: 87,
    illusionReason: '混淆无负环良定性与贪心出堆锁死集合 S',
    daysDusty: 96
  },
  {
    ContentType: 'answer',
    Url: zhihuSearchUrl('AI 编程工具大规模普及后，初级程序员的岗位会消失还是迎来门槛重构？'),
    CreatedAt: 1745000000,
    FavTime: 1758000000,
    LikeCount: 0,
    CommentCount: 0,
    FavoriteCount: 0,
    Title: 'AI 编程工具大规模普及后，初级程序员的岗位会消失还是迎来门槛重构？',
    Summary: '收藏夹演示样本（职业规划思考）：正反两派观点看似都有理，缺一张前提敏感度推演台拆清各自的隐含假设。',
    Favlists: [{ UrlToken: 881027, Title: '职业规划思考（演示样本）', Url: '' }],
    Author: {
      Name: '演示样本',
      UrlToken: '',
      Url: '',
      Gender: 0,
      Headline: '收藏夹前提验真演示样本'
    },
    zhilabTopicId: 'hot-ai-junior',
    illusionRiskPct: 85,
    illusionReason: '单向阅读易被情绪带偏，未检验需求弹性前提',
    daysDusty: 52
  }
];

export function topicToSearchItems(topic: ZhiLabTopic): ZhihuSearchItem[] {
  return topic.camps.map((camp, idx) => ({
    Title: topic.questionTitle,
    ContentType: 'Answer',
    ContentID: `${topic.id}-${idx + 1}`,
    ContentText: `${camp.coreClaim}（隐含前提：${camp.hiddenPremise}）`,
    Url: camp.url,
    CommentCount: camp.commentCount,
    VoteUpCount: camp.voteUpCount,
    AuthorName: camp.authorName,
    AuthorAvatar: '',
    AuthorBadge: '',
    AuthorBadgeText: camp.authorHeadline,
    EditTime: 1762000000 + idx * 3600,
    CommentInfoList: idx === 0 ? [{ Content: topic.commentFallacy.quote }] : [],
    AuthorityLevel: camp.authorityLevel,
    RankingScore: Number((0.98 - idx * 0.06).toFixed(2))
  }));
}

interface DynamicDomainBlueprint {
  category: string;
  divergenceTag: string;
  camp1Tag: string;
  camp1Author: string;
  camp1Headline: string;
  camp1Claim: string;
  camp1Premise: string;
  camp2Tag: string;
  camp2Author: string;
  camp2Headline: string;
  camp2Claim: string;
  camp2Premise: string;
  fallacyQuote: string;
  fallacyTag: string;
  betPrompt: string;
  leftCampLabel: string;
  rightCampLabel: string;
  levers: [
    { label: string; leftHint: string; rightHint: string; weight25: number; defaultVal: number },
    { label: string; leftHint: string; rightHint: string; weight25: number; defaultVal: number },
    { label: string; leftHint: string; rightHint: string; weight25: number; defaultVal: number }
  ];
  recallPoints: [string, string, string];
  trapSummary: string;
  aphorism: string;
  zhidaOneLiner: string;
}

function capChars(s: string, maxChars: number): string {
  const arr = Array.from((s || '').trim());
  if (arr.length <= maxChars) return arr.join('');
  return arr.slice(0, Math.max(1, maxChars - 1)).join('') + '…';
}

function extractTopicSubject(cleanInput: string, isUrl: boolean): {
  subject: string;
  shortTitle: string;
  displayTitle: string;
} {
  if (isUrl) {
    return {
      subject: '该知乎议题',
      shortTitle: '知乎原帖前提拆解',
      displayTitle: '知乎原帖多派观点隐含前提与反转边界拆解'
    };
  }

  const rawNoPunct = cleanInput.replace(/[？?！!。.\s]+$/g, '').trim();
  const noPrefix = rawNoPunct
    .replace(/^(如何看待|怎么看待|怎么评价|如何评价|为什么说?|请问|大家觉得|知乎热议[:：]?)\s*/i, '')
    .trim();

  // Split before predicate markers so "新能源汽车价格战到底利好消费者吗" -> "新能源汽车价格战" (clean noun phrase, zero mid-word ellipsis)
  const clauseHead = noPrefix
    .split(/(?:到底|究竟|真的|是否|是不是|会不会|能不能|还能否|为什么|为何|长期看|最终|对[\u4e00-\u9fa5A-Za-z0-9]{1,6}影响)/)[0]
    .replace(/[，,、\s]+$/g, '')
    .trim();

  const candidate = clauseHead.length >= 2 ? clauseHead : noPrefix;
  const core = Array.from(candidate).slice(0, 10).join('') || '该热议话题';
  const shortTitle = capChars(rawNoPunct, 18);
  const hasQuestionTone = /[？?吗呢]|如何|怎么|为什么|到底|究竟|还是|是否|能否|多[大高少]/.test(cleanInput);
  const displayTitle =
    cleanInput.endsWith('？') || cleanInput.endsWith('?')
      ? cleanInput
      : hasQuestionTone
        ? `${rawNoPunct}？`
        : `围绕「${rawNoPunct}」，正反两派高赞分歧背后的隐含前提是什么？`;

  return { subject: core, shortTitle, displayTitle };
}

const OFFLINE_DOMAIN_PATTERNS: RegExp[] = [
  /价格战|降价|新能源|车企|电动车|买车|汽车|补贴|内卷|外卖|电商|消费/,
  /退休|就业|年轻人|校招|应届|裁员|考公|体制|转行|考研|学历|文科|岗位|职场|工资|加班/,
  /ai|大模型|agent|开源|闭源|算力|芯片|智驾|自动驾驶|机器人|saas|云原生/,
  /房价|买房|楼市|租房|租售|黄金|美债|汇率|通胀|通缩|股市|基金|理财|定投|利率/,
  /健康|无糖|代糖|熬夜|睡眠|减肥|断食|咖啡|体检|疫苗|药|营养|代谢|运动/
];

const CURATED_QUESTION_IDS = new Set([
  '20263102',
  '31849205',
  '49102834',
  '21874930',
  '65892014',
  '66120498',
  '66418209'
]);

/**
 * Returns true ONLY when offline mode has genuine curated or domain-specific corpus for this query/URL.
 * Arbitrary Zhihu question/answer URLs or unknown unindexed phrases return false so offline mode
 * never fabricates low-quality `#numericID` or Mad-Libs placeholder cards.
 */
export function hasCuratedOrDomainOfflineMatch(rawQueryOrUrl: string): boolean {
  const clean = (rawQueryOrUrl || '').trim();
  if (!clean) return false;

  const qMatch = clean.match(/zhihu\.com\/question\/(\d+)/i);
  if (qMatch) {
    return CURATED_QUESTION_IDS.has(qMatch[1]);
  }
  if (/^https?:\/\//i.test(clean) || /zhihu\.com\//i.test(clean)) {
    return false;
  }

  const lower = clean.toLowerCase();
  if (/贝叶斯|罕见病|基率|灵敏度|误诊/.test(lower)) return true;
  if (/降准|货币乘数|法定准备金|大水漫灌|久期|凸性|长债/.test(lower)) return true;
  if (/dijkstra|负权|bellman|最短路/.test(lower)) return true;
  if (/特征值|特征向量|瑞利商|不变主轴/.test(lower)) return true;
  if (/ai\s*编程|初级程序员|初级岗|重返办公室|强制坐班|\brto\b/.test(lower)) return true;

  if (CROSS_DISCIPLINARY_TOPICS.some((t) => t.questionTitle === clean || t.shortTitle === clean)) {
    return true;
  }

  return OFFLINE_DOMAIN_PATTERNS.some((re) => re.test(lower));
}

function buildDomainBlueprint(clean: string, subject: string): DynamicDomainBlueprint {
  const lower = clean.toLowerCase();
  const s = capChars(subject, 10);

  // 1. 产业价格战 / 新能源 / 耐用品消费 / 商业补贴竞争
  if (/价格战|降价|新能源|车企|电动车|买车|汽车|补贴|内卷|外卖|电商|消费/.test(lower)) {
    const focus = /车|新能源|电动/.test(lower) ? '8 年用车全周期' : '全周期持有与复购';
    const itemWord = /车|新能源|电动/.test(lower) ? '耐用品车型' : '核心供给品牌';
    return {
      category: '商业·产业消费推演',
      divergenceTag: `${s}真降本让利 vs 售后残值与供应链折损`,
      camp1Tag: '技术降本·规模普惠派',
      camp1Author: '产业成本视角样本',
      camp1Headline: '演示样本 · 非知乎真实回答',
      camp1Claim: `围绕「${s}」，只要降幅源自原材料下行与规模化良率提升，终端让利就是实打实的技术普惠，消费者当下入手的性价比显著抬升。`,
      camp1Premise: '降价主要由技术与规模真降本驱动，且所选头部品牌现金流与售后网络稳健',
      camp2Tag: '全周期维保·隐性反噬派',
      camp2Author: '售后残值视角样本',
      camp2Headline: '演示样本 · 非知乎真实回答',
      camp2Claim: `不能拿快消品逻辑套「${s}」！低于成本线的恶性肉搏会导致尾部品牌退市断供、二手残值腰斩，上游极限压价还会埋下隐性减配隐患。`,
      camp2Premise: `${focus}内尾部品牌存在退市断供风险，且供应链账期挤压向隐性质量折损传导`,
      fallacyQuote: `只要打起价格战降价，消费者闭眼买就 100% 稳赚不赔，哪用管企业退不退市！`,
      fallacyTag: `单期开票价幻觉 · 漏算${focus}维保断供与残值折损`,
      betPrompt: `1 秒直觉押注：拉长到${focus}看，「${s}」对普通消费者的真实净利好度大约在哪个档位？`,
      leftCampLabel: '隐性反噬占优 (<45%)',
      rightCampLabel: '真降本普惠占优 (>55%)',
      levers: [
        {
          label: `${s}技术规模真降本占比（正向让利）`,
          leftHint: '亏现金贴身硬扛',
          rightHint: '技术良率真降本',
          weight25: 23,
          defaultVal: 64
        },
        {
          label: `${itemWord}退市断供与残值折损率（负向）`,
          leftHint: '稳健头部强兜底',
          rightHint: '边缘品牌退市断供',
          weight25: -22,
          defaultVal: 34
        },
        {
          label: '供应链超长账期与隐性减配度（负向）',
          leftHint: '工艺集成真提效',
          rightHint: '极限压榨隐性缩水',
          weight25: -17,
          defaultVal: 44
        }
      ],
      recallPoints: [
        `${s}源于技术规模真降本占比`,
        `${focus}车企退市断供与残值风险`,
        '供应链极限压价与头尾分化反转线'
      ],
      trapSummary: `把长周期消费品简化为一锤子标价对比，忽略了品牌存活率、售后配件不断供与供应链良性利润才是决定净福利的隐含前提。`,
      aphorism: '短期降价看价签，长周期消费看五年后谁还为履约与品质兜底。',
      zhidaOneLiner: capChars(
        `${s}净福利高度分化：选技术真降本的稳健头部确属实惠，踩中压榨供应链的退市边缘品牌则全赔在残值维保上。`,
        60
      )
    };
  }

  // 2. 延迟退休 / 青年就业 / 职场 / 学历 / 体制 / 行业去留
  if (/退休|就业|年轻人|校招|应届|裁员|考公|体制|转行|考研|学历|文科|岗位|职场|工资|加班/.test(lower)) {
    return {
      category: '社会·劳动经济推演',
      divergenceTag: '增量岗位扩容弹性 vs 存量编制卡位与成本转嫁',
      camp1Tag: '结构互补·增量缓冲派',
      camp1Author: '劳动经济视角样本',
      camp1Headline: '演示样本 · 非知乎真实回答',
      camp1Claim: `讨论「${s}」不能假定全社会岗位是一个固定大小的死饼：资深岗位的经验传帮带与新服务业态扩张并非零和替代，配套渐进弹性可平滑过渡。`,
      camp1Premise: '宏观新业态增量岗位持续释放，且资深经验岗与青年初阶岗属于错位互补而非同质卡位',
      camp2Tag: '存量卡位·挤出承压派',
      camp2Author: '组织编制视角样本',
      camp2Headline: '演示样本 · 非知乎真实回答',
      camp2Claim: `在总额预算与HC硬约束部门里，「${s}」会直接延缓岗位自然更替节奏；若企业社保用工成本同步抬升，最先被压缩的往往是应届校招入口名额。`,
      camp2Premise: '机关企事业编制总额刚性锁死、晋升通道拥挤，且新增用工成本向缩减校招HC转嫁',
      fallacyQuote: `一个萝卜一个坑，退一个才能进一个，这件事对所有行业年轻人 100% 只有单向挤压！`,
      fallacyTag: '固定岗位总量谬误 · 混淆刚性编制部门与市场化增量行业',
      betPrompt: `1 秒直觉押注：在未来 3–5 年现实约束下，「${s}」能够实现温和缓冲而非显著挤出的概率有多高？`,
      leftCampLabel: '存量挤出承压 (<45%)',
      rightCampLabel: '错位互补缓冲 (>55%)',
      levers: [
        {
          label: `新产业与现代服务业创造增量岗位弹性（正向缓冲）`,
          leftHint: '存量HC刚性锁死',
          rightHint: '新兴岗位持续扩容',
          weight25: 21,
          defaultVal: 46
        },
        {
          label: `大龄存量岗与青年初阶岗同质替代重合度（负向挤出）`,
          leftHint: '经验技能错位互补',
          rightHint: '同池编制直接卡位',
          weight25: -23,
          defaultVal: 62
        },
        {
          label: `企业社保用工成本向缩减校招转嫁比例（负向摩擦）`,
          leftHint: '税费减免精准对冲',
          rightHint: '直接砍校招省预算',
          weight25: -18,
          defaultVal: 58
        }
      ],
      recallPoints: [
        `区分刚性编制卡位与市场化新产业增量岗位弹性`,
        `评估资深存量岗与青年初阶岗的真实替代重合度`,
        `点明用工成本转嫁与减负配套决定挤出或互补的反转线`
      ],
      trapSummary: `脱离行业编制属性谈全局就业，忽略了刚性HC体制与高弹性增量产业在岗位替代率上的巨大结构分化。`,
      aphorism: '分母锁死时每一次延期都是卡位，唯有把增量分母做厚才能化解代际博弈。',
      zhidaOneLiner: capChars(
        `${s}影响呈强行业分化：编制刚性锁死部门短期确有卡位压力，市场化增量赛道与减负配套到位时方能错位缓冲。`,
        60
      )
    };
  }

  // 3. AI / 大模型 / 开源闭源 / 算力 / 科技工程
  if (/ai|大模型|agent|开源|闭源|算力|芯片|智驾|自动驾驶|机器人|saas|云原生/.test(lower)) {
    return {
      category: '科技·工程演进推演',
      divergenceTag: `${s}边际降本效应 vs 生产容错追责与隐性运维摩擦`,
      camp1Tag: '成本坍缩·杰文斯普及派',
      camp1Author: '系统工程视角样本',
      camp1Headline: '演示样本 · 非知乎真实回答',
      camp1Claim: `「${s}」把单次交付边际成本压低了一个数量级，过去因研发或算力昂贵而搁置的海量长尾场景会被彻底激活，率先重构工作流的团队将建立代差。`,
      camp1Premise: '推理与开发成本持续下探激发数倍长尾增量需求，且业务具备清晰可验证的评测闭环',
      camp2Tag: '长尾容错·运维追责派',
      camp2Author: '生产运维视角样本',
      camp2Headline: '演示样本 · 非知乎真实回答',
      camp2Claim: `Demo 跑通只占工程落地的 20%！「${s}」一旦进入低容错核心生产链路，幻觉兜底、合规审计与私有化运维泥潭往往吞噬掉纸面节省的成本。`,
      camp2Premise: '核心业务对长尾错误零容忍需人工兜底追责，且定制集成与持续运维沉没成本高昂',
      fallacyQuote: `技术曲线半年翻一倍，现有商业模式和人工环节一年内就会被 100% 彻底清零！`,
      fallacyTag: '把「实验室峰值演示」直接等同于「生产环境全链路可追责交付」',
      betPrompt: `1 秒直觉押注：在真实生产环境中，「${s}」兑现净降本提效（正方占优）的成立度大约多少？`,
      leftCampLabel: '运维与容错受阻 (<45%)',
      rightCampLabel: '降本扩容成立 (>55%)',
      levers: [
        {
          label: `${s}激发新增长尾需求与单位降本幅度（正向驱动）`,
          leftHint: '存量饱和边际微弱',
          rightHint: '十倍降本激活长尾',
          weight25: 22,
          defaultVal: 68
        },
        {
          label: '核心场景幻觉零容忍与人工兜底追责强度（负向约束）',
          leftHint: '高容错辅助创作',
          rightHint: '严肃金融医疗零容错',
          weight25: -21,
          defaultVal: 46
        },
        {
          label: '数据合规改造与长期集成运维隐性成本（负向摩擦）',
          leftHint: '标准化开箱即用',
          rightHint: '重度定制运维泥潭',
          weight25: -17,
          defaultVal: 48
        }
      ],
      recallPoints: [
        `衡量${s}边际降本激发的长尾增量需求弹性`,
        '纳入生产环境容错率与线上事故人工追责硬边界',
        '界定合规改造与运维隐性成本越过临界值时的反转条件'
      ],
      trapSummary: '混淆了高容错创意辅助与零容错核心生产链路，漏算了人工验收兜底与长期工程运维成本。',
      aphorism: '技术演示拼的是上限惊艳度，规模化落地拼的是下限可追责度。',
      zhidaOneLiner: capChars(
        `${s}能否真正破局，取决于降本激发的长尾增量能否覆盖低容错场景的人工兜底与运维隐性成本。`,
        60
      )
    };
  }

  // 4. 房产 / 宏观 / 黄金 / 股市 / 汇率 / 资产配置
  if (/房价|买房|楼市|租房|租售|黄金|美债|汇率|通胀|通缩|股市|基金|理财|定投|利率/.test(lower)) {
    return {
      category: '财经·资产定价推演',
      divergenceTag: '内生现金流租息锚 vs 去杠杆预期与流动性折价',
      camp1Tag: '现金流锚·均值回归派',
      camp1Author: '现金流估值视角样本',
      camp1Headline: '演示样本 · 非知乎真实回答',
      camp1Claim: `剥离情绪噪音看「${s}」：当估值回调令真实租售比或股息现金流重新厚过无风险利率时，长期内生回报安全垫正在逐步修复。`,
      camp1Premise: '标的具备稳定真实内生现金流回报，且持有周期足够长无需在流动性折价期被迫变现',
      camp2Tag: '资产负债表·去杠杆审慎派',
      camp2Author: '资产负债表视角样本',
      camp2Headline: '演示样本 · 非知乎真实回答',
      camp2Claim: `在居民部门主动缩表去杠杆阶段谈「${s}」切忌线性抄底：收入预期修复滞后叠加高交易税费与流动性折价，过早重仓极易承受漫长机会成本。`,
      camp2Premise: '部门资产负债表仍在去杠杆收缩，且交易摩擦、持有损耗或流动性折价侵蚀账面收益',
      fallacyQuote: `资产价格要么永远涨要么跌到零，闭眼满仓或彻底清仓一刀切就完了！`,
      fallacyTag: '单边线性外推 · 忽略内生现金流锚点与个人负债久期错配',
      betPrompt: `1 秒直觉押注：结合当前现金流与负债约束，围绕「${s}」乐观均值回归派占优的概率约多少？`,
      leftCampLabel: '缩表防御占优 (<45%)',
      rightCampLabel: '现金流回归占优 (>55%)',
      levers: [
        {
          label: `${s}对应的真实租息/内生现金流安全垫（正向锚点）`,
          leftHint: '纯博弈无现金流',
          rightHint: '稳定现金流厚过国债',
          weight25: 23,
          defaultVal: 56
        },
        {
          label: '微观部门去杠杆缩表与收入预期压力（负向压制）',
          leftHint: '信用扩张意愿回暖',
          rightHint: '主动提前还债缩表',
          weight25: -22,
          defaultVal: 58
        },
        {
          label: '变现流动性折价、税费与杠杆资金成本（负向损耗）',
          leftHint: '长钱零杠杆高流动',
          rightHint: '短钱高息难变现',
          weight25: -18,
          defaultVal: 52
        }
      ],
      recallPoints: [
        `核算${s}真实内生现金流与无风险利率的安全垫差值`,
        '评估微观资产负债表去杠杆预期对估值的持续压制',
        '点明资金久期错配与流动性折价触发亏损反转的边界'
      ],
      trapSummary: '脱离内生现金流收益率与自身资金久期盲目押注单边涨跌，忽视了杠杆成本与流动性折价。',
      aphorism: '没有现金流托底的抄底是接飞刀，久期匹配的真现金流才叫安全垫。',
      zhidaOneLiner: capChars(
        `${s}的决策核心不在猜底，而在内生现金流能否跑赢无风险利率，且零短债错配扛过缩表周期。`,
        60
      )
    };
  }

  // 5. 医疗健康 / 生活方式 / 营养代谢
  if (/健康|无糖|代糖|熬夜|睡眠|减肥|断食|咖啡|体检|疫苗|药|营养|代谢|运动/.test(lower)) {
    return {
      category: '医学·循证生活推演',
      divergenceTag: '临床安全剂量裕度 vs 观察性混杂偏倚与个体易感性',
      camp1Tag: '剂量效应·循证对照派',
      camp1Author: '循证剂量视角样本',
      camp1Headline: '演示样本 · 非知乎真实回答',
      camp1Claim: `抛开剂量谈毒性都是制造恐慌：围绕「${s}」，随机对照试验显示在日常温和暴露范围内，其真实净风险远低于高热量或不良作息基线。`,
      camp1Premise: '日常实际暴露剂量远低于临床有害阈值，且用它替代了明确更高危的旧习惯',
      camp2Tag: '混杂偏倚·长期易感派',
      camp2Author: '慢病代谢视角样本',
      camp2Headline: '演示样本 · 非知乎真实回答',
      camp2Claim: `很多读者拿「${s}」当放纵免死金牌，反而触发补偿性过量摄入；对本身存在胰岛素抵抗或节律脆弱的人群，长期叠加暴露并不无辜。`,
      camp2Premise: '触发心理补偿导致总摄入超标，或受试者本身属于基础代谢受损的高敏人群',
      fallacyQuote: `只要沾一点就等同慢性中毒，或者既然合规就可以当水无限畅饮！`,
      fallacyTag: '剂量失盲与相关性误读 · 混淆动物极限剂量与人类日常替代场景',
      betPrompt: `1 秒直觉押注：在普通人真实生活场景下，「${s}」利大于弊（循证温和派成立）的概率大约多少？`,
      leftCampLabel: '补偿反噬占优 (<45%)',
      rightCampLabel: '循证利好占优 (>55%)',
      levers: [
        {
          label: `日常真实剂量距安全上限的裕度与正向替代效应（正向）`,
          leftHint: '极端超量叠加暴露',
          rightHint: '温和剂量替代高危项',
          weight25: 22,
          defaultVal: 66
        },
        {
          label: '心理补偿引发其他不良行为反弹幅度（负向抵消）',
          leftHint: '总量自律严格受控',
          rightHint: '放纵补偿总摄入翻倍',
          weight25: -20,
          defaultVal: 44
        },
        {
          label: '个体基础代谢脆弱度与慢病易感风险（负向边界）',
          leftHint: '代谢健康耐受良好',
          rightHint: '高敏脆弱人群叠加',
          weight25: -18,
          defaultVal: 38
        }
      ],
      recallPoints: [
        `区分${s}日常温和替代剂量与极端超量动物实验`,
        '计入心理补偿效应导致总暴露反超的现实偏差',
        '界定基础代谢高敏人群需收紧阈值的个体反转边界'
      ],
      trapSummary: '把观察性队列里的反向因果当铁证，或忽视心理补偿效应把“低风险替代”玩成“无节制叠加”。',
      aphorism: '循证医学从不签发无条件免死金牌，剂量、替代物与基底体质三者缺一不可。',
      zhidaOneLiner: capChars(
        `${s}是否划算全看剂量与替代对象：温和替代高危习惯确有净收益，触发补偿放纵或高敏体质则适得其反。`,
        60
      )
    };
  }

  // 6. 通用实时话题推演（仅在 Live 模式命中真实知乎回答摘要且超出预设垂类时使用）
  const abMatch = clean.replace(/[？?！!。.\s]+$/g, '').match(/(.{2,12})(?:还是|抑或|VS|vs)(.{2,12})/);
  const hasRealAB = Boolean(abMatch && !/^https?:\/\//i.test(clean) && !/问题\s*#/.test(clean));
  const sideA = hasRealAB && abMatch ? capChars(abMatch[1].replace(/^.*(倾向|选择|利好|属于)/, '').trim() || abMatch[1], 8) : '正方收益前提';
  const sideB = hasRealAB && abMatch ? capChars(abMatch[2].trim(), 8) : '反方约束边界';

  return {
    category: '知乎热议·前提推演',
    divergenceTag: `${sideA}成立条件 vs ${sideB}约束阈值`,
    camp1Tag: hasRealAB ? `${capChars(sideA, 6)} · 支持派` : '正方观点 · 核心主张',
    camp1Author: '正方推演样本',
    camp1Headline: '演示样本 · 非知乎真实回答',
    camp1Claim: `围绕「${s}」，支持派指出只要关键增量资源到位且激励机制顺畅，「${sideA}」带来的长期收益大于短期阵痛。`,
    camp1Premise: `支撑「${sideA}」的增量空间充足、规则透明且个体试错缓冲垫厚实`,
    camp2Tag: hasRealAB ? `${capChars(sideB, 6)} · 审慎派` : '反方观点 · 约束边界',
    camp2Author: '审慎推演样本',
    camp2Headline: '演示样本 · 非知乎真实回答',
    camp2Claim: `审慎派提醒：头部个案往往带有幸存者偏差，一旦计入隐性转换成本与执行损耗，「${s}」更倾向「${sideB}」一侧。`,
    camp2Premise: `现实转换摩擦高企、资源禀赋受限，且成功个案具备强幸存者偏差`,
    fallacyQuote: `关于${s}哪有那么多中间态，要么闭眼冲要么彻底否定，根本不用看前提条件！`,
    fallacyTag: `非黑即白归因 · 忽略「${sideA} / ${sideB}」切换的临界前提阈值`,
    betPrompt: `1 秒直觉押注：在大多数普通人所处的真实约束下，「${s}」偏向正方（${sideA}）成立的概率约多少？`,
    leftCampLabel: hasRealAB ? `${capChars(sideB, 6)}占优 (<45%)` : '反方约束占优 (<45%)',
    rightCampLabel: hasRealAB ? `${capChars(sideA, 6)}占优 (>55%)` : '正方前提占优 (>55%)',
    levers: [
      {
        label: `「${s}」真实增量收益与资源匹配度（正向驱动）`,
        leftHint: '存量零和博弈',
        rightHint: '增量红利充沛',
        weight25: 22,
        defaultVal: 62
      },
      {
        label: `落地过程中的转换成本与执行摩擦强度（负向约束）`,
        leftHint: '低门槛可逆试错',
        rightHint: '高沉没成本锁死',
        weight25: -20,
        defaultVal: 48
      },
      {
        label: `高赞成功样本的幸存者偏差与门槛溢价（负向折价）`,
        leftHint: '普适可复现路径',
        rightHint: '极少数头部幸存',
        weight25: -18,
        defaultVal: 52
      }
    ],
    recallPoints: [
      `核验「${s}」所需的真实增量空间与资源禀赋前提`,
      `计入现实转换沉没成本与执行摩擦对纸面收益的侵蚀`,
      `识别幸存者偏差越过临界线令结论倒向「${sideB}」的边界`
    ],
    trapSummary: `脱离个体资源禀赋与转换成本直接站队「${s}」，忽略了三根前提权重拨杆跨过 50% 临界线时正反结论即刻反转。`,
    aphorism: '知乎高赞吵翻天的往往不是逻辑优劣，而是双方默认了截然不同的初始约束参数。',
    zhidaOneLiner: capChars(
      `「${s}」并非单边定论：增量充足且试错低摩擦时正方成立，沉没成本高且幸存偏差大时审慎反方占优。`,
      60
    )
  };
}

export function buildPresetsFromWeights(
  weights25: [number, number, number],
  proLabel = '顺风前提组合',
  conLabel = '逆风约束组合',
  midLabel = '现实均衡态'
): NonNullable<ZhiLabTopic['counterfactualSpec']>['presets'] {
  const proVal = (w: number) => (w >= 0 ? 82 : 20);
  const conVal = (w: number) => (w >= 0 ? 24 : 80);
  return [
    { id: 'bull', label: proLabel, p1: proVal(weights25[0]), p2: proVal(weights25[1]), p3: proVal(weights25[2]) },
    { id: 'bear', label: conLabel, p1: conVal(weights25[0]), p2: conVal(weights25[1]), p3: conVal(weights25[2]) },
    { id: 'neutral', label: midLabel, p1: 58, p2: 48, p3: 50 }
  ];
}

export function buildDynamicCounterfactualTopic(rawQueryOrUrl: string, liveSnippets?: ZhihuSearchItem[]): ZhiLabTopic {
  const clean = rawQueryOrUrl.trim();
  const isUrl = /^https?:\/\/(www\.)?zhihu\.com\/question\/\d+/i.test(clean);
  const qMatch = clean.match(/question\/(\d+)/i);
  const qId = qMatch ? qMatch[1] : 'custom';

  const lower = clean.toLowerCase();
  // Exact curated IDs or explicit mathematical lab queries route to cloned curated topics
  if (qId === '20263102' || /贝叶斯|罕见病|基率|灵敏度|误诊/.test(lower)) return structuredClone(EVERGREEN_TOPICS[0]);
  if (qId === '31849205' || /降准|货币乘数|法定准备金|大水漫灌|久期|凸性|长债/.test(lower)) return structuredClone(EVERGREEN_TOPICS[1]);
  if (qId === '49102834' || /dijkstra|负权|bellman|最短路/.test(lower)) return structuredClone(EVERGREEN_TOPICS[2]);
  if (qId === '21874930' || /特征值|特征向量|瑞利商|不变主轴/.test(lower)) return structuredClone(EVERGREEN_TOPICS[3]);

  if (qId === '65892014') return structuredClone(CROSS_DISCIPLINARY_TOPICS[0]);
  if (qId === '66120498') return structuredClone(CROSS_DISCIPLINARY_TOPICS[1]);
  if (qId === '66418209') return structuredClone(CROSS_DISCIPLINARY_TOPICS[2]);
  const exactCross = CROSS_DISCIPLINARY_TOPICS.find(
    (t) => t.questionTitle === clean || t.shortTitle === clean
  );
  if (exactCross) return structuredClone(exactCross);
  if (/ai\s*编程|初级程序员|初级岗/.test(lower)) return structuredClone(CROSS_DISCIPLINARY_TOPICS[0]);
  if (/重返办公室|强制坐班|\brto\b/.test(lower)) return structuredClone(CROSS_DISCIPLINARY_TOPICS[2]);

  const extracted = extractTopicSubject(clean || '知乎热议话题', isUrl);
  const liveTitleCandidate =
    liveSnippets?.[0]?.Title && !/^https?:\/\//i.test(liveSnippets[0].Title.trim()) ? liveSnippets[0].Title.trim() : '';
  const liveSnippetLead =
    !liveTitleCandidate && liveSnippets?.[0]?.ContentText
      ? capChars(liveSnippets[0].ContentText.replace(/\s+/g, ' ').split(/[。！？!?\n]/)[0].trim(), 28)
      : '';
  const displayTitle = isUrl
    ? liveTitleCandidate || (liveSnippetLead ? `围绕「${liveSnippetLead}」的多派观点前提拆解` : extracted.displayTitle)
    : extracted.displayTitle;
  const effectiveSubject =
    isUrl && liveTitleCandidate
      ? extractTopicSubject(liveTitleCandidate, false).subject
      : isUrl && liveSnippetLead
        ? capChars(liveSnippetLead, 10)
        : extracted.subject;

  const bp = buildDomainBlueprint(isUrl && liveTitleCandidate ? liveTitleCandidate : isUrl && liveSnippetLead ? liveSnippetLead : clean, effectiveSubject);
  const url = isUrl ? clean : `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(clean)}`;

  const hasLive0 = Boolean(liveSnippets?.[0]?.ContentText?.trim());
  const hasLive1 = Boolean(liveSnippets?.[1]?.ContentText?.trim());
  const hasLiveComment = Boolean(liveSnippets?.[0]?.CommentInfoList?.[0]?.Content?.trim());
  const isDemoSample = !hasLive0 && !hasLive1;

  const firstAuthor = hasLive0 ? liveSnippets?.[0]?.AuthorName || '知乎答主 #1' : bp.camp1Author;
  const secondAuthor = hasLive1 ? liveSnippets?.[1]?.AuthorName || '知乎答主 #2' : bp.camp2Author;
  const firstUrl = hasLive0 ? liveSnippets?.[0]?.Url || url : url;
  const secondUrl = hasLive1 ? liveSnippets?.[1]?.Url || url : url;
  const firstClaim = hasLive0 ? liveSnippets![0].ContentText.slice(0, 115) : bp.camp1Claim;
  const secondClaim = hasLive1 ? liveSnippets![1].ContentText.slice(0, 115) : bp.camp2Claim;
  const firstClaimSource: ClaimSource = hasLive0 ? 'answer_excerpt' : 'demo_sample';
  const secondClaimSource: ClaimSource = hasLive1 ? 'answer_excerpt' : 'demo_sample';
  const commentQuote = hasLiveComment ? liveSnippets![0].CommentInfoList![0].Content : bp.fallacyQuote;
  const fallacySource: FallacySource = hasLiveComment ? 'comment_excerpt' : 'demo_sample';

  const weights25: [number, number, number] = [
    bp.levers[0].weight25,
    bp.levers[1].weight25,
    bp.levers[2].weight25
  ];

  const l1Short = capChars(bp.levers[0].label.split('（')[0], 10);
  const l2Short = capChars(bp.levers[1].label.split('（')[0], 10);
  const l3Short = capChars(bp.levers[2].label.split('（')[0], 10);

  const rawDraft = `在知悟ZhiOS拆解「${capChars(effectiveSubject, 10)}」3根前提杆：当${l1Short}充足且${l2Short}受控时正方占优；一旦${l3Short}与现实摩擦越过50%临界线，审慎反方即刻反转成立。`;
  const commentDraft = capChars(rawDraft, 118);

  return {
    id: `dyn-${Buffer.from(clean || 'topic').toString('hex').slice(0, 12)}`,
    category: bp.category,
    featured: false,
    isDemoSample,
    claimSource: isDemoSample ? 'demo_sample' : 'answer_excerpt',
    camp1Author: hasLive0 ? firstAuthor : undefined,
    camp2Author: hasLive1 ? secondAuthor : undefined,
    camp1SourceUrl: hasLive0 ? firstUrl : undefined,
    camp2SourceUrl: hasLive1 ? secondUrl : undefined,
    shortTitle: isUrl && liveTitleCandidate ? capChars(liveTitleCandidate, 18) : extracted.shortTitle,
    questionTitle: displayTitle,
    questionUrl: url,
    heatLabel: liveSnippets?.length ? `实时聚合 ${liveSnippets.length} 条知乎回答` : '演示样本 · 前提推演',
    divergenceTag: bp.divergenceTag,
    labKind: 'counterfactual',
    plateNo: 'PLATE V · 动态推演',
    plateTitle: `前提敏感度反事实推演台：${capChars(effectiveSubject, 18)}`,
    plateSubtitleEn: 'Dynamic Counterfactual Premise Sensitivity Instrument',
    camps: [
      {
        id: 'dyn-camp-1',
        campTag: bp.camp1Tag,
        authorName: firstAuthor,
        authorHeadline: hasLive0 ? liveSnippets?.[0]?.AuthorBadgeText ?? '知乎回答摘要出处' : bp.camp1Headline,
        voteUpCount: hasLive0 ? liveSnippets?.[0]?.VoteUpCount ?? 0 : 0,
        commentCount: hasLive0 ? liveSnippets?.[0]?.CommentCount ?? 0 : 0,
        authorityLevel: liveSnippets?.[0]?.AuthorityLevel ?? '3',
        url: firstUrl,
        coreClaim: firstClaim,
        hiddenPremise: bp.camp1Premise,
        claimSource: firstClaimSource
      },
      {
        id: 'dyn-camp-2',
        campTag: bp.camp2Tag,
        authorName: secondAuthor,
        authorHeadline: hasLive1 ? liveSnippets?.[1]?.AuthorBadgeText ?? '知乎回答摘要出处' : bp.camp2Headline,
        voteUpCount: hasLive1 ? liveSnippets?.[1]?.VoteUpCount ?? 0 : 0,
        commentCount: hasLive1 ? liveSnippets?.[1]?.CommentCount ?? 0 : 0,
        authorityLevel: liveSnippets?.[1]?.AuthorityLevel ?? '3',
        url: secondUrl,
        coreClaim: secondClaim,
        hiddenPremise: bp.camp2Premise,
        claimSource: secondClaimSource
      }
    ],
    commentFallacy: {
      quote: commentQuote,
      likes: 0,
      flawTag: bp.fallacyTag,
      source: fallacySource
    },
    betConfig: {
      prompt: bp.betPrompt,
      unit: '%',
      options: [
        { id: 'g20', label: '≈ 20% 审慎反方占优', sub: '现实约束压倒纸面红利', numericValue: 20 },
        { id: 'g50', label: '≈ 50% 依前提阈值分化', sub: '跨过临界点结论即反转', numericValue: 50 },
        { id: 'g80', label: '≈ 80% 支持正方压倒', sub: '单向乐观忽略边界摩擦', numericValue: 80, isCommonTrap: true }
      ]
    },
    falsifyTarget: {
      trapSummary: bp.trapSummary,
      verifiedCampIndex: 0,
      boundaryFormula: `成立度 S = 50 + (${(weights25[0] / 50).toFixed(2)})×P1 + (${(weights25[1] / 50).toFixed(2)})×P2 + (${(weights25[2] / 50).toFixed(2)})×P3`,
      aphorism: bp.aphorism,
      commentDraft
    },
    counterfactualSpec: {
      leftCampLabel: bp.leftCampLabel,
      rightCampLabel: bp.rightCampLabel,
      baseScore: 50,
      levers: [
        {
          key: 'p1',
          label: bp.levers[0].label,
          leftHint: bp.levers[0].leftHint,
          rightHint: bp.levers[0].rightHint,
          weight: Number((weights25[0] / 50).toFixed(2)),
          defaultVal: bp.levers[0].defaultVal
        },
        {
          key: 'p2',
          label: bp.levers[1].label,
          leftHint: bp.levers[1].leftHint,
          rightHint: bp.levers[1].rightHint,
          weight: Number((weights25[1] / 50).toFixed(2)),
          defaultVal: bp.levers[1].defaultVal
        },
        {
          key: 'p3',
          label: bp.levers[2].label,
          leftHint: bp.levers[2].leftHint,
          rightHint: bp.levers[2].rightHint,
          weight: Number((weights25[2] / 50).toFixed(2)),
          defaultVal: bp.levers[2].defaultVal
        }
      ],
      presets: buildPresetsFromWeights(weights25, '正方顺风前提态', '反方硬约束态', '现实约束均衡态')
    },
    betPrompt: bp.betPrompt,
    leverWeights: weights25,
    recallPoints: bp.recallPoints,
    zhidaOneLiner: bp.zhidaOneLiner,
    zhidaOneLinerSource: 'offline_rules'
  };
}
