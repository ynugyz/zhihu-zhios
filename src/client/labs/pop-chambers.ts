import type { AdapterEnvelope, AnswerCamp, LabKind, ZhiLabTopic } from '../../shared/contracts.js';
import type { SwissTheme } from '../lib/share-hash.js';
import { bondCalc, clamp, draggable, esc, makeIsoFrame, pathOf, sgn, vecArrow } from './svg-primitives.js';

export interface PopChipOption {
  id: string;
  value: number;
  label: string;
  sub: string;
}

export interface PopSliderSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  leftHint?: string;
  rightHint?: string;
}

export interface PopPresetSpec {
  id: string;
  label: string;
  vals: Record<string, number>;
}

export interface PopCalcResult {
  labKind: LabKind;
  truthNumeric: number;
  truthText: string;
  unit: string;
  punchline: string;
  commentDraft: string;
  verifiedCampIndex: number;
  isFalsifiedForBet: (betVal: number) => boolean;
  extra: Record<string, unknown>;
}

export interface CartridgeRuntimeSpec {
  labKind: LabKind;
  stageHeading: string;
  prompt: string;
  unit: string;
  shortcutBet: number;
  chips: [PopChipOption, PopChipOption, PopChipOption, PopChipOption];
  sliders: PopSliderSpec[];
  defaults: Record<string, number>;
  presets: PopPresetSpec[];
  compute: (params: Record<string, number>, topic: ZhiLabTopic) => PopCalcResult;
}

function trimDraft120(s: string): string {
  const chars = Array.from(s.trim());
  if (chars.length <= 120) return s.trim();
  return chars.slice(0, 119).join('') + '…';
}

function truncChars(s: string, maxLen: number): string {
  const chars = Array.from((s || '').trim());
  if (chars.length <= maxLen) return chars.join('');
  return chars.slice(0, Math.max(1, maxLen - 1)).join('') + '…';
}

function stripSpoilerNumbers(label: string): string {
  return label.replace(/[（(][^）)]*[%×bp°][^）)]*[）)]/gi, '').replace(/\d+(\.\d+)?%/g, '').trim() || label;
}

function resolveCampProvenance(
  camp: AnswerCamp,
  topic: ZhiLabTopic,
  dataSource: AdapterEnvelope<unknown>['source']
): { href: string; linkLabel: string; votesText: string; isZhidaSummary: boolean; isLive: boolean } {
  const rawUrl = (camp.url || '').trim();
  const isSyntheticFixtureAnswer = /\/answer\/90[1-9]0[1-9]$/.test(rawUrl);
  const isLive =
    dataSource === 'zhihu_live' &&
    !topic.isDemoSample &&
    camp.claimSource !== 'demo_sample' &&
    Boolean(rawUrl) &&
    !isSyntheticFixtureAnswer;

  if (isLive) {
    const isAnswerOrArticle = /\/(answer|p)\//.test(rawUrl);
    return {
      href: rawUrl || topic.questionUrl,
      linkLabel: isAnswerOrArticle ? '查看原答 ↗' : '知乎原问 ↗',
      votesText: camp.voteUpCount > 0 ? `▲ ${camp.voteUpCount.toLocaleString()} 赞` : '回答摘要',
      isZhidaSummary: camp.claimSource === 'zhida_summary',
      isLive: true
    };
  }

  const searchHref = `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(topic.questionTitle || topic.shortTitle)}`;
  return {
    href: searchHref,
    linkLabel: '知乎搜索该议题 ↗',
    votesText: '演示样本 · 非知乎真实回答',
    isZhidaSummary: false,
    isLive: false
  };
}

export function buildCartridgeSpec(topic: ZhiLabTopic, useSisterDuration: boolean): CartridgeRuntimeSpec {
  const kind: LabKind = useSisterDuration && topic.sisterLab ? 'duration' : topic.labKind;

  if (kind === 'bayes') {
    return {
      labKind: 'bayes',
      stageHeading: '贝叶斯精密天平与 10×10 标尺矩阵样本图版',
      prompt: '普通人普筛（发病率 0.1%，灵敏度 99%，特异度 99%）拿到阳性单，真患病率大约多少？',
      unit: '%',
      shortcutBet: 50,
      chips: [
        { id: 'b10', value: 10, label: '10%', sub: '多半误报' },
        { id: 'b50', value: 50, label: '50%', sub: '五五对半' },
        { id: 'b80', value: 80, label: '80%', sub: '大概率中招' },
        { id: 'b99', value: 99, label: '99%', sub: '几乎确诊' }
      ],
      sliders: [
        { key: 'p', label: '人群发病率 p', min: 0.1, max: 20, step: 0.1, unit: '%' },
        { key: 'se', label: '检出灵敏度 Se', min: 70, max: 99.9, step: 0.1, unit: '%' },
        { key: 'sp', label: '健康特异度 Sp', min: 80, max: 99.9, step: 0.1, unit: '%' }
      ],
      defaults: { p: 0.1, se: 99.0, sp: 99.0 },
      presets: [
        { id: 'default', label: '默认罕见病普筛', vals: { p: 0.1, se: 99.0, sp: 99.0 } },
        { id: 'mid', label: '常规体检初筛', vals: { p: 1.0, se: 99.0, sp: 90.0 } },
        { id: 'clinic', label: '专科高危复检', vals: { p: 15.0, se: 99.0, sp: 99.0 } }
      ],
      compute(s) {
        const p = s.p / 100;
        const se = s.se / 100;
        const sp = s.sp / 100;
        const tpRate = p * se;
        const fpRate = (1 - p) * (1 - sp);
        const post = (tpRate / (tpRate + fpRate)) * 100;
        const sampleN = s.p <= 0.3 ? 10000 : 1000;
        const sampleLabel = sampleN === 10000 ? '每万人受检' : '每千人受检';
        const tpExact = sampleN * tpRate;
        const fpExact = sampleN * fpRate;
        const tpCount = Math.max(1, Math.round(tpExact));
        const fpDisplay = Math.abs(fpExact - 99.9) < 0.2 ? 99 : Math.max(1, Math.round(fpExact));

        return {
          labKind: 'bayes',
          truthNumeric: post,
          truthText: `${post.toFixed(2)}%`,
          unit: '%',
          punchline: `基率稀释实证：${sampleLabel}中真阳约 ${tpCount} 人（${tpExact.toFixed(1)}），假阳却高达 ${fpDisplay} 人（${fpExact.toFixed(1)}），单次阳性真实患病率仅 ${post.toFixed(2)}%。`,
          commentDraft: trimDraft120(
            `在知悟ZhiOS实测：灵敏度${s.se.toFixed(1)}%、特异度${s.sp.toFixed(1)}%下，只要普筛基率p=${s.p.toFixed(1)}%，${sampleLabel}${tpExact.toFixed(1)}个真阳会被${fpExact.toFixed(1)}个假阳淹没，真实患病率仅${post.toFixed(2)}%，先独立复检才是正解。`
          ),
          verifiedCampIndex: s.p >= 8 ? 1 : 0,
          isFalsifiedForBet: (bet) => Math.abs(post - bet) >= 12,
          extra: { tpCount, fpDisplay, tpExact: tpExact.toFixed(1), fpExact: fpExact.toFixed(1), sampleLabel }
        };
      }
    };
  }

  if (kind === 'multiplier') {
    return {
      labKind: 'multiplier',
      stageHeading: '商业银行 T 型账与三道信用阀门科学图版',
      prompt: '法定准备金率 r=10%，遇上银行惜贷超储(e=25%)与公众持现漏损(c=22%)，真实货币乘数 m 还剩几倍？',
      unit: '×',
      shortcutBet: 10.0,
      chips: [
        { id: 'm2', value: 2.2, label: '2.2×', sub: '超储截留' },
        { id: 'm5', value: 5.0, label: '5.0×', sub: '折半传导' },
        { id: 'm8', value: 8.0, label: '8.0×', sub: '近似宽松' },
        { id: 'm10', value: 10.0, label: '10.0×', sub: '课本十倍' }
      ],
      sliders: [
        { key: 'r', label: '法定准备金率 r', min: 5, max: 20, step: 0.5, unit: '%' },
        { key: 'e', label: '银行惜贷超储率 e', min: 0, max: 40, step: 1, unit: '%' },
        { key: 'c', label: '公众持现漏损率 c', min: 0, max: 35, step: 1, unit: '%' }
      ],
      defaults: { r: 10, e: 25, c: 22 },
      presets: [
        { id: 'default', label: '惜贷漏损实况', vals: { r: 10, e: 25, c: 22 } },
        { id: 'smooth', label: '顺畅信用传导', vals: { r: 10, e: 5, c: 10 } },
        { id: 'ideal', label: '课本零摩擦理想态', vals: { r: 10, e: 0, c: 0 } }
      ],
      compute(s) {
        const r = s.r / 100;
        const e = s.e / 100;
        const c = s.c / 100;
        const m = (1 + c) / (r + e + c);
        const textbookM = 1 / r;
        const shrinkPct = Math.max(0, (1 - m / textbookM) * 100);
        const B = 100;
        const dD = B / (r + e + c);
        const dR = r * dD;
        const dE = e * dD;
        const dL = Math.max(0, (1 - r - e) * dD);

        return {
          labKind: 'multiplier',
          truthNumeric: m,
          truthText: `${m.toFixed(2)}×`,
          unit: '×',
          punchline: `十倍乘数幻觉证伪：课本上限 1/r=${textbookM.toFixed(1)}×，计入银行惜贷超储 e=${s.e}% 与提现漏损 c=${s.c}% 后，真实乘数仅 ${m.toFixed(2)}×（缩水 ${shrinkPct.toFixed(0)}%）。`,
          commentDraft: trimDraft120(
            `在知悟ZhiOS用银行T型账实测：法准率r=${s.r}%时，1/r=${textbookM.toFixed(1)}×仅在零超储零提现下成立；计入超储e=${s.e}%与现金漏损c=${s.c}%后真实乘数仅${m.toFixed(2)}×，宽货币≠大水漫灌。`
          ),
          verifiedCampIndex: s.e >= 12 ? 0 : 1,
          isFalsifiedForBet: (bet) => Math.abs(m - bet) >= 1.2,
          extra: { textbookM, textbookText: `${textbookM.toFixed(1)}×`, shrinkPct: shrinkPct.toFixed(0), dD, dR, dE, dL, r, e, c }
        };
      }
    };
  }

  if (kind === 'duration') {
    return {
      labKind: 'duration',
      stageHeading: '姊妹图版 · 债券久期切线与正凸性阴影区图版',
      prompt: '面值 1,000 元 20 年期长债在降息 200bp 时，真实涨幅比「修正久期线性预测」多出多少正凸性红利？',
      unit: '元',
      shortcutBet: 0,
      chips: [
        { id: 'du0', value: 0, label: '+0元', sub: '线性无红利' },
        { id: 'du20', value: 20, label: '+20元', sub: '微幅二阶项' },
        { id: 'du45', value: 45, label: '+45元', sub: '凸性超涨红利' },
        { id: 'du120', value: 120, label: '+120元', sub: '过度外推' }
      ],
      sliders: [
        { key: 'dy', label: '收益率冲击 Δy', min: -300, max: 300, step: 10, unit: 'bp' },
        { key: 'T', label: '债券期限 T', min: 2, max: 30, step: 1, unit: '年' },
        { key: 'c', label: '票面利率 c', min: 0, max: 8, step: 0.5, unit: '%' }
      ],
      defaults: { dy: -200, T: 20, c: 4.0 },
      presets: [
        { id: 'default', label: '长债大幅降息冲击', vals: { dy: -200, T: 20, c: 4.0 } },
        { id: 'zero30', label: '超长零息债冲击', vals: { dy: -250, T: 30, c: 0.0 } },
        { id: 'hike', label: '加息抗跌护垫检验', vals: { dy: 200, T: 20, c: 4.0 } }
      ],
      compute(s) {
        const F = 1000;
        const y0 = 0.05;
        const cRate = s.c / 100;
        const dy = s.dy / 10000;
        const b0 = bondCalc(F, cRate, s.T, y0);
        const y1 = clamp(y0 + dy, 0.01, 0.11);
        const P1 = bondCalc(F, cRate, s.T, y1).P;
        const Plin = b0.P * (1 - b0.mod * (y1 - y0));
        const bonus = Math.max(0, P1 - Plin);

        return {
          labKind: 'duration',
          truthNumeric: bonus,
          truthText: `+${bonus.toFixed(1)}元`,
          unit: '元',
          punchline: `正凸性红利实证：在 ${s.dy >= 0 ? '+' : ''}${s.dy}bp 冲击下，线性久期估算 ${Plin.toFixed(1)} 元，而精确凸现值达 ${P1.toFixed(1)} 元，多出 +${bonus.toFixed(1)} 元「涨多跌少」缓冲。`,
          commentDraft: trimDraft120(
            `在知悟ZhiOS实测${s.T}年长债：收益率变动${s.dy}bp时，修正久期线性预测${Plin.toFixed(1)}元，真实凸曲线现值${P1.toFixed(1)}元，二阶正凸性额外贡献+${bonus.toFixed(1)}元涨多跌少红利。`
          ),
          verifiedCampIndex: 0,
          isFalsifiedForBet: (bet) => Math.abs(bonus - bet) >= 15,
          extra: { y0, y1, cRate, T: s.T, P0: b0.P, mod: b0.mod, cv: b0.cv, P1, Plin, bonus }
        };
      }
    };
  }

  if (kind === 'dijkstra') {
    return {
      labKind: 'dijkstra',
      stageHeading: '4 点零环图 Dijkstra 贪心击穿制图板',
      prompt: '4 点零环 DAG：S→A(3), S→B(2), B→T(2)，加 1 条负边 A→B(w = −3)，标准 Dijkstra 算汇点 T 会偏多少？',
      unit: '',
      shortcutBet: 0,
      chips: [
        { id: 'd0', value: 0, label: '0.0', sub: '无环照样算对' },
        { id: 'd1', value: 1.0, label: '+1.0', sub: '轻微误差' },
        { id: 'd2', value: 2.0, label: '+2.0', sub: '锁死漏算真解' },
        { id: 'd5', value: 5.0, label: '死循环', sub: '队列卡死' }
      ],
      sliders: [
        { key: 'w', label: '跨支边权 w(A→B)', min: -6, max: 4, step: 0.5, unit: '' },
        { key: 'wSA', label: '上支边权 w(S→A)', min: 2.5, max: 6, step: 0.5, unit: '' },
        { key: 'wBT', label: '汇点边权 w(B→T)', min: 1, max: 4, step: 0.5, unit: '' }
      ],
      defaults: { w: -3.0, wSA: 3.0, wBT: 2.0 },
      presets: [
        { id: 'default', label: '单负边击穿态', vals: { w: -3.0, wSA: 3.0, wBT: 2.0 } },
        { id: 'safe', label: '零权安全边界', vals: { w: 0.0, wSA: 3.0, wBT: 2.0 } },
        { id: 'deep', label: '深度负权失真', vals: { w: -5.0, wSA: 3.0, wBT: 2.0 } }
      ],
      compute(s) {
        const wSB = 2.0;
        const dijB = wSB;
        const dijT = wSB + s.wBT;
        const viaAB = s.wSA + s.w;
        const bfB = Math.min(wSB, viaAB);
        const bfT = bfB + s.wBT;
        const errT = Math.max(0, dijT - bfT);
        const critW = wSB - s.wSA;
        const breached = errT > 1e-6;

        return {
          labKind: 'dijkstra',
          truthNumeric: errT,
          truthText: `+${errT.toFixed(1)}`,
          unit: '',
          punchline: breached
            ? `零负环照样击穿：全图无环，仅因 w(A→B)=${sgn(s.w, 1)} < ${critW.toFixed(1)}，B=2.0 抢先出堆锁死进 S，导致汇点 T 错算为 ${dijT.toFixed(1)}（真解 ${bfT.toFixed(1)}，偏差 +${errT.toFixed(1)}）。`
            : `当前处于非负安全边界（w=${sgn(s.w, 1)} ≥ ${critW.toFixed(1)}），Dijkstra 与 Bellman-Ford 均输出 T=${bfT.toFixed(1)}；向左拖过 ${critW.toFixed(1)} 即刻击穿。`,
          commentDraft: trimDraft120(
            `在知悟ZhiOS实测4点零环DAG(S→A=${s.wSA.toFixed(1)},S→B=2,B→T=${s.wBT.toFixed(1)})：全图无负环，只要w(A→B)=${sgn(s.w, 1)}越过${critW.toFixed(1)}，标准Dijkstra锁死d[B]=2漏掉真解${bfT.toFixed(1)}。`
          ),
          verifiedCampIndex: 0,
          isFalsifiedForBet: (bet) => Math.abs(errT - bet) >= 0.8,
          extra: { w: s.w, wSA: s.wSA, wSB, wBT: s.wBT, dijB, dijT, bfB, bfT, errT, critW, breached }
        };
      }
    };
  }

  if (kind === 'eigen') {
    return {
      labKind: 'eigen',
      stageHeading: '矩阵变换不变主轴与极坐标共线图版',
      prompt: '对对称矩阵 A = [2.2, 0.9; 0.9, 2.2]，输入向量 v 指向哪个角度，输出 Av 才完全不偏转（共线锁定）？',
      unit: '°',
      shortcutBet: 90,
      chips: [
        { id: 'e0', value: 0, label: '0°', sub: '横坐标轴' },
        { id: 'e20', value: 20, label: '20°', sub: '任意偏角' },
        { id: 'e45', value: 45, label: '45°', sub: '对角耦合主轴' },
        { id: 'e90', value: 90, label: '90°', sub: '纵坐标轴' }
      ],
      sliders: [
        { key: 'deg', label: '输入向量角 φ', min: 0, max: 360, step: 1, unit: '°' },
        { key: 'a12', label: '非对角耦合 a₁₂', min: -2.0, max: 2.0, step: 0.1, unit: '' },
        { key: 'a21', label: '非对角耦合 a₂₁', min: -2.0, max: 2.0, step: 0.1, unit: '' }
      ],
      defaults: { deg: 90, a12: 0.9, a21: 0.9, a11: 2.2, a22: 2.2 },
      presets: [
        { id: 'default', label: '纵轴偏转检验', vals: { deg: 90, a12: 0.9, a21: 0.9, a11: 2.2, a22: 2.2 } },
        { id: 'lock45', label: '主轴共线锁定', vals: { deg: 45, a12: 0.9, a21: 0.9, a11: 2.2, a22: 2.2 } },
        { id: 'lock135', label: '次主轴正交锁定', vals: { deg: 135, a12: 0.9, a21: 0.9, a11: 2.2, a22: 2.2 } },
        { id: 'rot', label: '纯旋转无实主轴', vals: { deg: 45, a12: -1.8, a21: 1.8, a11: 0.0, a22: 0.0 } }
      ],
      compute(s) {
        const a = s.a11 ?? 2.2;
        const b = s.a12;
        const c = s.a21;
        const d = s.a22 ?? 2.2;
        const tr = a + d;
        const det = a * d - b * c;
        const disc = tr * tr - 4 * det;
        const hasReal = disc >= -1e-4;
        const sq = hasReal ? Math.sqrt(Math.max(0, disc)) : 0;
        const l1 = hasReal ? (tr + sq) / 2 : 0;
        const l2 = hasReal ? (tr - sq) / 2 : 0;

        let mainDeg = 45;
        const axesDeg: number[] = [];
        if (hasReal) {
          const calcAng = (lam: number): number | null => {
            const r1x = a - lam;
            const r1y = b;
            const r2x = c;
            const r2y = d - lam;
            const rad =
              Math.hypot(r1x, r1y) >= Math.hypot(r2x, r2y)
                ? Math.hypot(r1x, r1y) < 1e-4
                  ? null
                  : Math.atan2(-r1x, r1y)
                : Math.hypot(r2x, r2y) < 1e-4
                  ? null
                  : Math.atan2(-r2x, r2y);
            if (rad === null) return null;
            let dg = Math.round((rad * 180) / Math.PI) % 180;
            if (dg < 0) dg += 180;
            return dg;
          };
          const d1 = calcAng(l1);
          const d2 = calcAng(l2);
          if (d1 !== null) axesDeg.push(d1);
          if (d2 !== null && d2 !== d1) axesDeg.push(d2);
          if (axesDeg.length > 0) mainDeg = axesDeg[0];
        }

        const rad = (s.deg * Math.PI) / 180;
        const vx = Math.cos(rad);
        const vy = Math.sin(rad);
        const avx = a * vx + b * vy;
        const avy = c * vx + d * vy;
        const nAv = Math.hypot(avx, avy);
        const cross = vx * avy - vy * avx;
        const rq = vx * avx + vy * avy;
        const sinT = nAv > 1e-5 ? cross / nAv : 0;
        const locked = hasReal && nAv > 0.05 && Math.abs(sinT) < 0.05;

        return {
          labKind: 'eigen',
          truthNumeric: mainDeg,
          truthText: hasReal ? `${mainDeg}°` : '无实轴',
          unit: '°',
          punchline: !hasReal
            ? `纯旋转矩阵判别式 Δ < 0：实平面内任意向量均被旋转偏置（sinθ=${sgn(sinT, 2)}），不存在不变实特征主轴。`
            : locked
              ? `共线锁定达成（φ=${Math.round(s.deg)}°）：输出 Av 与输入 v 严格同向，缩放特征值 λ=${rq.toFixed(2)}，原坐标轴不变错觉当场证伪。`
              : `在 φ=${Math.round(s.deg)}° 处输出 Av 被耦合项拽偏（sinθ=${sgn(sinT, 3)} ≠ 0）；真实不变主轴位于 ${axesDeg.join('° / ')}°（直拖圆环上 v 可吸合锁定）。`,
          commentDraft: trimDraft120(
            `在知悟ZhiOS绕单位圆实测向量v：对矩阵A=[2.2,${b.toFixed(1)};${c.toFixed(1)},2.2]，原0°/90°轴均被非对角项拽偏(sinθ≠0)；仅旋至${mainDeg}°主轴(λ=${l1.toFixed(2)})才共线锁定Av=λv。`
          ),
          verifiedCampIndex: Math.abs(b - c) < 1e-3 ? 1 : 0,
          isFalsifiedForBet: (bet) => !hasReal || Math.abs(mainDeg - bet) >= 10,
          extra: { a, b, c, d, hasReal, l1, l2, axesDeg, vx, vy, avx, avy, rq, sinT, locked, deg: s.deg }
        };
      }
    };
  }

  // Default: counterfactual (CART 05 & custom /api/analyze topics)
  const cf = topic.counterfactualSpec ?? {
    leftCampLabel: '审慎反方占优 (<45%)',
    rightCampLabel: '扩容正方占优 (>55%)',
    baseScore: 50,
    levers: [
      { key: 'p1' as const, label: '真实增量红利弹性', leftHint: '存量锁死', rightHint: '长尾爆发', weight: 0.44, defaultVal: 68 },
      { key: 'p2' as const, label: '生产容错与人类追责门槛', leftHint: '玩具脚本', rightHint: '核心兜底', weight: 0.36, defaultVal: 72 },
      { key: 'p3' as const, label: '纯样板重复搬砖占比', leftHint: '复杂跨域', rightHint: '全靠模板', weight: -0.42, defaultVal: 35 }
    ],
    presets: [
      { id: 'p_up', label: '增量爆发场景', p1: 82, p2: 74, p3: 28 },
      { id: 'p_dn', label: '存量收缩场景', p1: 24, p2: 55, p3: 78 },
      { id: 'p_mid', label: '结构分化均衡态', p1: 54, p2: 62, p3: 52 }
    ]
  };
  const [L1, L2, L3] = cf.levers;
  const trapOpt = topic.betConfig.options.find((o) => o.isCommonTrap) ?? topic.betConfig.options[0];

  return {
    labKind: 'counterfactual',
    stageHeading: topic.isDemoSample ? '多派核心立场（演示样本） × 6 节点前提关系图' : '知乎回答出处锚点 × 6 节点前提关系图',
    prompt: topic.betConfig.prompt,
    unit: '%',
    shortcutBet: trapOpt ? trapOpt.numericValue : 20,
    chips: [
      { id: 'cf20', value: 20, label: '20%', sub: '反方显著占优' },
      { id: 'cf45', value: 45, label: '45%', sub: '审慎派略占优' },
      { id: 'cf65', value: 65, label: '65%', sub: '正方前提成立' },
      { id: 'cf85', value: 85, label: '85%', sub: '正方压倒多数' }
    ],
    sliders: [
      { key: 'p1', label: L1.label.split('（')[0], min: 0, max: 100, step: 1, unit: '%', leftHint: L1.leftHint, rightHint: L1.rightHint },
      { key: 'p2', label: L2.label.split('（')[0], min: 0, max: 100, step: 1, unit: '%', leftHint: L2.leftHint, rightHint: L2.rightHint },
      { key: 'p3', label: L3.label.split('（')[0], min: 0, max: 100, step: 1, unit: '%', leftHint: L3.leftHint, rightHint: L3.rightHint }
    ],
    defaults: { p1: L1.defaultVal, p2: L2.defaultVal, p3: L3.defaultVal },
    presets: cf.presets.map((pr, idx) => ({
      id: pr.id || `pre-${idx}`,
      label: stripSpoilerNumbers(pr.label),
      vals: { p1: pr.p1, p2: pr.p2, p3: pr.p3 }
    })),
    compute(s, t) {
      const c1 = L1.weight * (s.p1 - 50);
      const c2 = L2.weight * (s.p2 - 50);
      const c3 = L3.weight * (s.p3 - 50);
      const score = clamp(Math.round(cf.baseScore + c1 + c2 + c3), 4, 96);
      const oppScore = 100 - score;
      const rightWins = score >= 50;
      const winnerIdx = rightWins ? 0 : Math.min(1, t.camps.length - 1);
      const winnerCamp = t.camps[winnerIdx] ?? t.camps[0];

      return {
        labKind: 'counterfactual',
        truthNumeric: score,
        truthText: `${score}%`,
        unit: '%',
        punchline:
          score >= 55
            ? `前提推演比分 ${score}% : ${oppScore}%——「${winnerCamp.campTag}」占优，越过 50% 临界线后单边悲观直觉被证伪。`
            : score <= 45
              ? `反事实反转 ${score}% : ${oppScore}%——现实摩擦前提压过纸面红利，「${winnerCamp.campTag}」隐含前提成立。`
              : `临界均衡区（${score}% ≈ 50%）：正反两派各有现实前提支撑，微调任一前提拨杆即可令结论反转。`,
        commentDraft: trimDraft120(t.falsifyTarget.commentDraft),
        verifiedCampIndex: winnerIdx,
        isFalsifiedForBet: (bet) => Math.abs(score - bet) >= 14 || (bet < 50 && score >= 55) || (bet > 50 && score <= 45),
        extra: { score, oppScore, c1, c2, c3, cf, s }
      };
    }
  };
}

interface SwissSvgPalette {
  panelBg: string;
  cardBg: string;
  bandBg: string;
  ink: string;
  sub: string;
  monument: string;
  hairline: string;
  gridFaint: string;
  axis: string;
  cinnabar: string;
  cinnabarSoft: string;
  pine: string;
  pineSoft: string;
  ochre: string;
  ochreSoft: string;
  slate: string;
  onAccent: string;
}

function paletteFor(theme: SwissTheme): SwissSvgPalette {
  if (theme === 'swiss-ink') {
    return {
      panelBg: '#191816',
      cardBg: '#11100F',
      bandBg: '#22201D',
      ink: '#F4F1EA',
      sub: '#BDB7AD',
      monument: '#45413B',
      hairline: '#2F2C28',
      gridFaint: '#24221F',
      axis: '#8E887E',
      cinnabar: '#E84738',
      cinnabarSoft: '#2D1917',
      pine: '#3EB07A',
      pineSoft: '#15281F',
      ochre: '#E09F3E',
      ochreSoft: '#292014',
      slate: '#7AA5C9',
      onAccent: '#11100F'
    };
  }
  return {
    panelBg: '#FCFBF8',
    cardBg: '#F7F5F0',
    bandBg: '#EFECE4',
    ink: '#11100F',
    sub: '#3E3A36',
    monument: '#1F1D1B',
    hairline: '#CCC6BA',
    gridFaint: '#EAE6DC',
    axis: '#5C564E',
    cinnabar: '#D12B1E',
    cinnabarSoft: '#F9E6E4',
    pine: '#155D3E',
    pineSoft: '#E2EFE8',
    ochre: '#A86814',
    ochreSoft: '#F6ECDC',
    slate: '#243B53',
    onAccent: '#FCFBF8'
  };
}

function renderSwissGridDefs(pal: SwissSvgPalette, prefix: string): string {
  return `
    <pattern id="${prefix}-grid" patternUnits="userSpaceOnUse" width="20" height="20">
      <path d="M 20 0 L 0 0 0 20" fill="none" stroke="${pal.gridFaint}" stroke-width="0.9"/>
    </pattern>
    <pattern id="${prefix}-hatch-cin" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(-45)">
      <rect width="7" height="7" fill="${pal.cinnabarSoft}"/>
      <line x1="0" y1="0" x2="0" y2="7" stroke="${pal.cinnabar}" stroke-width="2.1"/>
    </pattern>
    <pattern id="${prefix}-hatch-pine" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(-45)">
      <rect width="6" height="6" fill="${pal.pineSoft}"/>
      <line x1="0" y1="0" x2="0" y2="6" stroke="${pal.pine}" stroke-width="1.6" stroke-opacity="0.55"/>
    </pattern>
  `;
}

export function renderPopChamber(
  stageEl: HTMLElement,
  spec: CartridgeRuntimeSpec,
  calc: PopCalcResult,
  opts: {
    theme: SwissTheme;
    showTruth: boolean;
    betVal: number | null;
    topic: ZhiLabTopic;
    dataSource?: AdapterEnvelope<unknown>['source'];
    onParamDrag: (key: string, val: number) => void;
  }
): void {
  const { theme, showTruth, betVal, topic, dataSource = 'offline_curated', onParamDrag } = opts;
  const pal = paletteFor(theme);

  // =========================================================================
  // 1. CART 01: 10x10 Calibrated Specimen Matrix + Swiss Precision Balance
  // =========================================================================
  if (spec.labKind === 'bayes') {
    const ex = calc.extra as {
      tpCount: number;
      fpDisplay: number;
      tpExact: string;
      fpExact: string;
      sampleLabel: string;
    };
    const tpActive = showTruth ? clamp(ex.tpCount, 0, 100) : 0;
    const fpActive = showTruth ? clamp(ex.fpDisplay, 0, 100) : 0;

    const tpCells = Array.from({ length: 100 }, (_, i) => {
      if (!showTruth) {
        return `<span class="mcell ${i < 10 ? 'mcell--locked' : 'mcell--empty'}"></span>`;
      }
      return `<span class="mcell ${i < tpActive ? 'mcell--tp' : 'mcell--empty'}"></span>`;
    }).join('');

    const fpCells = Array.from({ length: 100 }, (_, i) => {
      if (!showTruth) {
        return `<span class="mcell ${i < 10 ? 'mcell--locked' : 'mcell--empty'}"></span>`;
      }
      return `<span class="mcell ${i < fpActive ? 'mcell--fp' : 'mcell--empty'}"></span>`;
    }).join('');

    const tiltDeg = showTruth
      ? clamp(((ex.fpDisplay - ex.tpCount) / Math.max(1, ex.fpDisplay + ex.tpCount)) * 16.5, -15, 15)
      : 0;

    const tpWeightH = showTruth ? clamp(8 + (tpActive / 100) * 16, 9, 24) : 12;
    const fpWeightH = showTruth ? clamp(8 + (fpActive / 100) * 16, 9, 24) : 12;

    // Protractor radial tick marks around fulcrum (94, 62)
    let arcTicks = '';
    for (const deg of [-18, -12, -6, 0, 6, 12, 18]) {
      const rad = ((deg - 90) * Math.PI) / 180;
      const rIn = deg === 0 ? 31 : 34;
      const rOut = 41;
      const x1 = 94 + Math.cos(rad) * rIn;
      const y1 = 62 + Math.sin(rad) * rIn;
      const x2 = 94 + Math.cos(rad) * rOut;
      const y2 = 62 + Math.sin(rad) * rOut;
      arcTicks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${
        deg === 0 ? pal.cinnabar : pal.axis
      }" stroke-width="${deg === 0 ? '1.8' : '1.1'}"/>`;
    }

    stageEl.innerHTML = `
      <div class="bayes-chamber-grid">
        <div class="glass-jar glass-jar--pine">
          <div class="jar-cap">
            <span>PLATE 1A · 真阳样本皿</span>
            <span class="jar-cap-code">TP · 10×10 矩阵</span>
          </div>
          <div class="matrix-wafer-wrap" aria-hidden="true">
            <div class="matrix-ruler-top"><span>01</span><span>05</span><span>10 · N=100</span></div>
            <div class="jar-matrix-100">${tpCells}</div>
          </div>
          <div class="jar-readout-row">
            <strong class="jar-count-strong" data-testid="bayes-tp-count">${showTruth ? `真阳 ${ex.tpCount} 例` : '真阳 ?? 例'}</strong>
            <span class="jar-sample-sub">${showTruth ? `${ex.sampleLabel} ${ex.tpExact}` : '待启封核算'}</span>
          </div>
        </div>

        <div class="scale-tower">
          <div class="truth-arcade-screen ${showTruth ? '' : 'is-locked'}">
            <span class="truth-screen-label">后验概率 P(D|+)</span>
            <strong class="truth-screen-val" data-testid="bayes-truth-val">${showTruth ? calc.truthText : '??.?%'}</strong>
          </div>

          <svg viewBox="0 0 188 100" width="180" height="96" aria-hidden="true">
            <!-- 精密量角弧与铅垂零位 -->
            <path d="M 54 34 A 42 42 0 0 1 134 34" fill="none" stroke="${pal.hairline}" stroke-width="1.2"/>
            ${arcTicks}
            <line x1="94" y1="18" x2="94" y2="88" stroke="${pal.hairline}" stroke-width="1" stroke-dasharray="3 2"/>

            <!-- 可倾转精密横梁与双侧法码盘 -->
            <g data-testid="bayes-scale-beam" data-tilt="${tiltDeg.toFixed(1)}" transform="rotate(${tiltDeg.toFixed(1)}, 94, 62)">
              <!-- 中央检流指针 -->
              <line x1="94" y1="62" x2="94" y2="23" stroke="${pal.cinnabar}" stroke-width="2"/>
              <polygon points="94,19 91,26 97,26" fill="${pal.cinnabar}"/>

              <!-- 主横梁 -->
              <line x1="18" y1="62" x2="170" y2="62" stroke="${pal.ink}" stroke-width="2.8" stroke-linecap="butt"/>
              <rect x="15" y="59" width="6" height="6" fill="${pal.ink}"/>
              <rect x="167" y="59" width="6" height="6" fill="${pal.ink}"/>

              <!-- 左盘（TP 松绿配重） -->
              <line x1="28" y1="62" x2="28" y2="75" stroke="${pal.axis}" stroke-width="1.3"/>
              <line x1="14" y1="75" x2="42" y2="75" stroke="${pal.ink}" stroke-width="2"/>
              <rect x="18" y="${(75 - tpWeightH).toFixed(1)}" width="20" height="${tpWeightH.toFixed(1)}" fill="${
                showTruth ? pal.pine : pal.bandBg
              }" stroke="${pal.ink}" stroke-width="1.3"/>

              <!-- 右盘（FP 朱砂配重） -->
              <line x1="160" y1="62" x2="160" y2="75" stroke="${pal.axis}" stroke-width="1.3"/>
              <line x1="146" y1="75" x2="174" y2="75" stroke="${pal.ink}" stroke-width="2"/>
              <rect x="150" y="${(75 - fpWeightH).toFixed(1)}" width="20" height="${fpWeightH.toFixed(1)}" fill="${
                showTruth ? pal.cinnabar : pal.bandBg
              }" stroke="${pal.ink}" stroke-width="1.3"/>
            </g>

            <!-- 瑞士精密刀口支座 -->
            <polygon points="94,62 81,90 107,90" fill="${pal.bandBg}" stroke="${pal.ink}" stroke-width="1.6" stroke-linejoin="miter"/>
            <rect x="70" y="90" width="48" height="5" fill="${pal.ink}"/>
            <circle cx="94" cy="62" r="4" fill="${pal.panelBg}" stroke="${pal.ink}" stroke-width="1.6"/>
          </svg>

          <span class="scale-status-chip">${
            showTruth
              ? ex.fpDisplay > ex.tpCount
                ? `${ex.fpDisplay}:${ex.tpCount} 假阳压沉天平`
                : `${ex.tpCount}:${ex.fpDisplay} 真阳反超占优`
              : '0.0° 水平锁盘待启封'
          }</span>
        </div>

        <div class="glass-jar glass-jar--cinnabar">
          <div class="jar-cap">
            <span>PLATE 1B · 假阳误报皿</span>
            <span class="jar-cap-code">FP · 10×10 矩阵</span>
          </div>
          <div class="matrix-wafer-wrap" aria-hidden="true">
            <div class="matrix-ruler-top"><span>01</span><span>05</span><span>10 · N=100</span></div>
            <div class="jar-matrix-100">${fpCells}</div>
          </div>
          <div class="jar-readout-row">
            <strong class="jar-count-strong" data-testid="bayes-fp-count">${showTruth ? `假阳 ${ex.fpDisplay} 例` : '假阳 ?? 例'}</strong>
            <span class="jar-sample-sub">${showTruth ? `${ex.sampleLabel} ${ex.fpExact}` : '待启封核算'}</span>
          </div>
        </div>
      </div>
    `;
    return;
  }

  // =========================================================================
  // 2. CART 02 Primary: Bank T-Account + 6-Round Decay + Multiplier Atlas
  // =========================================================================
  if (spec.labKind === 'multiplier') {
    const ex = calc.extra as {
      textbookM: number;
      textbookText: string;
      shrinkPct: string;
      dD: number;
      dR: number;
      dE: number;
      dL: number;
      r: number;
      e: number;
      c: number;
    };
    const BY = 198;
    const MAXH = 122;
    const ceilM = Math.max(ex.textbookM, calc.truthNumeric, betVal ?? 0, 10.5);
    const hBook = clamp((ex.textbookM / ceilM) * MAXH, 14, MAXH);
    const hReal = showTruth ? clamp((calc.truthNumeric / ceilM) * MAXH, 10, MAXH) : MAXH * 0.45;
    const qRatio = clamp((1 - ex.r - ex.e) / (1 + ex.c), 0.05, 0.96);

    const totTH = 116;
    const hR = Math.max(15, totTH * ex.r);
    const hE = Math.max(ex.e > 0 ? 15 : 0, totTH * ex.e);
    const hL = Math.max(20, totTH - hR - hE);
    const scaleT = totTH / (hR + hE + hL);
    const rPx = hR * scaleT;
    const ePx = hE * scaleT;
    const lPx = hL * scaleT;

    let roundsSvg = '';
    const decayPts: Array<[number, number]> = [];
    for (let k = 0; k < 6; k++) {
      const ratioK = Math.pow(qRatio, k);
      const bh = showTruth ? Math.max(7, ratioK * 114) : 48;
      const bx = 250 + k * 31;
      const topY = BY - bh;
      decayPts.push([bx + 10, topY]);
      roundsSvg += `<rect x="${bx}" y="${topY.toFixed(1)}" width="20" height="${bh.toFixed(1)}" fill="${
        showTruth ? pal.pine : pal.bandBg
      }" stroke="${pal.ink}" stroke-width="1"/>`;
      roundsSvg += `<text x="${bx + 10}" y="218" text-anchor="middle" fill="${pal.sub}" font-size="10" font-weight="700">R${k + 1}</text>`;
    }
    const decayCurveSvg = showTruth
      ? `<path d="${pathOf(decayPts)}" fill="none" stroke="${pal.cinnabar}" stroke-width="1.8" stroke-dasharray="4 3"/>`
      : '';

    let betMarkerSvg = '';
    if (betVal !== null) {
      const yBet = clamp(BY - (betVal / ceilM) * MAXH, BY - MAXH + 4, BY - 12);
      betMarkerSvg = `
        <line data-testid="intuition-marker-line" x1="474" y1="${yBet.toFixed(1)}" x2="662" y2="${yBet.toFixed(1)}" stroke="${pal.ochre}" stroke-width="2" stroke-dasharray="5 3"/>
        <rect x="596" y="${(yBet - 10).toFixed(1)}" width="68" height="20" fill="${pal.ochre}" stroke="${pal.ink}" stroke-width="1"/>
        <text x="630" y="${(yBet + 4).toFixed(1)}" text-anchor="middle" fill="${pal.onAccent}" font-size="10" font-weight="800">押 ${betVal.toFixed(1)}×</text>
      `;
    }

    stageEl.innerHTML = `
      <svg class="pop-lab-svg" viewBox="0 0 680 234" role="img" aria-label="商业银行 T 型账与货币乘数交互实验图版">
        <defs>${renderSwissGridDefs(pal, 'mult')}</defs>

        <!-- 左舱：银行 T 型账 -->
        <rect x="8" y="8" width="218" height="218" fill="url(#mult-grid)" stroke="${pal.monument}" stroke-width="1.5"/>
        <rect x="8" y="8" width="218" height="26" fill="${pal.bandBg}" stroke="${pal.monument}" stroke-width="1"/>
        <text x="18" y="25" fill="${pal.ink}" font-size="11.5" font-weight="800">FIG. 2A · 银行 T 型账 (B=100亿)</text>

        <text x="64" y="52" text-anchor="middle" fill="${pal.sub}" font-size="10" font-weight="700">资产端去向</text>
        <text x="170" y="52" text-anchor="middle" fill="${pal.sub}" font-size="10" font-weight="700">派生存款</text>
        <line x1="20" y1="58" x2="214" y2="58" stroke="${pal.ink}" stroke-width="2"/>
        <line x1="118" y1="42" x2="118" y2="196" stroke="${pal.ink}" stroke-width="1.5"/>

        <rect x="24" y="68" width="82" height="${rPx.toFixed(1)}" fill="${pal.slate}" stroke="${pal.panelBg}" stroke-width="1"/>
        <rect x="24" y="${(68 + rPx).toFixed(1)}" width="82" height="${ePx.toFixed(1)}" fill="url(#mult-hatch-cin)" stroke="${pal.cinnabar}" stroke-width="1.2"/>
        <rect x="24" y="${(68 + rPx + ePx).toFixed(1)}" width="82" height="${lPx.toFixed(1)}" fill="${pal.pine}" stroke="${pal.panelBg}" stroke-width="1"/>

        <rect x="130" y="68" width="80" height="${totTH}" fill="${pal.panelBg}" stroke="${pal.ink}" stroke-width="1.3"/>
        <text x="170" y="131" text-anchor="middle" fill="${pal.ink}" font-size="13.5" font-weight="800">${showTruth ? `${ex.dD.toFixed(0)}亿` : '???亿'}</text>

        <text x="117" y="216" text-anchor="middle" fill="${pal.sub}" font-size="10" font-weight="700">
          ${showTruth ? `法准${ex.dR.toFixed(0)} · 超储${ex.dE.toFixed(0)} · 放贷${ex.dL.toFixed(0)}` : '盲押揭晓 T 型账截留明细'}
        </text>

        <!-- 中舱：6 轮派生衰减 -->
        <rect x="236" y="8" width="214" height="218" fill="url(#mult-grid)" stroke="${pal.monument}" stroke-width="1.5"/>
        <rect x="236" y="8" width="214" height="26" fill="${pal.bandBg}" stroke="${pal.monument}" stroke-width="1"/>
        <text x="246" y="25" fill="${pal.ink}" font-size="11.5" font-weight="800">FIG. 2B · 多轮派生指数衰减</text>
        <text x="246" y="51" fill="${pal.sub}" font-size="10" font-weight="700">单轮留存率 q = ${(qRatio * 100).toFixed(0)}%</text>

        <line x1="246" y1="141" x2="440" y2="141" stroke="${pal.hairline}" stroke-width="1" stroke-dasharray="3 3"/>
        <line x1="246" y1="84" x2="440" y2="84" stroke="${pal.hairline}" stroke-width="1" stroke-dasharray="3 3"/>
        <line x1="246" y1="${BY}" x2="440" y2="${BY}" stroke="${pal.ink}" stroke-width="1.8"/>
        ${roundsSvg}
        ${decayCurveSvg}

        <!-- 右舱：课本 1/r vs 实测乘数 m -->
        <rect x="460" y="8" width="212" height="218" fill="url(#mult-grid)" stroke="${pal.monument}" stroke-width="1.5"/>
        <rect x="460" y="8" width="212" height="26" fill="${pal.bandBg}" stroke="${pal.monument}" stroke-width="1"/>
        <text x="470" y="25" fill="${pal.ink}" font-size="11.5" font-weight="800">FIG. 2C · 理论上限 vs 实测</text>

        <line x1="472" y1="${(BY - MAXH * 0.5).toFixed(1)}" x2="662" y2="${(BY - MAXH * 0.5).toFixed(1)}" stroke="${pal.hairline}" stroke-width="1" stroke-dasharray="3 3"/>
        <line x1="472" y1="${BY}" x2="662" y2="${BY}" stroke="${pal.ink}" stroke-width="1.8"/>

        <rect x="480" y="${(BY - hBook).toFixed(1)}" width="38" height="${hBook.toFixed(1)}" fill="url(#mult-hatch-cin)" stroke="${pal.cinnabar}" stroke-width="1.4"/>
        <text x="499" y="${Math.max(54, BY - hBook - 7).toFixed(1)}" text-anchor="middle" fill="${pal.cinnabar}" font-size="11.5" font-weight="800" data-testid="mult-textbook-val">${ex.textbookText}</text>
        <text x="499" y="218" text-anchor="middle" fill="${pal.sub}" font-size="10" font-weight="700">课本1/r</text>

        <rect x="536" y="${(BY - hReal).toFixed(1)}" width="38" height="${hReal.toFixed(1)}" fill="${showTruth ? pal.pine : pal.bandBg}" stroke="${pal.ink}" stroke-width="1.4"/>
        <text x="555" y="${Math.max(54, BY - hReal - 7).toFixed(1)}" text-anchor="middle" fill="${pal.pine}" font-size="11.5" font-weight="800" data-testid="mult-truth-val">${showTruth ? calc.truthText : '?.??×'}</text>
        <text x="555" y="218" text-anchor="middle" fill="${pal.ink}" font-size="10" font-weight="800">实测m</text>

        ${betMarkerSvg}
      </svg>
    `;
    return;
  }

  // =========================================================================
  // 3. CART 02 Sister: Bond Duration Tangent & Shaded Convexity Bonus Plate
  // =========================================================================
  if (spec.labKind === 'duration') {
    const ex = calc.extra as {
      y0: number;
      y1: number;
      cRate: number;
      T: number;
      P0: number;
      mod: number;
      cv: number;
      P1: number;
      Plin: number;
      bonus: number;
    };
    const X0 = 54;
    const XW = 368;
    const Y0 = 48;
    const YH = 148;
    const YLO = 0.008;
    const YHI = 0.11;
    const PMAX = 2400;
    const sx = (y: number) => X0 + ((y - YLO) / (YHI - YLO)) * XW;
    const sy = (p: number) => Y0 + YH - clamp(p / PMAX, 0, 1) * YH;

    const ptsCurve: Array<[number, number]> = [];
    const ptsLin: Array<[number, number]> = [];
    for (let i = 0; i <= 60; i++) {
      const yy = YLO + ((YHI - YLO) * i) / 60;
      const pReal = bondCalc(1000, ex.cRate, ex.T, yy).P;
      const pTangent = ex.P0 * (1 - ex.mod * (yy - ex.y0));
      ptsCurve.push([sx(yy), sy(pReal)]);
      ptsLin.push([sx(yy), sy(pTangent)]);
    }

    // Build shaded convexity region polygon between y0 and y1
    const yStart = Math.min(ex.y0, ex.y1);
    const yEnd = Math.max(ex.y0, ex.y1);
    const bonusPolyPts: Array<[number, number]> = [];
    if (Math.abs(yEnd - yStart) > 0.001) {
      for (let i = 0; i <= 24; i++) {
        const yy = yStart + ((yEnd - yStart) * i) / 24;
        bonusPolyPts.push([sx(yy), sy(bondCalc(1000, ex.cRate, ex.T, yy).P)]);
      }
      for (let i = 24; i >= 0; i--) {
        const yy = yStart + ((yEnd - yStart) * i) / 24;
        const pTan = ex.P0 * (1 - ex.mod * (yy - ex.y0));
        bonusPolyPts.push([sx(yy), sy(pTan)]);
      }
    }
    const bonusPolySvg =
      bonusPolyPts.length > 4
        ? `<path d="${pathOf(bonusPolyPts)} Z" fill="url(#dur-hatch-pine)" stroke="none"/>`
        : '';

    const x0Pt = sx(ex.y0);
    const y0Pt = sy(ex.P0);
    const x1 = sx(ex.y1);
    const y1Real = sy(ex.P1);
    const y1Lin = sy(ex.Plin);

    stageEl.innerHTML = `
      <svg class="pop-lab-svg" viewBox="0 0 680 236" role="img" aria-label="债券久期切线与正凸性红利交互实验图版">
        <defs>${renderSwissGridDefs(pal, 'dur')}</defs>

        <rect x="8" y="8" width="430" height="220" fill="url(#dur-grid)" stroke="${pal.monument}" stroke-width="1.5"/>
        <rect x="8" y="8" width="430" height="26" fill="${pal.bandBg}" stroke="${pal.monument}" stroke-width="1"/>
        <text x="18" y="25" fill="${pal.ink}" font-size="11.5" font-weight="800">FIG. 2D · 债券凸曲线 P(y) 与久期切线 P_lin (可直拖圆钮)</text>

        <!-- 坐标刻度参考网格与图例 -->
        <line x1="${X0}" y1="${sy(800).toFixed(1)}" x2="${X0 + XW}" y2="${sy(800).toFixed(1)}" stroke="${pal.hairline}" stroke-width="1" stroke-dasharray="3 3"/>
        <line x1="${X0}" y1="${sy(1600).toFixed(1)}" x2="${X0 + XW}" y2="${sy(1600).toFixed(1)}" stroke="${pal.hairline}" stroke-width="1" stroke-dasharray="3 3"/>
        <line x1="${x0Pt.toFixed(1)}" y1="${Y0}" x2="${x0Pt.toFixed(1)}" y2="${Y0 + YH}" stroke="${pal.hairline}" stroke-width="1" stroke-dasharray="3 3"/>

        <text x="${X0 - 6}" y="${(sy(1600) + 4).toFixed(1)}" text-anchor="end" fill="${pal.sub}" font-size="9.5" font-weight="700">1600</text>
        <text x="${X0 - 6}" y="${(sy(800) + 4).toFixed(1)}" text-anchor="end" fill="${pal.sub}" font-size="9.5" font-weight="700">800</text>

        <!-- 图例角标（固定右上角，零重叠） -->
        <rect x="262" y="42" width="164" height="38" fill="${pal.panelBg}" stroke="${pal.hairline}" stroke-width="1"/>
        <line x1="270" y1="53" x2="290" y2="53" stroke="${pal.pine}" stroke-width="2.6"/>
        <text x="296" y="57" fill="${pal.ink}" font-size="9.5" font-weight="700">真实凸曲线 P(y)</text>
        <line x1="270" y1="71" x2="290" y2="71" stroke="${pal.cinnabar}" stroke-width="1.8" stroke-dasharray="4 3"/>
        <text x="296" y="75" fill="${pal.sub}" font-size="9.5" font-weight="700">久期线性切线 P_lin</text>

        <line x1="${X0}" y1="${Y0 + YH}" x2="${X0 + XW}" y2="${Y0 + YH}" stroke="${pal.ink}" stroke-width="1.6"/>
        <line x1="${X0}" y1="${Y0}" x2="${X0}" y2="${Y0 + YH}" stroke="${pal.ink}" stroke-width="1.6"/>
        <text x="${X0}" y="${Y0 + YH + 17}" fill="${pal.sub}" font-size="10" font-weight="700">1% 收益率</text>
        <text x="${x0Pt.toFixed(1)}" y="${Y0 + YH + 17}" text-anchor="middle" fill="${pal.ink}" font-size="10" font-weight="800">y₀=5%</text>
        <text x="${X0 + XW}" y="${Y0 + YH + 17}" text-anchor="end" fill="${pal.sub}" font-size="10" font-weight="700">11% 收益率</text>

        ${bonusPolySvg}
        <path d="${pathOf(ptsLin)}" fill="none" stroke="${pal.cinnabar}" stroke-width="2" stroke-dasharray="5 4"/>
        <path d="${pathOf(ptsCurve)}" fill="none" stroke="${pal.pine}" stroke-width="3"/>

        <line data-testid="intuition-marker-line" x1="${x1.toFixed(1)}" y1="${y1Real.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1Lin.toFixed(1)}" stroke="${pal.ochre}" stroke-width="3.2"/>
        <circle cx="${x0Pt.toFixed(1)}" cy="${y0Pt.toFixed(1)}" r="4.5" fill="${pal.ink}"/>

        <g class="svg-drag-knob" id="dur-drag-knob" tabindex="0" role="slider" aria-label="拖动冲击后收益率">
          <circle cx="${x1.toFixed(1)}" cy="${y1Real.toFixed(1)}" r="15" fill="transparent"/>
          <rect x="${(x1 - 6.5).toFixed(1)}" y="${(y1Real - 6.5).toFixed(1)}" width="13" height="13" fill="${pal.panelBg}" stroke="${pal.cinnabar}" stroke-width="2.5"/>
        </g>

        <!-- 右侧瑞士对账栏 -->
        <rect x="448" y="8" width="224" height="220" fill="${pal.panelBg}" stroke="${pal.monument}" stroke-width="1.5"/>
        <rect x="448" y="8" width="224" height="26" fill="${pal.bandBg}" stroke="${pal.monument}" stroke-width="1"/>
        <text x="460" y="25" fill="${pal.ink}" font-size="11.5" font-weight="800">正凸性二阶红利核算</text>

        <rect x="462" y="44" width="196" height="50" fill="${pal.cardBg}" stroke="${pal.hairline}" stroke-width="1"/>
        <text x="474" y="63" fill="${pal.sub}" font-size="10" font-weight="700">修正久期切线预测 P_lin</text>
        <text x="646" y="85" text-anchor="end" fill="${pal.cinnabar}" font-size="15" font-weight="800">${ex.Plin.toFixed(1)}元</text>

        <rect x="462" y="102" width="196" height="50" fill="${pal.cardBg}" stroke="${pal.hairline}" stroke-width="1"/>
        <text x="474" y="121" fill="${pal.sub}" font-size="10" font-weight="700">精确凸曲线现值 P(y₁)</text>
        <text x="646" y="143" text-anchor="end" fill="${pal.pine}" font-size="15" font-weight="800">${showTruth ? `${ex.P1.toFixed(1)}元` : '????元'}</text>

        <rect x="462" y="160" width="196" height="56" fill="${pal.pineSoft}" stroke="${pal.pine}" stroke-width="1.6"/>
        <text x="474" y="180" fill="${pal.sub}" font-size="10" font-weight="800">正凸性红利 ΔP (阴影高度)</text>
        <text x="646" y="205" text-anchor="end" fill="${pal.pine}" font-size="18" font-weight="800" data-testid="duration-bonus-val">${showTruth ? calc.truthText : '+??.?元'}</text>
      </svg>
    `;

    const svg = stageEl.querySelector<SVGSVGElement>('svg');
    const knob = stageEl.querySelector('#dur-drag-knob');
    if (svg && knob) {
      draggable(knob, svg, (pt) => {
        const yTarget = YLO + clamp((pt.x - X0) / XW, 0, 1) * (YHI - YLO);
        const bp = clamp(Math.round(((yTarget - ex.y0) * 10000) / 10) * 10, -300, 300);
        onParamDrag('dy', bp);
      });
    }
    return;
  }

  // =========================================================================
  // 4. CART 03: Dijkstra Negative Edge Breach on Swiss Coordinate Plate
  // =========================================================================
  if (spec.labKind === 'dijkstra') {
    const ex = calc.extra as {
      w: number;
      wSA: number;
      wSB: number;
      wBT: number;
      dijB: number;
      dijT: number;
      bfB: number;
      bfT: number;
      errT: number;
      critW: number;
      breached: boolean;
    };
    const RX0 = 54;
    const RXW = 352;
    const wx = (v: number) => RX0 + ((v - -6) / 10) * RXW;
    const activeBreach = showTruth && ex.breached;

    const nS: [number, number] = [66, 112];
    const nA: [number, number] = [218, 58];
    const nB: [number, number] = [218, 162];
    const nT: [number, number] = [374, 112];
    const R = 19;

    const edge = (p1: [number, number], p2: [number, number], color: string, width = 2.4) => {
      const dx = p2[0] - p1[0];
      const dy = p2[1] - p1[1];
      const L = Math.hypot(dx, dy);
      return vecArrow(p1[0] + (dx / L) * (R + 4), p1[1] + (dy / L) * (R + 4), p2[0] - (dx / L) * (R + 4), p2[1] - (dy / L) * (R + 4), color, width, 8.5);
    };

    let rulerTicks = '';
    for (let tv = -6; tv <= 4; tv += 2) {
      const tx = wx(tv);
      rulerTicks += `<line x1="${tx.toFixed(1)}" y1="201" x2="${tx.toFixed(1)}" y2="211" stroke="${pal.axis}" stroke-width="1.2"/>`;
    }

    const critX = clamp(wx(ex.critW), RX0, RX0 + RXW);

    stageEl.innerHTML = `
      <svg class="pop-lab-svg" viewBox="0 0 680 242" role="img" aria-label="Dijkstra 零负环单负边击穿实验图版">
        <defs>${renderSwissGridDefs(pal, 'dij')}</defs>

        <rect x="8" y="8" width="426" height="226" fill="url(#dij-grid)" stroke="${pal.monument}" stroke-width="1.5"/>
        <rect x="8" y="8" width="426" height="26" fill="${pal.bandBg}" stroke="${pal.monument}" stroke-width="1"/>
        <text x="18" y="25" fill="${pal.ink}" font-size="11.5" font-weight="800">FIG. 3A · 4 点零环 DAG 贪心击穿板 (直拖底部负权游标)</text>

        ${edge(nS, nA, activeBreach ? pal.pine : pal.axis, 2.5)}
        ${edge(nS, nB, activeBreach ? pal.sub : pal.axis, 2.2)}
        ${edge(nA, nB, ex.w < 0 ? pal.cinnabar : pal.axis, 2.8)}
        ${edge(nB, nT, activeBreach ? pal.pine : pal.axis, 2.5)}

        <!-- 锐利直角边权标牌 -->
        <rect x="102" y="56" width="64" height="20" fill="${pal.panelBg}" stroke="${pal.ink}" stroke-width="1.1"/>
        <text x="134" y="70" text-anchor="middle" fill="${pal.ink}" font-size="11" font-weight="800">+${ex.wSA.toFixed(1)}</text>

        <rect x="102" y="144" width="64" height="20" fill="${pal.panelBg}" stroke="${pal.ink}" stroke-width="1.1"/>
        <text x="134" y="158" text-anchor="middle" fill="${pal.ink}" font-size="11" font-weight="800">+2.0</text>

        <rect x="232" y="99" width="78" height="22" fill="${ex.w < 0 ? pal.cinnabar : pal.ochre}" stroke="${pal.ink}" stroke-width="1.2"/>
        <text x="271" y="114" text-anchor="middle" fill="${pal.onAccent}" font-size="11" font-weight="800">w=${sgn(ex.w, 1)}</text>

        <rect x="280" y="144" width="64" height="20" fill="${pal.panelBg}" stroke="${pal.ink}" stroke-width="1.1"/>
        <text x="312" y="158" text-anchor="middle" fill="${pal.ink}" font-size="11" font-weight="800">+${ex.wBT.toFixed(1)}</text>

        <!-- 临界击穿状态角标（右上空白区，零碰撞） -->
        <rect x="294" y="44" width="128" height="22" fill="${activeBreach ? pal.cinnabarSoft : pal.pineSoft}" stroke="${
          activeBreach ? pal.cinnabar : pal.pine
        }" stroke-width="1.2"/>
        <text x="358" y="59" text-anchor="middle" fill="${activeBreach ? pal.cinnabar : pal.pine}" font-size="10" font-weight="800">${
          activeBreach ? 'B 锁死 d=2 · 击穿!' : `阈值 w*=${ex.critW.toFixed(1)}`
        }</text>

        <!-- 4 枚双环瑞士制图节点 -->
        <circle cx="${nS[0]}" cy="${nS[1]}" r="${R + 2.5}" fill="${pal.panelBg}" stroke="${pal.ink}" stroke-width="1.2"/>
        <circle cx="${nS[0]}" cy="${nS[1]}" r="${R - 1}" fill="${pal.slate}" stroke="${pal.ink}" stroke-width="1.4"/>
        <text x="${nS[0]}" y="${nS[1] + 5}" text-anchor="middle" fill="#FCFBF8" font-size="13.5" font-weight="800">S</text>

        <circle cx="${nA[0]}" cy="${nA[1]}" r="${R + 2.5}" fill="${pal.panelBg}" stroke="${pal.ink}" stroke-width="1.2"/>
        <circle cx="${nA[0]}" cy="${nA[1]}" r="${R - 1}" fill="${pal.bandBg}" stroke="${pal.ink}" stroke-width="1.4"/>
        <text x="${nA[0]}" y="${nA[1] + 5}" text-anchor="middle" fill="${pal.ink}" font-size="13.5" font-weight="800">A</text>

        <circle cx="${nB[0]}" cy="${nB[1]}" r="${R + 2.5}" fill="${pal.panelBg}" stroke="${activeBreach ? pal.cinnabar : pal.ink}" stroke-width="1.5"/>
        <circle cx="${nB[0]}" cy="${nB[1]}" r="${R - 1}" fill="${activeBreach ? pal.cinnabar : pal.pine}" stroke="${pal.ink}" stroke-width="1.4"/>
        <text x="${nB[0]}" y="${nB[1] + 5}" text-anchor="middle" fill="${pal.onAccent}" font-size="13.5" font-weight="800">B</text>

        <circle cx="${nT[0]}" cy="${nT[1]}" r="${R + 2.5}" fill="${pal.panelBg}" stroke="${activeBreach ? pal.cinnabar : pal.ink}" stroke-width="1.5"/>
        <circle cx="${nT[0]}" cy="${nT[1]}" r="${R - 1}" fill="${activeBreach ? pal.cinnabar : pal.pine}" stroke="${pal.ink}" stroke-width="1.4"/>
        <text x="${nT[0]}" y="${nT[1] + 5}" text-anchor="middle" fill="${pal.onAccent}" font-size="13.5" font-weight="800">T</text>

        <!-- 底部可拖拽精密负权标尺 -->
        <rect x="${RX0}" y="202" width="${Math.max(0, critX - RX0).toFixed(1)}" height="8" fill="${pal.cinnabarSoft}" stroke="none"/>
        <line x1="${RX0}" y1="206" x2="${RX0 + RXW}" y2="206" stroke="${pal.ink}" stroke-width="2"/>
        ${rulerTicks}
        <line x1="${critX.toFixed(1)}" y1="196" x2="${critX.toFixed(1)}" y2="216" stroke="${pal.cinnabar}" stroke-width="2.4"/>
        <text x="${RX0}" y="226" fill="${pal.cinnabar}" font-size="10" font-weight="800">-6.0 负权击穿区</text>
        <text x="${RX0 + RXW}" y="226" text-anchor="end" fill="${pal.sub}" font-size="10" font-weight="700">+4.0 非负安全区</text>

        <g class="svg-drag-knob" id="dij-drag-knob" tabindex="0" role="slider" aria-label="拖动跨支边权 w(A→B)">
          <circle cx="${wx(ex.w).toFixed(1)}" cy="206" r="15" fill="transparent"/>
          <rect x="${(wx(ex.w) - 6.5).toFixed(1)}" y="199.5" width="13" height="13" fill="${pal.panelBg}" stroke="${pal.cinnabar}" stroke-width="2.5"/>
        </g>

        <!-- 右侧瑞士对账栏 -->
        <rect x="444" y="8" width="228" height="226" fill="${pal.panelBg}" stroke="${pal.monument}" stroke-width="1.5"/>
        <rect x="444" y="8" width="228" height="26" fill="${pal.bandBg}" stroke="${pal.monument}" stroke-width="1"/>
        <text x="456" y="25" fill="${pal.ink}" font-size="11.5" font-weight="800">贪心锁死集合 vs 真最短路</text>

        <rect x="458" y="44" width="200" height="54" fill="${pal.cardBg}" stroke="${pal.hairline}" stroke-width="1"/>
        <text x="470" y="64" fill="${pal.sub}" font-size="10" font-weight="700">Dijkstra 贪心输出 d[T]</text>
        <text x="646" y="88" text-anchor="end" fill="${pal.cinnabar}" font-size="16" font-weight="800">${showTruth ? ex.dijT.toFixed(1) : '?.?'}</text>

        <rect x="458" y="106" width="200" height="54" fill="${pal.cardBg}" stroke="${pal.hairline}" stroke-width="1"/>
        <text x="470" y="126" fill="${pal.sub}" font-size="10" font-weight="700">Bellman-Ford 真解 d*[T]</text>
        <text x="646" y="150" text-anchor="end" fill="${pal.pine}" font-size="16" font-weight="800">${showTruth ? ex.bfT.toFixed(1) : '?.?'}</text>

        <rect x="458" y="168" width="200" height="56" fill="${activeBreach ? pal.cinnabarSoft : pal.ochreSoft}" stroke="${
          activeBreach ? pal.cinnabar : pal.ochre
        }" stroke-width="1.6"/>
        <text x="470" y="188" fill="${pal.sub}" font-size="10" font-weight="800">贪心锁死失真偏差 Δ</text>
        <text x="646" y="213" text-anchor="end" fill="${activeBreach ? pal.cinnabar : pal.ochre}" font-size="18" font-weight="800" data-testid="dijkstra-err-val">${
          showTruth ? calc.truthText : '+?.?'
        }</text>
      </svg>
    `;

    const svg = stageEl.querySelector<SVGSVGElement>('svg');
    const knob = stageEl.querySelector('#dij-drag-knob');
    if (svg && knob) {
      draggable(knob, svg, (pt) => {
        const raw = -6 + clamp((pt.x - RX0) / RXW, 0, 1) * 10;
        onParamDrag('w', Math.round(raw * 2) / 2);
      });
    }
    return;
  }

  // =========================================================================
  // 5. CART 04: Eigenvector Polar Coordinate Atlas Plate (Direct Drag)
  // =========================================================================
  if (spec.labKind === 'eigen') {
    const ex = calc.extra as {
      a: number;
      b: number;
      c: number;
      d: number;
      hasReal: boolean;
      l1: number;
      l2: number;
      axesDeg: number[];
      vx: number;
      vy: number;
      avx: number;
      avy: number;
      rq: number;
      sinT: number;
      locked: boolean;
      deg: number;
    };
    const F = makeIsoFrame(14, 34, 412, 196, 0, 0, 29);
    const o: [number, number] = [F.sx(0), F.sy(0)];
    const pv: [number, number] = [F.sx(ex.vx * 1.45), F.sy(ex.vy * 1.45)];
    const pav: [number, number] = [F.sx(ex.avx * 0.92), F.sy(ex.avy * 0.92)];

    const ePts: Array<[number, number]> = [];
    for (let k = 0; k <= 72; k++) {
      const tk = (k / 72) * Math.PI * 2;
      ePts.push([F.sx((ex.a * Math.cos(tk) + ex.b * Math.sin(tk)) * 0.92), F.sy((ex.c * Math.cos(tk) + ex.d * Math.sin(tk)) * 0.92)]);
    }

    let polarTicks = '';
    const unitR = F.scale * 1.45;
    for (let deg = 0; deg < 360; deg += 30) {
      const rad = (deg * Math.PI) / 180;
      const r1 = deg % 90 === 0 ? unitR - 4 : unitR - 2.5;
      const r2 = unitR + 3;
      polarTicks += `<line x1="${(o[0] + Math.cos(rad) * r1).toFixed(1)}" y1="${(o[1] - Math.sin(rad) * r1).toFixed(1)}" x2="${(
        o[0] + Math.cos(rad) * r2
      ).toFixed(1)}" y2="${(o[1] - Math.sin(rad) * r2).toFixed(1)}" stroke="${pal.axis}" stroke-width="1.1"/>`;
    }

    let axesSvg = '';
    if (showTruth && ex.hasReal) {
      ex.axesDeg.forEach((dg) => {
        const rad = (dg * Math.PI) / 180;
        axesSvg += `<line x1="${F.sx(-3.2 * Math.cos(rad)).toFixed(1)}" y1="${F.sy(-3.2 * Math.sin(rad)).toFixed(1)}" x2="${F.sx(
          3.2 * Math.cos(rad)
        ).toFixed(1)}" y2="${F.sy(3.2 * Math.sin(rad)).toFixed(1)}" stroke="${pal.pine}" stroke-width="1.8" stroke-dasharray="6 4"/>`;
      });
    }

    let betRaySvg = '';
    if (betVal !== null) {
      const br = (betVal * Math.PI) / 180;
      betRaySvg = `<line data-testid="intuition-marker-line" x1="${o[0].toFixed(1)}" y1="${o[1].toFixed(1)}" x2="${F.sx(
        2.8 * Math.cos(br)
      ).toFixed(1)}" y2="${F.sy(2.8 * Math.sin(br)).toFixed(1)}" stroke="${pal.ochre}" stroke-width="2" stroke-dasharray="5 3"/>`;
    }

    const lockRingsSvg = ex.locked
      ? `<circle cx="${pav[0].toFixed(1)}" cy="${pav[1].toFixed(1)}" r="12" fill="none" stroke="${pal.pine}" stroke-width="2.2"/><circle cx="${pav[0].toFixed(
          1
        )}" cy="${pav[1].toFixed(1)}" r="18" fill="none" stroke="${pal.ochre}" stroke-width="1.5" stroke-dasharray="4 3"/>`
      : '';

    stageEl.innerHTML = `
      <svg class="pop-lab-svg" viewBox="0 0 680 244" role="img" aria-label="矩阵特征向量不变主轴与共线锁定实验图版">
        <defs>${renderSwissGridDefs(pal, 'eig')}</defs>

        <rect x="8" y="8" width="420" height="228" fill="url(#eig-grid)" stroke="${pal.monument}" stroke-width="1.5"/>
        <rect x="8" y="8" width="420" height="26" fill="${pal.bandBg}" stroke="${pal.monument}" stroke-width="1"/>
        <text x="18" y="25" fill="${pal.ink}" font-size="11.5" font-weight="800">FIG. 4A · 极坐标不变主轴制图板 (直拖圆环上输入向量 v)</text>

        <line x1="16" y1="${o[1].toFixed(1)}" x2="420" y2="${o[1].toFixed(1)}" stroke="${pal.axis}" stroke-width="1.1"/>
        <line x1="${o[0].toFixed(1)}" y1="38" x2="${o[0].toFixed(1)}" y2="228" stroke="${pal.axis}" stroke-width="1.1"/>

        <path d="${pathOf(ePts)} Z" fill="none" stroke="${pal.sub}" stroke-width="1.3" stroke-dasharray="4 4"/>
        <circle cx="${o[0].toFixed(1)}" cy="${o[1].toFixed(1)}" r="${unitR.toFixed(1)}" fill="none" stroke="${pal.ink}" stroke-width="1.3"/>
        ${polarTicks}

        ${axesSvg}
        ${betRaySvg}
        ${lockRingsSvg}
        ${vecArrow(o[0], o[1], pav[0], pav[1], ex.locked ? pal.pine : pal.cinnabar, 3.2, 9.5)}
        ${vecArrow(o[0], o[1], pv[0], pv[1], pal.slate, 2.8, 8.5)}

        <g class="svg-drag-knob" id="eigen-drag-knob" data-testid="eigen-drag-knob" tabindex="0" role="slider" aria-label="绕圆环直接拖拽输入向量 v">
          <circle cx="${pv[0].toFixed(1)}" cy="${pv[1].toFixed(1)}" r="17" fill="transparent"/>
          <rect x="${(pv[0] - 6.5).toFixed(1)}" y="${(pv[1] - 6.5).toFixed(1)}" width="13" height="13" fill="${pal.panelBg}" stroke="${pal.slate}" stroke-width="2.5"/>
        </g>

        <!-- 右侧瑞士遥测栏 -->
        <rect x="438" y="8" width="234" height="228" fill="${pal.panelBg}" stroke="${pal.monument}" stroke-width="1.5"/>
        <rect x="438" y="8" width="234" height="26" fill="${pal.bandBg}" stroke="${pal.monument}" stroke-width="1"/>
        <text x="450" y="25" fill="${pal.ink}" font-size="11.5" font-weight="800">空间主轴共线遥测栏</text>

        <rect x="452" y="44" width="206" height="48" fill="${pal.cardBg}" stroke="${pal.hairline}" stroke-width="1"/>
        <text x="464" y="62" fill="${pal.sub}" font-size="10" font-weight="700">当前方位角 φ · 瑞利商 λ</text>
        <text x="646" y="83" text-anchor="end" fill="${pal.ink}" font-size="13.5" font-weight="800">φ=${Math.round(ex.deg)}° · λ≈${ex.rq.toFixed(2)}</text>

        <rect x="452" y="100" width="206" height="50" fill="${pal.cardBg}" stroke="${pal.hairline}" stroke-width="1"/>
        <text x="464" y="119" fill="${pal.sub}" font-size="10" font-weight="700">耦合偏转正弦 sin θ</text>
        <text x="646" y="141" text-anchor="end" fill="${ex.locked ? pal.pine : pal.cinnabar}" font-size="14" font-weight="800" data-testid="eigen-sin-val">${
          ex.locked ? '0.000 (锁定✓)' : sgn(ex.sinT, 3)
        }</text>

        <rect x="452" y="158" width="206" height="66" fill="${ex.locked ? pal.pineSoft : pal.bandBg}" stroke="${
          ex.locked ? pal.pine : pal.monument
        }" stroke-width="1.6"/>
        <text x="464" y="179" fill="${pal.sub}" font-size="10" font-weight="800">${ex.locked ? '共线锁定达成 Av = λv' : '真实不变主轴方位'}</text>
        <text x="646" y="210" text-anchor="end" fill="${ex.locked ? pal.pine : pal.ink}" font-size="17" font-weight="800" data-testid="eigen-truth-val">${
          showTruth ? (ex.hasReal ? `${ex.axesDeg.join('° / ')}°` : '实空间无主轴') : '??° 待启封'
        }</text>
      </svg>
    `;

    const svg = stageEl.querySelector<SVGSVGElement>('svg');
    const knob = stageEl.querySelector('#eigen-drag-knob');
    if (svg && knob) {
      draggable(
        knob,
        svg,
        (pt) => {
          const wx = F.ux(pt.x);
          const wy = F.uy(pt.y);
          if (Math.hypot(wx, wy) < 0.05) return;
          let dg = Math.round((Math.atan2(wy, wx) * 180) / Math.PI);
          if (dg < 0) dg += 360;
          onParamDrag('deg', dg % 360);
        },
        (step) => {
          onParamDrag('deg', (((Math.round(ex.deg + step) % 360) + 360) % 360));
        }
      );
    }
    return;
  }

  // =========================================================================
  // 6. CART 05: Explicit Author Provenance Links + 6-Node Read-Only Premise SVG
  // =========================================================================
  const ex = calc.extra as {
    score: number;
    oppScore: number;
    c1: number;
    c2: number;
    c3: number;
    cf: NonNullable<ZhiLabTopic['counterfactualSpec']>;
    s: Record<string, number>;
  };
  const rightCamp = topic.camps[0];
  const leftCamp = topic.camps[1] ?? topic.camps[0];
  const rightWins = ex.score >= 50;

  const proProv = resolveCampProvenance(rightCamp, topic, dataSource);
  const conProv = resolveCampProvenance(leftCamp, topic, dataSource);

  const levers = ex.cf.levers;
  const leverStates = [
    { idx: 1, key: 'p1', label: levers[0].label.split('（')[0], weight: levers[0].weight, val: ex.s.p1 ?? levers[0].defaultVal, c: ex.c1, cx: 118, x: 20 },
    { idx: 2, key: 'p2', label: levers[1].label.split('（')[0], weight: levers[1].weight, val: ex.s.p2 ?? levers[1].defaultVal, c: ex.c2, cx: 340, x: 242 },
    { idx: 3, key: 'p3', label: levers[2].label.split('（')[0], weight: levers[2].weight, val: ex.s.p3 ?? levers[2].defaultVal, c: ex.c3, cx: 562, x: 464 }
  ];

  // Build Tier 2 -> Tier 3 dynamic weighted pathway connectors
  let pathwaysSvg = '';
  const proAnchor: [number, number] = [162, 134];
  const conAnchor: [number, number] = [518, 134];

  for (const lv of leverStates) {
    const startY = 114;
    const pullsPro = lv.c >= 0;
    const wActive = (1.6 + clamp(Math.abs(lv.c) / 5.5, 0.2, 2.8)).toFixed(1);

    if (!showTruth) {
      pathwaysSvg += `<line x1="${lv.cx}" y1="${startY}" x2="${proAnchor[0]}" y2="${proAnchor[1]}" stroke="${pal.axis}" stroke-width="1.1" stroke-dasharray="3 3"/>`;
      pathwaysSvg += `<line x1="${lv.cx}" y1="${startY}" x2="${conAnchor[0]}" y2="${conAnchor[1]}" stroke="${pal.axis}" stroke-width="1.1" stroke-dasharray="3 3"/>`;
    } else if (pullsPro) {
      pathwaysSvg += `<line x1="${lv.cx}" y1="${startY}" x2="${conAnchor[0]}" y2="${conAnchor[1]}" stroke="${pal.hairline}" stroke-width="0.9" stroke-dasharray="3 3"/>`;
      pathwaysSvg += `<line x1="${lv.cx}" y1="${startY}" x2="${proAnchor[0]}" y2="${proAnchor[1]}" stroke="${pal.pine}" stroke-width="${wActive}"/>`;
    } else {
      pathwaysSvg += `<line x1="${lv.cx}" y1="${startY}" x2="${proAnchor[0]}" y2="${proAnchor[1]}" stroke="${pal.hairline}" stroke-width="0.9" stroke-dasharray="3 3"/>`;
      pathwaysSvg += `<line x1="${lv.cx}" y1="${startY}" x2="${conAnchor[0]}" y2="${conAnchor[1]}" stroke="${pal.cinnabar}" stroke-width="${wActive}"/>`;
    }
  }

  // Build Middle 3 Read-Only Premise Nodes (Nodes 2, 3, 4)
  const midNodesSvg = leverStates
    .map((lv) => {
      const nodeNo = lv.idx + 1;
      const strokeColor = !showTruth ? pal.monument : lv.c >= 0 ? pal.pine : pal.cinnabar;
      const bgFill = !showTruth ? pal.panelBg : Math.abs(lv.c) >= 6 ? (lv.c >= 0 ? pal.pineSoft : pal.cinnabarSoft) : pal.panelBg;
      const signTag = lv.weight >= 0 ? '+' : '−';
      const detailStr = showTruth
        ? `当前 ${Math.round(lv.val)}% · ${lv.c >= 0 ? '正方' : '反方'} ${sgn(lv.c, 1)}pt`
        : `当前 ${Math.round(lv.val)}% · 权重 |${Math.abs(lv.weight).toFixed(2)}|`;
      const detailColor = !showTruth ? pal.sub : lv.c >= 0 ? pal.pine : pal.cinnabar;

      return `
        <g data-testid="cf-map-node-${nodeNo}" data-node-role="premise">
          <rect x="${lv.x}" y="70" width="196" height="44" fill="${bgFill}" stroke="${strokeColor}" stroke-width="${showTruth && Math.abs(lv.c) >= 4 ? '1.8' : '1.2'}"/>
          <rect x="${lv.x}" y="70" width="196" height="3" fill="${strokeColor}"/>
          <text x="${lv.x + 9}" y="88" fill="${pal.ink}" font-size="10.4" font-weight="800">P${lv.idx}(${signTag}) · ${esc(truncChars(lv.label, 10))}</text>
          <text x="${lv.x + 9}" y="107" fill="${detailColor}" font-size="9.7" font-weight="700">${esc(detailStr)}</text>
        </g>
      `;
    })
    .join('');

  // Bottom Threshold Scale inside SVG (y = 186..212)
  const SX0 = 20;
  const SXW = 640;
  const xPos = (pctVal: number) => SX0 + (clamp(pctVal, 0, 100) / 100) * SXW;
  const barScore = showTruth ? ex.score : 50;

  let betFlagSvg = '';
  if (betVal !== null) {
    const xb = xPos(betVal);
    betFlagSvg = `<line data-testid="intuition-marker-line" x1="${xb.toFixed(1)}" y1="183" x2="${xb.toFixed(1)}" y2="201" stroke="${pal.ochre}" stroke-width="2.6"/>`;
  }

  stageEl.innerHTML = `
    <div class="cf-arena-wrap">
      <!-- 正反派观点与原答主显性溯源卡片 -->
      <div class="cf-duel-grid">
        <article class="cf-camp-pod ${showTruth && rightWins ? 'is-leading' : ''}" data-testid="cf-pro-card">
          <div class="cf-pod-status-bar" data-testid="cf-win-badge-pro">
            <span>${showTruth ? (rightWins ? '● 当前前提命中 · 占优' : '○ 当前前提受抑 · 次位') : '◌ 待盲押核验'}</span>
            <span>PRO · 正方立场</span>
          </div>
          <div class="cf-pod-main">
            <div class="cf-pod-stance-col">
              <span class="cf-camp-label">${esc(rightCamp.campTag)}</span>
              <span class="cf-camp-premise-mini" title="${esc(rightCamp.hiddenPremise)}">前提：${esc(rightCamp.hiddenPremise)}</span>
            </div>
            <strong class="cf-camp-score" data-testid="cf-right-score">${showTruth ? `${ex.score}%` : '??%'}</strong>
          </div>
          <div class="cf-provenance-foot">
            <span class="cf-author-cite">
              ${
                proProv.isLive
                  ? proProv.isZhidaSummary
                    ? `直答概括 · 非原文 · 出处参考 @${esc(rightCamp.authorName)} <span class="cf-author-votes">(${esc(proProv.votesText)})</span>`
                    : `出处：@${esc(rightCamp.authorName)} <span class="cf-author-votes">${esc(proProv.votesText)}</span>`
                  : '演示样本 · 非知乎真实回答'
              }
            </span>
            <a
              class="cf-provenance-link"
              data-testid="cf-provenance-link-pro"
              href="${esc(proProv.href)}"
              target="_blank"
              rel="noopener noreferrer"
            >${esc(proProv.linkLabel)}</a>
          </div>
        </article>

        <div class="cf-vs-badge" aria-hidden="true">50%<br>VS</div>

        <article class="cf-camp-pod cf-camp-pod--right ${showTruth && !rightWins ? 'is-leading' : ''}" data-testid="cf-con-card">
          <div class="cf-pod-status-bar" data-testid="cf-win-badge-con">
            <span>${showTruth ? (!rightWins ? '● 当前前提命中 · 占优' : '○ 当前前提受抑 · 次位') : '◌ 待盲押核验'}</span>
            <span>CON · 反方立场</span>
          </div>
          <div class="cf-pod-main">
            <div class="cf-pod-stance-col">
              <span class="cf-camp-label">${esc(leftCamp.campTag)}</span>
              <span class="cf-camp-premise-mini" title="${esc(leftCamp.hiddenPremise)}">前提：${esc(leftCamp.hiddenPremise)}</span>
            </div>
            <strong class="cf-camp-score" data-testid="cf-left-score">${showTruth ? `${ex.oppScore}%` : '??%'}</strong>
          </div>
          <div class="cf-provenance-foot">
            <span class="cf-author-cite">
              ${
                conProv.isLive
                  ? conProv.isZhidaSummary
                    ? `直答概括 · 非原文 · 出处参考 @${esc(leftCamp.authorName)} <span class="cf-author-votes">(${esc(conProv.votesText)})</span>`
                    : `出处：@${esc(leftCamp.authorName)} <span class="cf-author-votes">${esc(conProv.votesText)}</span>`
                  : '演示样本 · 非知乎真实回答'
              }
            </span>
            <a
              class="cf-provenance-link"
              data-testid="cf-provenance-link-con"
              href="${esc(conProv.href)}"
              target="_blank"
              rel="noopener noreferrer"
            >${esc(conProv.linkLabel)}</a>
          </div>
        </article>
      </div>

      <!-- 6 节点前提关系拓扑图 + 50% 临界标尺 -->
      <svg class="pop-lab-svg" data-testid="cf-premise-map" viewBox="0 0 680 218" role="img" aria-label="6 节点前提关系拓扑图与 50% 临界反转标尺">
        <defs>${renderSwissGridDefs(pal, 'cf')}</defs>

        <rect x="2" y="2" width="676" height="214" fill="url(#cf-grid)" stroke="${pal.monument}" stroke-width="1.5"/>
        <rect x="2" y="2" width="676" height="22" fill="${pal.bandBg}" stroke="${pal.monument}" stroke-width="1"/>
        <text x="14" y="17" fill="${pal.ink}" font-size="10.4" font-weight="800">FIG. 5A · 前提关系拓扑图 (6 节点动态联动)</text>
        <text x="666" y="17" text-anchor="end" fill="${pal.sub}" font-size="9.6" font-weight="700">拖动下方三杆实时点亮主导通路</text>

        <!-- Tier 1 -> Tier 2 正交瑞士总线 -->
        <line x1="340" y1="56" x2="340" y2="63" stroke="${pal.ink}" stroke-width="1.6"/>
        <line x1="118" y1="63" x2="562" y2="63" stroke="${pal.ink}" stroke-width="1.6"/>
        <line x1="118" y1="63" x2="118" y2="70" stroke="${pal.ink}" stroke-width="1.6"/>
        <line x1="340" y1="63" x2="340" y2="70" stroke="${pal.ink}" stroke-width="1.6"/>
        <line x1="562" y1="63" x2="562" y2="70" stroke="${pal.ink}" stroke-width="1.6"/>

        <!-- Tier 2 -> Tier 3 动态权重连线 -->
        ${pathwaysSvg}

        <!-- NODE 1: 核心知乎议题锚点 -->
        <g data-testid="cf-map-node-1" data-node-role="question">
          <rect x="166" y="28" width="348" height="28" fill="${pal.panelBg}" stroke="${pal.ink}" stroke-width="1.5"/>
          <rect x="166" y="28" width="62" height="28" fill="${pal.ink}"/>
          <text x="197" y="46" text-anchor="middle" fill="${pal.panelBg}" font-size="9.8" font-weight="800">议题 N1</text>
          <text x="238" y="46" fill="${pal.ink}" font-size="10.5" font-weight="800">${esc(truncChars(topic.shortTitle || topic.questionTitle, 20))}</text>
        </g>

        <!-- NODES 2, 3, 4: 实时三杆前提节点 -->
        ${midNodesSvg}

        <!-- NODE 5: 正方立场结论 -->
        <g data-testid="cf-map-node-5" data-node-role="pro-conclusion">
          <rect x="20" y="134" width="284" height="42" fill="${showTruth && rightWins ? pal.pineSoft : pal.panelBg}" stroke="${
            showTruth && rightWins ? pal.pine : pal.monument
          }" stroke-width="${showTruth && rightWins ? '2.2' : '1.2'}"/>
          <text x="30" y="151" fill="${pal.ink}" font-size="10.4" font-weight="800">N5 正方 · ${
            proProv.isLive ? `出处 @${esc(truncChars(rightCamp.authorName, 7))}` : '演示样本'
          }</text>
          <text x="294" y="151" text-anchor="end" fill="${pal.pine}" font-size="10.8" font-weight="800">${showTruth ? `${ex.score}%` : '??%'}</text>
          <text x="30" y="169" fill="${pal.sub}" font-size="9.5" font-weight="700">${esc(truncChars(rightCamp.campTag, 14))}${
            showTruth && rightWins ? ' · 主导成立 ✓' : ''
          }</text>
        </g>

        <!-- NODE 6: 反方立场结论 -->
        <g data-testid="cf-map-node-6" data-node-role="con-conclusion">
          <rect x="376" y="134" width="284" height="42" fill="${showTruth && !rightWins ? pal.cinnabarSoft : pal.panelBg}" stroke="${
            showTruth && !rightWins ? pal.cinnabar : pal.monument
          }" stroke-width="${showTruth && !rightWins ? '2.2' : '1.2'}"/>
          <text x="386" y="151" fill="${pal.ink}" font-size="10.4" font-weight="800">N6 反方 · ${
            conProv.isLive ? `出处 @${esc(truncChars(leftCamp.authorName, 7))}` : '演示样本'
          }</text>
          <text x="650" y="151" text-anchor="end" fill="${pal.cinnabar}" font-size="10.8" font-weight="800">${showTruth ? `${ex.oppScore}%` : '??%'}</text>
          <text x="386" y="169" fill="${pal.sub}" font-size="9.5" font-weight="700">${esc(truncChars(leftCamp.campTag, 14))}${
            showTruth && !rightWins ? ' · 主导成立 ✓' : ''
          }</text>
        </g>

        <!-- 底部 50% 临界反转标尺 -->
        <rect x="${SX0}" y="186" width="${SXW}" height="10" fill="${pal.cinnabarSoft}" stroke="${pal.cinnabar}" stroke-width="1"/>
        <rect x="${SX0}" y="186" width="${((barScore / 100) * SXW).toFixed(1)}" height="10" fill="${pal.pine}"/>
        <line x1="${xPos(50).toFixed(1)}" y1="182" x2="${xPos(50).toFixed(1)}" y2="200" stroke="${pal.ink}" stroke-width="2"/>
        ${betFlagSvg}
        <text x="${SX0}" y="211" fill="${pal.sub}" font-size="9.5" font-weight="700">0% ${esc(truncChars(leftCamp.campTag, 9))}</text>
        <text x="${xPos(50).toFixed(1)}" y="211" text-anchor="middle" fill="${pal.ink}" font-size="9.5" font-weight="800">50% 临界反转线${
          betVal !== null ? ` · 押 ${Math.round(betVal)}%` : ''
        }</text>
        <text x="${SX0 + SXW}" y="211" text-anchor="end" fill="${pal.sub}" font-size="9.5" font-weight="700">100% ${esc(truncChars(rightCamp.campTag, 9))}</text>
      </svg>
    </div>
  `;
}
