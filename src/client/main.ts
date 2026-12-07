import type {
  AdapterEnvelope,
  AuthStatusResponse,
  RecallEvalRequest,
  RecallEvalResponse,
  RecallGrade,
  ZhiLabTopic,
  ZhihuCollectionItem,
  ZhihuHotItem
} from '../shared/contracts.js';
import { buildRubricForTopic, evaluateRecallByRules } from '../shared/recall-engine.js';
import { renderPopPosterCanvas } from './components/pop-poster-canvas.js';
import {
  buildCartridgeSpec,
  renderPopChamber,
  type CartridgeRuntimeSpec,
  type PopCalcResult
} from './labs/pop-chambers.js';
import { clamp, esc } from './labs/svg-primitives.js';
import {
  clearVerificationRecords,
  decodeShareHash,
  encodeShareHash,
  loadVerificationRecords,
  normalizeSwissTheme,
  persistTheme,
  resolveInitialTheme,
  saveRecallToVerificationRecord,
  saveVerificationRecord,
  type SwissTheme
} from './lib/share-hash.js';

interface KanshanMoodItem {
  label: string;
  file: string;
  line: string;
}

interface KanshanManifest {
  enabled: boolean;
  defaultMood: string;
  moods: Record<string, KanshanMoodItem>;
}

interface PerTopicPlayState {
  bet: number | null;
  confidence: 'high' | 'guess';
  unlocked: boolean;
  revealed: boolean;
  stancesExpanded: boolean;
  stage1Expanded: boolean;
  stage2Expanded: boolean;
  stage3Expanded: boolean;
  quoteExpanded: boolean;
  activePreset: string;
  useSisterDuration: boolean;
  params: Record<string, number>;
  sisterParams: Record<string, number>;
  recallText: string;
  recallResult: RecallEvalResponse | null;
  sisterRecallText: string;
  sisterRecallResult: RecallEvalResponse | null;
}

interface CartridgeSlot {
  slotNo: string;
  shortLabel: string;
  badgeText: string;
  accent: string;
  topic: ZhiLabTopic;
}

declare global {
  interface Window {
    __zhilab?: {
      getTheme: () => SwissTheme;
      getActiveTopic: () => ZhiLabTopic | null;
      getLastPngDataUrl: () => string;
      getCurrentCalc: () => PopCalcResult | null;
      getLastRecallResult: () => RecallEvalResponse | null;
    };
  }
}

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T =>
  root.querySelector(sel) as T;

let currentTheme: SwissTheme = resolveInitialTheme();
let evergreenTopics: ZhiLabTopic[] = [];
let extraTopics: ZhiLabTopic[] = [];
let customCounterfactualTopic: ZhiLabTopic | null = null;
let hotItems: ZhihuHotItem[] = [];
let favItems: ZhihuCollectionItem[] = [];
let authStatus: AuthStatusResponse = {
  mode: 'offline',
  configured: false,
  appIdConfigured: false,
  loggedIn: false,
  demoCollectionAvailable: true,
  user: null
};

let kanshanManifest: KanshanManifest = {
  enabled: true,
  defaultMood: 'greeting',
  moods: {
    greeting: { label: '打招呼', file: '/assets/kanshan/wave.gif', line: '先选一枚刻度档位锁定直觉，再点揭晓在本页展开验真。' },
    idle: { label: '待机观察', file: '/assets/kanshan/idle.gif', line: '赞同与收藏只是起点，边界条件一拖便知。' },
    falsified: { label: '直觉勘误', file: '/assets/kanshan/sway.gif', line: '很有把握地押偏啦！拨动左侧参数杆观察结论何时反转。' },
    exploring: { label: '算账核验', file: '/assets/kanshan/laptop.gif', line: '正在实时重算边界参数与直觉偏差 Δ…' },
    collection: { label: '清灰体检', file: '/assets/kanshan/doze.gif', line: '唤醒吃灰收藏夹：检验哪篇收藏问答只是“以为懂了”。' },
    verified: { label: '校准达成', file: '/assets/kanshan/dribble.gif', line: '亲手证伪达成！可导出 3:4 认知战报回流社区。' }
  }
};

let kanshanCollapsed = false;
let kanshanMoodsExpanded = false;
let activeTopicId = 'prob-bayes';
const playStates = new Map<string, PerTopicPlayState>();
const topicSources = new Map<string, AdapterEnvelope<unknown>['source']>();
let defaultDataSource: AdapterEnvelope<unknown>['source'] = 'offline_curated';
let latestCalc: PopCalcResult | null = null;
let latestSpec: CartridgeRuntimeSpec | null = null;
let lastExportedPngDataUrl = '';
let lastRecallResult: RecallEvalResponse | null = null;
let globalDegradedEnv: AdapterEnvelope<unknown> | null = null;

function appendMockParam(url: string): string {
  const m = new URLSearchParams(window.location.search).get('mock_state');
  if (!m) return url;
  return url + (url.includes('?') ? '&' : '?') + `mock_state=${encodeURIComponent(m)}`;
}

function showToast(msg: string): void {
  const region = $('#toast-region');
  region.innerHTML = '';
  const node = document.createElement('div');
  node.className = 'zl-toast';
  node.textContent = msg;
  region.appendChild(node);
  window.setTimeout(() => {
    node.remove();
  }, 2600);
}

async function copyText(txt: string, okMsg: string): Promise<void> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(txt);
      showToast(okMsg);
      return;
    }
  } catch {
    // Fallback below
  }
  const ta = document.createElement('textarea');
  ta.value = txt;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast(okMsg);
  } catch {
    showToast('请手动选择文本复制');
  }
  ta.remove();
}

function buildFiveSlots(): CartridgeSlot[] {
  const t1 = evergreenTopics.find((t) => t.id === 'prob-bayes') ?? evergreenTopics[0];
  const t2 = evergreenTopics.find((t) => t.id === 'finance-rrr') ?? evergreenTopics[1];
  const t3 = evergreenTopics.find((t) => t.id === 'cs-dijkstra') ?? evergreenTopics[2];
  const t4 = evergreenTopics.find((t) => t.id === 'math-eigen') ?? evergreenTopics[3];
  const t5 = customCounterfactualTopic ?? extraTopics[0];

  const slots: CartridgeSlot[] = [];
  if (t1) slots.push({ slotNo: 'CART 01 · 概率盲盒', shortLabel: '99% 准体检阳性陷阱', badgeText: '基率谬误', accent: 'cinnabar', topic: t1 });
  if (t2) slots.push({ slotNo: 'CART 02 · 印钞阀门', shortLabel: '央行降准 10倍印钞幻觉', badgeText: '含久期图版', accent: 'pine', topic: t2 });
  if (t3) slots.push({ slotNo: 'CART 03 · 负权击穿', shortLabel: '零负环单负边击穿贪心', badgeText: '算法反例', accent: 'cinnabar', topic: t3 });
  if (t4) slots.push({ slotNo: 'CART 04 · 矩阵主轴', shortLabel: '特征向量空间共线锁定', badgeText: '直拖向量', accent: 'slate', topic: t4 });
  if (t5) {
    slots.push({
      slotNo: 'CART 05 · 热榜推演',
      shortLabel: t5.shortTitle || '知乎热榜反事实推演',
      badgeText: '前提拨杆',
      accent: 'ochre',
      topic: t5
    });
  }
  return slots;
}

function getAllKnownTopics(): ZhiLabTopic[] {
  const list = [...evergreenTopics, ...extraTopics];
  if (customCounterfactualTopic && !list.some((t) => t.id === customCounterfactualTopic!.id)) {
    list.push(customCounterfactualTopic);
  }
  return list;
}

function getActiveTopic(): ZhiLabTopic | null {
  return getAllKnownTopics().find((t) => t.id === activeTopicId) ?? evergreenTopics[0] ?? null;
}

function ensurePlayState(topic: ZhiLabTopic): PerTopicPlayState {
  let st = playStates.get(topic.id);
  if (!st) {
    const primarySpec = buildCartridgeSpec(topic, false);
    const sisterSpec = topic.sisterLab ? buildCartridgeSpec(topic, true) : primarySpec;
    st = {
      bet: null,
      confidence: 'high',
      unlocked: false,
      revealed: false,
      stancesExpanded: false,
      stage1Expanded: true,
      stage2Expanded: false,
      stage3Expanded: false,
      quoteExpanded: false,
      activePreset: 'default',
      useSisterDuration: false,
      params: { ...primarySpec.defaults },
      sisterParams: { ...sisterSpec.defaults },
      recallText: '',
      recallResult: null,
      sisterRecallText: '',
      sisterRecallResult: null
    };
    playStates.set(topic.id, st);
  }
  return st;
}

function getActiveParams(st: PerTopicPlayState): Record<string, number> {
  return st.useSisterDuration ? st.sisterParams : st.params;
}

function getActiveRecallState(st: PerTopicPlayState): { text: string; result: RecallEvalResponse | null } {
  return st.useSisterDuration
    ? { text: st.sisterRecallText, result: st.sisterRecallResult }
    : { text: st.recallText, result: st.recallResult };
}

function setActiveRecallState(st: PerTopicPlayState, text: string, result: RecallEvalResponse | null): void {
  if (st.useSisterDuration) {
    st.sisterRecallText = text;
    st.sisterRecallResult = result;
  } else {
    st.recallText = text;
    st.recallResult = result;
  }
  lastRecallResult = result;
}

function formatBetValue(spec: CartridgeRuntimeSpec, val: number): string {
  const matched = spec.chips.find((c) => Math.abs(c.value - val) < 1e-4);
  if (matched) return matched.label;
  if (spec.unit === '×') return `${val.toFixed(1)}×`;
  if (spec.unit === '元') return `+${Math.round(val)}元`;
  if (spec.unit === '°') return `${Math.round(val)}°`;
  if (spec.unit === '%') return `${Math.round(val)}%`;
  return val.toFixed(1);
}

function formatDeltaValue(spec: CartridgeRuntimeSpec, rawDelta: number): string {
  const sign = rawDelta > 0 ? '+' : '';
  if (spec.unit === '×') return `${sign}${rawDelta.toFixed(2)}×`;
  if (spec.unit === '元') return `${sign}${rawDelta.toFixed(1)}元`;
  if (spec.unit === '°') return `${sign}${Math.round(rawDelta)}°`;
  if (spec.unit === '%') return `${sign}${rawDelta.toFixed(1)}%`;
  return `${sign}${rawDelta.toFixed(1)}`;
}

function calcNeedleAngle(spec: CartridgeRuntimeSpec, betVal: number | null): number {
  if (betVal === null) return 0;
  if (spec.labKind === 'multiplier') {
    return -68 + ((clamp(betVal, 1, 10) - 1) / 9) * 136;
  }
  if (spec.labKind === 'duration') {
    return -68 + (clamp(betVal, 0, 130) / 130) * 136;
  }
  if (spec.labKind === 'dijkstra') {
    return -68 + (clamp(betVal, 0, 5) / 5) * 136;
  }
  if (spec.labKind === 'eigen') {
    return -68 + (clamp(betVal, 0, 135) / 135) * 136;
  }
  return -68 + (clamp(betVal, 0, 100) / 100) * 136;
}

/* ==========================================================================
   Warm Swiss Theme Engine (0ms Instant Switch + Persistence + Sync)
   ========================================================================== */
function applyTheme(theme: SwissTheme, persist = true): void {
  currentTheme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  const toggleBtn = $('#btn-theme-toggle');
  toggleBtn.setAttribute('aria-checked', String(theme === 'swiss-ink'));
  $('#export-btn-label').textContent = '导出 3:4 战报签';
  $('#poster-theme-chip').textContent =
    theme === 'swiss-ink' ? '3:4 认知验真战报 · 深墨版' : '3:4 认知验真战报 · 暖纸版';

  if (persist) {
    persistTheme(theme);
  }
  renderLiveStage();
  if (($('#poster-dialog') as HTMLDialogElement).open) {
    refreshPosterCanvas();
  }
}

/* ==========================================================================
   Liu Kanshan Specimen Window Controller (Manifest-Driven + Slim Drawer)
   ========================================================================== */
function syncKanshanVisibility(): void {
  const enabled = Boolean(kanshanManifest.enabled);
  $('#referee-bay').hidden = !enabled;
  $('#dust-mascot-mini').hidden = !enabled;
}

function syncKanshanMoodDrawer(): void {
  const row = $('#mood-keys-row');
  const btn = $('#btn-toggle-moods');
  row.hidden = !kanshanMoodsExpanded;
  btn.setAttribute('aria-expanded', String(kanshanMoodsExpanded));
  btn.textContent = kanshanMoodsExpanded ? '互动动作 ▴' : '互动动作 ▾';
}

function setKanshanMood(moodKey: string, customSpeech?: string): void {
  if (!kanshanManifest.enabled) return;
  const item = kanshanManifest.moods[moodKey] ?? kanshanManifest.moods.greeting;
  if (!item) return;
  const img = $('#kanshan-img') as HTMLImageElement;
  img.src = item.file;
  $('#kanshan-mood-pill').textContent = `● ${item.label}`;
  $('#kanshan-speech-text').textContent = customSpeech || item.line;
  document.querySelectorAll<HTMLElement>('.mood-key').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.mood === moodKey || item.file.endsWith(btn.dataset.gif || '___'));
  });
}

/* ==========================================================================
   Mode & Resilience Banner
   ========================================================================== */
function updateModeStatus(
  env: AdapterEnvelope<unknown>,
  opts: { isCustomOfflineAnalyze?: boolean } = {}
): void {
  const badge = $('#mode-badge');
  const banner = $('#resilience-banner');

  if (env.requiresLiveKey) {
    badge.dataset.state = 'degraded';
    badge.textContent = '离线体验 · 暂未联网';
    banner.hidden = false;
    const safeLink =
      env.sourceUrl && /^https?:\/\//i.test(env.sourceUrl)
        ? `<a class="resilience-origin-link" data-testid="resilience-origin-link" href="${esc(env.sourceUrl)}" target="_blank" rel="noopener noreferrer">打开原帖 ↗</a>`
        : '';
    banner.innerHTML =
      `<span>${esc(env.banner)}</span>` +
      `<span class="resilience-actions">${safeLink}<span class="resilience-meta">离线保护 · 已保留当前实验台</span></span>`;
  } else if (env.state === 'rate_limited_429' || env.state === 'timeout' || env.state === 'empty' || env.degraded) {
    badge.dataset.state = 'degraded';
    const labelMap: Record<string, string> = {
      rate_limited_429: '离线快照 · 限流保护',
      timeout: '离线快照 · 超时保护',
      empty: '离线体验 · 暂无匹配'
    };
    const stateHintMap: Record<string, string> = {
      rate_limited_429: '触发限流保护 · 已切换本地快照',
      timeout: '上游响应超时 · 已切换本地快照',
      empty: '未命中匹配问答 · 已保留精选实验台'
    };
    badge.textContent = labelMap[env.state] || '离线快照保护';
    banner.hidden = false;
    banner.innerHTML =
      `<span>${esc(env.banner)}</span>` +
      `<span class="resilience-meta">${esc(stateHintMap[env.state] || '离线快照保障中')}</span>`;
  } else if (env.mode === 'live') {
    badge.dataset.state = 'live';
    badge.textContent = 'Live · 知乎实时直连';
    banner.hidden = true;
  } else if (opts.isCustomOfflineAnalyze) {
    badge.dataset.state = 'offline';
    badge.textContent = '离线体验 · 前提演练';
    banner.hidden = false;
    banner.innerHTML =
      `<span>${esc(env.banner)}</span>` +
      `<span class="resilience-meta">离线模式 · 前提要点拆解</span>`;
  } else {
    badge.dataset.state = 'offline';
    badge.textContent = '离线体验 · 免登录直玩';
    banner.hidden = true;
  }
}

/* ==========================================================================
   Render Shell & Progressive Disclosure Stage
   ========================================================================== */
function syncSliderProgress(input: HTMLInputElement, unit: string): void {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const val = Number(input.value || 0);
  const pctNum = max > min ? ((val - min) / (max - min)) * 100 : 50;
  input.style.setProperty('--progress', `${clamp(pctNum, 0, 100).toFixed(1)}%`);
  const formatted = unit === 'bp' && val > 0 ? `+${val}${unit}` : `${val}${unit}`;
  input.setAttribute('aria-valuetext', formatted);
  const chip = input.closest('.fader-box')?.querySelector('.fader-val-chip');
  if (chip) chip.textContent = formatted;
}

interface DisplayCampCard {
  headerTitle: string;
  shortPill: string;
  badgeLabel: string;
  badgeKind: 'demo' | 'zhida' | 'live' | 'fallacy';
  bodyText: string;
  provenancePrefix?: string;
  provenanceLinkLabel?: string;
  provenanceHref?: string;
  mappedBet: number;
}

function isLiveGroundedTopic(topic: ZhiLabTopic, dataSource: AdapterEnvelope<unknown>['source']): boolean {
  return dataSource === 'zhihu_live' && !topic.isDemoSample;
}

function buildThreeDisplayCamps(
  topic: ZhiLabTopic,
  spec: CartridgeRuntimeSpec,
  dataSource: AdapterEnvelope<unknown>['source']
): DisplayCampCard[] {
  const c0 = topic.camps[0];
  const c1 = topic.camps[1];
  const c2 = topic.camps[2];
  const isLiveTopic = isLiveGroundedTopic(topic, dataSource);

  const chipVals = spec.chips.map((c) => c.value);
  let bet0 = chipVals[0];
  let bet1 = chipVals[2];
  let bet2 = chipVals[3];

  if (spec.labKind === 'dijkstra') {
    bet0 = 2.0;
    bet1 = 1.0;
    bet2 = 0.0;
  } else if (spec.labKind === 'eigen') {
    bet0 = 45;
    bet1 = 20;
    bet2 = 90;
  } else if (spec.labKind === 'counterfactual') {
    bet0 = 65;
    bet1 = 20;
    bet2 = 85;
  }

  const shortTagOf = (campTag: string) => {
    const parts = campTag.split('·');
    return (parts[parts.length - 1] || campTag).trim();
  };

  const toCampCard = (c: ZhiLabTopic['camps'][number], mappedBet: number): DisplayCampCard => {
    const isLiveCamp = isLiveTopic && c.claimSource !== 'demo_sample';
    if (!isLiveCamp) {
      const isIntuitionSample = c.authorName.includes('直觉');
      return {
        headerTitle: c.campTag,
        shortPill: isIntuitionSample ? '常见直觉' : shortTagOf(c.campTag),
        badgeLabel: isIntuitionSample ? '演示样本 · 常见直觉误区' : '演示样本 · 非知乎真实回答',
        badgeKind: 'demo',
        bodyText: c.coreClaim,
        mappedBet
      };
    }

    const rawUrl = (c.url || topic.questionUrl || '').trim();
    const linkLabel = /\/(answer|p)\//.test(rawUrl) ? '查看原答 ↗' : '查看原问 ↗';
    const votesNote = c.voteUpCount > 0 ? `▲ ${c.voteUpCount.toLocaleString()} 赞` : '回答摘要';

    if (c.claimSource === 'zhida_summary') {
      return {
        headerTitle: c.campTag,
        shortPill: shortTagOf(c.campTag),
        badgeLabel: '直答概括 · 非原文',
        badgeKind: 'zhida',
        bodyText: c.coreClaim.replace(/^[「“"]|[」”"]$/g, '').trim(),
        provenancePrefix: `出处参考：@${c.authorName} · ${votesNote}`,
        provenanceHref: rawUrl || undefined,
        provenanceLinkLabel: rawUrl ? linkLabel : undefined,
        mappedBet
      };
    }

    return {
      headerTitle: `${c.campTag} · @${c.authorName}`,
      shortPill: `@${c.authorName} · ${shortTagOf(c.campTag)}`,
      badgeLabel: votesNote,
      badgeKind: 'live',
      bodyText: c.coreClaim,
      provenancePrefix: '知乎回答摘要出处',
      provenanceHref: rawUrl || undefined,
      provenanceLinkLabel: rawUrl ? linkLabel : undefined,
      mappedBet
    };
  };

  const list: DisplayCampCard[] = [];
  if (c0) list.push(toCampCard(c0, bet0));
  if (c1) list.push(toCampCard(c1, bet1));
  if (c2) {
    list.push(toCampCard(c2, bet2));
  } else {
    const flawHead = topic.commentFallacy.flawTag.split('·')[0].trim();
    const cleanFallacy = topic.commentFallacy.quote
      .replace(/^热评[^：:]*[：:]\s*/u, '')
      .replace(/^[「“"]|[」”"]$/g, '')
      .trim();
    list.push({
      headerTitle: `常见直觉误区 · ${flawHead}`,
      shortPill: '常见直觉',
      badgeLabel: isLiveTopic
        ? topic.commentFallacy.source === 'comment_excerpt'
          ? '评论摘要'
          : 'AI 归纳的常见直觉'
        : '演示样本 · 常见直觉误区',
      badgeKind: isLiveTopic ? 'fallacy' : 'demo',
      bodyText: cleanFallacy,
      mappedBet: bet2
    });
  }
  return list.slice(0, 3);
}

function renderCartridgeTabs(): void {
  const slots = buildFiveSlots();
  const strip = $('#cartridge-strip');
  strip.innerHTML = slots
    .map((slot, idx) => {
      const selected = slot.topic.id === activeTopicId;
      return `
        <button
          type="button"
          role="tab"
          class="cartridge-tab"
          data-topic-id="${esc(slot.topic.id)}"
          data-accent="${slot.accent}"
          data-testid="cartridge-tab-${idx + 1}"
          aria-selected="${selected}"
        >
          <span class="cart-top-row">
            <span class="cart-id-wrap">
              <span class="cart-led" aria-hidden="true"></span>
              <span class="cart-id">${esc(slot.slotNo)}</span>
            </span>
            <span class="cart-badge">${esc(slot.badgeText)}</span>
          </span>
          <strong class="cart-name">${esc(slot.shortLabel)}</strong>
        </button>
      `;
    })
    .join('');

  const activeIdx = slots.findIndex((s) => s.topic.id === activeTopicId);
  const resolvedIdx = activeIdx >= 0 ? activeIdx : 0;
  const activeSlot = slots[resolvedIdx];
  if (activeSlot) {
    $('#board-frame').setAttribute('data-accent', activeSlot.accent);
    $('#hero-cart-pill').textContent = activeSlot.slotNo;
    const indexEl = document.getElementById('hero-index-num');
    if (indexEl) {
      indexEl.textContent = `0${resolvedIdx + 1} /`;
    }
  }
}

function syncProgressiveLayout(st: PerTopicPlayState, spec: CartridgeRuntimeSpec): void {
  const board = $('#board-frame');
  const stageMode: 'locked' | 'trial' | 'unboxed' = st.revealed
    ? 'unboxed'
    : st.stage2Expanded
      ? 'trial'
      : 'locked';
  board.setAttribute('data-stage-mode', stageMode);

  // 1. Camps summary bar & expanded cards
  const activeTopic = getActiveTopic();
  const activeSource = activeTopic ? topicSources.get(activeTopic.id) ?? defaultDataSource : defaultDataSource;
  const isLiveTopic = activeTopic ? isLiveGroundedTopic(activeTopic, activeSource) : false;

  const campsBtn = $('#btn-toggle-camps');
  const campsRow = $('#camps-row');
  campsRow.hidden = !st.stancesExpanded;
  campsBtn.setAttribute('aria-expanded', String(st.stancesExpanded));

  const campsTitleEl = document.getElementById('camps-summary-title');
  if (campsTitleEl) {
    campsTitleEl.textContent = isLiveTopic ? '知乎多派立场' : '三派核心立场';
  }
  const campsProvEl = document.getElementById('camps-provenance-pill');
  if (campsProvEl) {
    if (isLiveTopic && activeTopic) {
      const hasZhidaSummary = activeTopic.camps.some((c) => c.claimSource === 'zhida_summary');
      campsProvEl.textContent = hasZhidaSummary ? '直答概括 · 附回答出处' : '知乎回答摘要出处';
      campsProvEl.setAttribute('data-kind', 'live');
    } else {
      campsProvEl.textContent = '演示样本 · 非知乎真实回答';
      campsProvEl.setAttribute('data-kind', 'demo');
    }
  }
  $('#camps-summary-cue').textContent = isLiveTopic
    ? st.stancesExpanded
      ? '（点此收起观点与出处 ▴）'
      : '（点此展开观点与出处 ▾）'
    : st.stancesExpanded
      ? '（演示样本 · 点此收起立场对照 ▴）'
      : '（演示样本 · 点此展开立场对照 ▾）';

  // 2. STAGE 01: Full console vs single-line collapsed status bar after reveal
  const stage1CollapsedBar = $('#btn-expand-stage1');
  const stage1Body = $('#stage1-body');
  const collapseStage1Btn = $('#btn-collapse-stage1');

  if (st.revealed && !st.stage1Expanded) {
    stage1CollapsedBar.hidden = false;
    stage1CollapsedBar.setAttribute('aria-expanded', 'false');
    stage1Body.hidden = true;
    const betLabel = st.bet !== null ? formatBetValue(spec, st.bet) : formatBetValue(spec, spec.shortcutBet);
    $('#stage1-collapsed-summary').textContent = `已盲押 ${betLabel}`;
    $('#stage1-collapsed-conf').textContent = st.confidence === 'high' ? '很有把握' : '凭感觉猜';
  } else {
    stage1CollapsedBar.hidden = true;
    stage1CollapsedBar.setAttribute('aria-expanded', 'true');
    stage1Body.hidden = false;
    collapseStage1Btn.hidden = !st.revealed;
  }

  // 3. STAGE 02 + VERDICT: Collapsed preview bar vs C-position 62%/38% gallery stage
  const showStage2 = st.revealed || st.stage2Expanded;
  const stage2PreviewBar = $('#btn-expand-stage2');
  const stage2Body = $('#stage2-body');
  const verdictBay = $('#verdict-bay');
  const collapseStage2Btn = $('#btn-collapse-stage2');

  stage2PreviewBar.hidden = showStage2;
  stage2PreviewBar.setAttribute('aria-expanded', String(showStage2));
  stage2Body.hidden = !showStage2;
  verdictBay.hidden = !showStage2;
  collapseStage2Btn.hidden = !(st.stage2Expanded && !st.revealed);

  // 4. VERDICT Comment Draft Drawer ②
  const quoteBtn = $('#btn-toggle-quote');
  const quoteBody = $('#quote-drawer-body');
  quoteBody.hidden = !st.quoteExpanded;
  quoteBtn.setAttribute('aria-expanded', String(st.quoteExpanded));
  $('#quote-cue-text').textContent = st.quoteExpanded ? '点此收起草稿 ▴' : '点此展开预览与复制 ▾';

  // 5. STAGE 03 Closed-Book Recall Drawer ①
  const stage3Btn = $('#btn-toggle-stage3');
  const stage3Body = $('#recall-drawer-body');
  stage3Body.hidden = !st.stage3Expanded;
  stage3Btn.setAttribute('aria-expanded', String(st.stage3Expanded));
  $('#stage3-toggle-cue').textContent = st.stage3Expanded
    ? '（点此收起 15 秒自测 ▴）'
    : '（点此展开 15 秒自测 ▾）';

  // 6. Locked-only 3-column Swiss protocol strip (auto-hides once unboxed or trial-opened)
  const protocolStrip = document.getElementById('protocol-strip');
  if (protocolStrip) {
    const showProtocolStrip = stageMode === 'locked' && !st.unlocked;
    protocolStrip.hidden = !showProtocolStrip;
  }

  // 7. Kanshan mood drawer
  syncKanshanMoodDrawer();
}

function renderTopicShell(): void {
  const topic = getActiveTopic();
  if (!topic) return;
  const st = ensurePlayState(topic);
  const spec = buildCartridgeSpec(topic, st.useSisterDuration);
  latestSpec = spec;

  renderCartridgeTabs();

  const dataSource = topicSources.get(topic.id) ?? defaultDataSource;
  const isLiveTopic = isLiveGroundedTopic(topic, dataSource);
  const displayQuestionTitle =
    st.useSisterDuration && topic.sisterLab
      ? topic.sisterLab.questionSub.replace(/^延伸热议：/, '')
      : topic.questionTitle;
  $('#hero-question-title').textContent = displayQuestionTitle;

  const isRealLiveQuestionUrl =
    isLiveTopic &&
    !st.useSisterDuration &&
    /^https?:\/\/(?:www\.|zhuanlan\.)?zhihu\.com\/(question|p)\//i.test(topic.questionUrl || '');
  const originHref = isRealLiveQuestionUrl
    ? topic.questionUrl
    : `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(displayQuestionTitle)}`;
  const originLinkEl = $('#hero-origin-link');
  originLinkEl.setAttribute('href', originHref);
  originLinkEl.textContent = isRealLiveQuestionUrl ? '知乎原问 ↗' : '知乎搜索该议题 ↗';

  // Render 3 Concise Stance Pills + 3 Stance / Provenance Cards
  const displayCamps = buildThreeDisplayCamps(topic, spec, dataSource);
  $('#camps-summary-tags').innerHTML = displayCamps
    .map(
      (c, idx) =>
        `<span class="stance-mini-pill stance-mini-pill--${idx} ${
          st.bet !== null && Math.abs(st.bet - c.mappedBet) < 1e-4 ? 'is-picked' : ''
        }" data-camp-pill-bet="${c.mappedBet}">${esc(c.shortPill)}</span>`
    )
    .join('');

  $('#camps-row').innerHTML = displayCamps
    .map(
      (c, i) => `
      <div
        role="button"
        tabindex="0"
        class="camp-strip-btn ${st.bet !== null && Math.abs(st.bet - c.mappedBet) < 1e-4 ? 'is-picked' : ''}"
        data-camp-bet="${c.mappedBet}"
        data-testid="camp-card-${i}"
      >
        <div class="camp-strip-meta">
          <span class="camp-author">${esc(c.headerTitle)}</span>
          <span class="camp-upvotes camp-badge--${c.badgeKind}">${esc(c.badgeLabel)}</span>
        </div>
        <p class="camp-quote">${esc(c.bodyText)}</p>
        ${
          c.provenanceHref && c.provenanceLinkLabel
            ? `<div class="camp-provenance-row">
                <span class="camp-provenance-ref">${esc(c.provenancePrefix || '')}</span>
                <a class="camp-source-link" href="${esc(c.provenanceHref)}" target="_blank" rel="noopener noreferrer">${esc(c.provenanceLinkLabel)}</a>
              </div>`
            : ''
        }
      </div>
    `
    )
    .join('');

  // Render Confidence Capsule
  document.querySelectorAll<HTMLElement>('#conf-group .conf-pill').forEach((btn) => {
    const on = btn.dataset.conf === st.confidence;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-checked', String(on));
  });

  // Render STAGE 01 Chips
  $('#bet-prompt-text').textContent = spec.prompt;
  $('#bet-capsules').innerHTML = spec.chips
    .map(
      (chip, idx) => `
      <button
        type="button"
        role="radio"
        class="chip-key-btn ${st.bet !== null && Math.abs(st.bet - chip.value) < 1e-4 ? 'is-selected' : ''}"
        data-bet="${chip.value}"
        data-testid="bet-chip-${idx}"
        aria-checked="${st.bet !== null && Math.abs(st.bet - chip.value) < 1e-4}"
      >
        <span class="chip-val-num">${esc(chip.label)}</span>
        <span class="chip-val-sub">${esc(chip.sub)}</span>
      </button>
    `
    )
    .join('');

  // Sister Lab Switch Button (visible on CART 02 finance-rrr)
  const sisterBtn = $('#btn-sister-toggle');
  if (topic.sisterLab) {
    sisterBtn.hidden = false;
    sisterBtn.textContent = st.useSisterDuration
      ? '← 切回：银行 T 型账与货币乘数'
      : '切姊妹图版：债券久期凸性 →';
  } else {
    sisterBtn.hidden = true;
  }

  // STAGE 02 Heading + Presets (strictly spoiler-free)
  $('#stage2-heading').textContent = spec.stageHeading;
  $('#preset-pills').innerHTML = spec.presets
    .map(
      (p) => `
      <button type="button" class="preset-btn ${st.activePreset === p.id ? 'is-active' : ''}" data-preset-id="${esc(p.id)}">
        ${esc(p.label)}
      </button>
    `
    )
    .join('');

  // Render 3 Sliders
  const params = getActiveParams(st);
  $('#sliders-list').innerHTML = spec.sliders
    .map((sl) => {
      const val = params[sl.key] ?? 0;
      const inputId = `fader-${topic.id}-${spec.labKind}-${sl.key}`;
      const hintsHtml =
        sl.leftHint && sl.rightHint
          ? `<div class="fader-hints"><span>${esc(sl.leftHint)}</span><span>${esc(sl.rightHint)}</span></div>`
          : '';
      return `
        <div class="fader-box">
          <div class="fader-head">
            <label class="fader-label" for="${inputId}">${esc(sl.label)}</label>
            <span class="fader-val-chip">${val}${esc(sl.unit)}</span>
          </div>
          <input
            type="range"
            class="pop-fader"
            id="${inputId}"
            data-param-key="${esc(sl.key)}"
            data-unit="${esc(sl.unit)}"
            min="${sl.min}"
            max="${sl.max}"
            step="${sl.step}"
            value="${val}"
          >
          ${hintsHtml}
        </div>
      `;
    })
    .join('');

  document.querySelectorAll<HTMLInputElement>('#sliders-list input.pop-fader').forEach((inp) => {
    syncSliderProgress(inp, inp.dataset.unit || '');
  });

  // Update Vault Unit & Shortcut Button
  $('#vault-unit').textContent = spec.unit || 'Δ';
  const shortcutLabel = formatBetValue(spec, spec.shortcutBet);
  $('#btn-mystery-shortcut').textContent = `随手盲押 ${shortcutLabel} · 当场启封验算`;

  renderRecallStage(topic, st);
  renderLiveStage();
}

function formatRecallModeTag(res: RecallEvalResponse): string {
  if (res.modeState === 'rate_limited_429') return '限流保护 · 本地核验';
  if (res.modeState === 'timeout') return '超时保护 · 本地核验';
  if (res.modeState === 'empty') return '空白输入引导';
  if (res.evaluationSource === 'rules_plus_zhida') return '即时核验 + 直答追问';
  return '即时核验';
}

function renderRecallStage(topic: ZhiLabTopic, st: PerTopicPlayState): void {
  const rubric = buildRubricForTopic(topic, st.useSisterDuration);
  const { text, result } = getActiveRecallState(st);

  const inputEl = $('#recall-input') as HTMLInputElement;
  if (inputEl.value !== text) {
    inputEl.value = text;
  }
  const p1Short = rubric.points[0].label.replace(/^[^·]+·\s*/, '');
  const p2Short = rubric.points[1].label.replace(/^[^·]+·\s*/, '');
  const p3Short = rubric.points[2].label.replace(/^[^·]+·\s*/, '');
  inputEl.placeholder = `例：讲清「${p1Short}」与「${p3Short}」如何决定结论反转…`;

  const stage3PreviewEl = document.getElementById('stage3-points-preview');
  if (stage3PreviewEl) {
    stage3PreviewEl.textContent = `核验要点：① ${p1Short} · ② ${p2Short} · ③ ${p3Short}`;
  }

  $('#recall-idle-text').textContent =
    `核对锚点：① ${p1Short} · ② ${p2Short} · ③ ${p3Short}。可点左侧快捷样句即刻体验三色核验。`;

  // Sync 3 Quick Sample Chips for current card / dynamic CART 05
  for (const sample of rubric.samples) {
    const chipBtn = document.querySelector<HTMLButtonElement>(`#recall-sample-strip [data-recall-sample="${sample.kind}"]`);
    if (chipBtn) {
      chipBtn.textContent = sample.buttonLabel;
      chipBtn.dataset.sampleText = sample.sampleText;
      chipBtn.classList.toggle('is-active', Boolean(text && text === sample.sampleText));
    }
  }

  const box = $('#recall-result-box');
  const idleGuide = $('#recall-idle-guide');
  const statePill = $('#recall-state-pill');

  if (!result) {
    box.hidden = true;
    idleGuide.hidden = false;
    const urlMock = new URLSearchParams(window.location.search).get('mock_state');
    statePill.textContent = urlMock === '429' ? '限流保护 · 即时核验' : '即时核验';
    return;
  }

  idleGuide.hidden = true;
  box.hidden = false;
  const strip = $('#recall-verdict-strip');
  strip.dataset.grade = result.isEmptyInput ? 'yellow' : result.grade;

  const markMap: Record<RecallGrade, string> = {
    green: '✓',
    yellow: '△',
    red: '×'
  };
  $('#recall-verdict-mark').textContent = result.isEmptyInput ? '△' : markMap[result.grade];
  $('#recall-verdict-title').textContent = result.gradeLabel;

  const modeTagText = formatRecallModeTag(result);
  $('#recall-mode-tag').textContent = modeTagText;
  statePill.textContent = modeTagText;

  $('#recall-summary-line').textContent = result.summary;

  $('#recall-points-list').innerHTML = result.points
    .map((pt) => {
      const sym = pt.status === 'hit' ? '✓' : pt.status === 'partial' ? '△' : '×';
      return `
        <li class="recall-point-row is-${pt.status}" data-point-status="${pt.status}">
          <span class="recall-pt-mark" aria-hidden="true">${sym}</span>
          <div class="recall-pt-body">
            <strong class="recall-pt-label">${esc(pt.label)}</strong>
            <span class="recall-pt-hint">${esc(pt.hint)}</span>
          </div>
        </li>
      `;
    })
    .join('');

  const coachEl = $('#recall-coaching-bar');
  if (result.coachingNote) {
    coachEl.hidden = false;
    coachEl.textContent = `追问提醒：${result.coachingNote}`;
  } else {
    coachEl.hidden = true;
  }
}

async function submitRecallCheck(overrideText?: string): Promise<void> {
  const topic = getActiveTopic();
  if (!topic) return;
  const st = ensurePlayState(topic);
  st.stage3Expanded = true;
  const spec = latestSpec ?? buildCartridgeSpec(topic, st.useSisterDuration);
  const calc = latestCalc ?? spec.compute(getActiveParams(st), topic);
  const rubric = buildRubricForTopic(topic, st.useSisterDuration);

  const inputEl = $('#recall-input') as HTMLInputElement;
  const rawRecall = overrideText !== undefined ? overrideText : inputEl.value;
  inputEl.value = rawRecall;

  const isCustomCounterfactual =
    topic.labKind === 'counterfactual' &&
    topic.id !== 'hot-ai-junior' &&
    topic.id !== 'hot-ev-war' &&
    topic.id !== 'hot-rto';

  const reqPayload: RecallEvalRequest = {
    cardId: st.useSisterDuration ? 'finance-duration' : topic.id,
    questionTitle: rubric.questionTitle,
    requiredPoints:
      topic.recallPoints && topic.recallPoints.length === 3
        ? topic.recallPoints
        : isCustomCounterfactual
          ? topic.counterfactualSpec?.levers.map((lv) => lv.label) ?? rubric.points.map((p) => p.label)
          : undefined,
    levers: topic.counterfactualSpec?.levers.map((lv) => lv.label),
    sourceReference: `${topic.falsifyTarget.aphorism} ${topic.falsifyTarget.commentDraft}`,
    userRecall: rawRecall
  };

  const submitBtn = $('#btn-recall-submit') as HTMLButtonElement;
  submitBtn.disabled = true;
  submitBtn.textContent = '核验中…';

  let evalRes: RecallEvalResponse;
  try {
    const resp = await fetch(appendMockParam('/api/tutor/recall'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reqPayload)
    });
    if (resp.ok) {
      evalRes = (await resp.json()) as RecallEvalResponse;
    } else {
      evalRes = evaluateRecallByRules(reqPayload);
    }
  } catch {
    evalRes = evaluateRecallByRules(reqPayload);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = '核验复述';
  }

  setActiveRecallState(st, rawRecall, evalRes);
  syncProgressiveLayout(st, spec);
  renderRecallStage(topic, st);

  if (!evalRes.isEmptyInput) {
    const betVal = st.bet ?? spec.shortcutBet;
    const deltaStr = formatDeltaValue(spec, calc.truthNumeric - betVal);
    saveRecallToVerificationRecord({
      topicId: topic.id,
      questionTitle: topic.questionTitle,
      betLabel: st.bet !== null ? formatBetValue(spec, st.bet) : '未盲押',
      confidence: st.confidence,
      measuredText: calc.truthText,
      deltaText: st.bet !== null ? deltaStr : '—',
      recallText: rawRecall.trim(),
      recallGrade: evalRes.grade,
      recallSummary: evalRes.gradeLabel
    });
    $('#dossier-count').textContent = String(loadVerificationRecords().length);

    if (evalRes.grade === 'green') {
      setKanshanMood('verified', '闭卷复述绿灯过关！三个关键前提全部用自己的话串通，真正内化达成。');
    } else if (evalRes.grade === 'yellow') {
      setKanshanMood('exploring', '闭卷复述黄灯：大方向对了，对照下方 △/× 提示补齐最后一条反转前提即可过关。');
    } else {
      setKanshanMood('falsified', '闭卷复述触发红灯预警：先别顺着第一直觉下结论，对照下方 3 条要点看清前提边界。');
    }
  }
}

function renderLiveStage(): void {
  const topic = getActiveTopic();
  if (!topic) return;
  const st = ensurePlayState(topic);
  const spec = latestSpec ?? buildCartridgeSpec(topic, st.useSisterDuration);
  const params = getActiveParams(st);
  const calc = spec.compute(params, topic);
  latestCalc = calc;

  syncProgressiveLayout(st, spec);

  // 1. Gauge Needle & Readout
  const angle = calcNeedleAngle(spec, st.bet);
  $('#dial-needle-group').setAttribute('transform', `rotate(${angle.toFixed(1)}, 82, 84)`);
  if (st.bet !== null) {
    $('#dial-readout').textContent = `已押 ${formatBetValue(spec, st.bet)}`;
    $('#step1-status-tag').textContent = st.revealed ? '已启封验真' : '直觉已锁定 · 待揭晓';
  } else {
    $('#dial-readout').textContent = '未押注 ?';
    $('#step1-status-tag').textContent = '先选档位锁定第一直觉';
  }

  // Highlight selected chip & camp
  document.querySelectorAll<HTMLElement>('#bet-capsules .chip-key-btn').forEach((btn) => {
    const active = st.bet !== null && Math.abs(Number(btn.dataset.bet) - st.bet) < 1e-4;
    btn.classList.toggle('is-selected', active);
    btn.setAttribute('aria-checked', String(active));
  });
  document.querySelectorAll<HTMLElement>('#camps-row .camp-strip-btn').forEach((btn) => {
    const active = st.bet !== null && Math.abs(Number(btn.dataset.campBet) - st.bet) < 1e-4;
    btn.classList.toggle('is-picked', active);
  });
  document.querySelectorAll<HTMLElement>('#camps-summary-tags .stance-mini-pill').forEach((pill) => {
    const active = st.bet !== null && Math.abs(Number(pill.dataset.campPillBet) - st.bet) < 1e-4;
    pill.classList.toggle('is-picked', active);
  });

  // 2. Spoiler Lock Banner & Faders
  const showTruth = st.unlocked || st.revealed;
  $('#sliders-lock-banner').hidden = showTruth;
  $('#sliders-list').classList.toggle('is-locked', !showTruth);

  // 3. Render Interactive Swiss Monograph Chamber
  renderPopChamber($('#toy-canvas-stage'), spec, calc, {
    theme: currentTheme,
    showTruth,
    betVal: st.bet,
    topic,
    dataSource: topicSources.get(topic.id) ?? defaultDataSource,
    onParamDrag(key, val) {
      st.unlocked = true;
      st.stage2Expanded = true;
      st.activePreset = '';
      params[key] = val;
      const inp = document.querySelector<HTMLInputElement>(`#sliders-list input[data-param-key="${key}"]`);
      if (inp) {
        inp.value = String(val);
        syncSliderProgress(inp, inp.dataset.unit || '');
      }
      document.querySelectorAll<HTMLElement>('#preset-pills .preset-btn').forEach((b) => b.classList.remove('is-active'));
      renderLiveStage();
    }
  });

  // 4. Render Right VERDICT Cognitive Audit Report
  const verdictBay = $('#verdict-bay');
  if (st.revealed && st.bet !== null) {
    $('#mystery-pack').hidden = true;
    $('#battle-report').hidden = false;
    verdictBay.classList.add('is-revealed');
    $('#step3-badge').textContent = '已核验';

    const rawDelta = calc.truthNumeric - st.bet;
    const deltaStr = formatDeltaValue(spec, rawDelta);
    const isFalsified = calc.isFalsifiedForBet(st.bet);
    const isGenius = !isFalsified;

    $('#jackpot-score-box').classList.toggle('is-genius', isGenius);
    $('#verdict-rank-sticker').textContent = isGenius ? '直觉校准命中 · 避开高频误区' : '直觉偏差显著 · 亲手证伪误区';
    $('#verdict-conf-sub').textContent =
      st.confidence === 'high'
        ? isGenius
          ? 'HIGH CONFIDENCE · 校准命中'
          : 'INTUITION DELTA · 高把握偏差'
        : 'INTUITION DELTA · 直觉实测对照';

    $('#report-delta-big').textContent = deltaStr;
    $('#report-bet-val').textContent = formatBetValue(spec, st.bet);
    $('#report-truth-val').textContent = calc.truthText;
    $('#report-delta-val').textContent = deltaStr;
    $('#report-punchline').textContent = calc.punchline;

    const oneLinerBar = document.getElementById('report-zhida-oneliner');
    const oneLinerSrc = document.getElementById('report-zhida-source');
    const oneLinerTxt = document.getElementById('report-zhida-text');
    if (oneLinerBar && oneLinerSrc && oneLinerTxt) {
      if (topic.zhidaOneLiner) {
        const srcKind = topicSources.get(topic.id) ?? defaultDataSource;
        const isLiveZhida = topic.zhidaOneLinerSource === 'zhida_live' && srcKind === 'zhihu_live';
        oneLinerBar.hidden = false;
        oneLinerSrc.textContent = isLiveZhida ? '直答实时补评' : '前提要点拆解';
        oneLinerSrc.setAttribute('data-source', isLiveZhida ? 'zhida_live' : 'offline_rules');
        oneLinerTxt.textContent = topic.zhidaOneLiner;
      } else {
        oneLinerBar.hidden = true;
      }
    }

    const verifiedCamp = topic.camps[calc.verifiedCampIndex] ?? topic.camps[0];
    const verifiedSource = topicSources.get(topic.id) ?? defaultDataSource;
    const isVerifiedLive = isLiveGroundedTopic(topic, verifiedSource) && verifiedCamp.claimSource !== 'demo_sample';
    $('#falsify-attribution').innerHTML =
      `<div>✦ <b>证伪常见误区：</b>${esc(topic.commentFallacy.flawTag)}</div>` +
      `<div>✓ <b>印证隐含前提：</b>「${esc(verifiedCamp.campTag)}」${
        isVerifiedLive ? `（出处参考：@${esc(verifiedCamp.authorName)}）` : '（演示样本）'
      } — ${esc(verifiedCamp.hiddenPremise)}</div>`;

    $('#report-comment-draft').textContent = calc.commentDraft;
    const draftLen = Array.from(calc.commentDraft).length;
    $('#draft-len-badge').textContent = `${draftLen}/120 字`;
  } else {
    $('#mystery-pack').hidden = false;
    $('#battle-report').hidden = true;
    verdictBay.classList.remove('is-revealed');
    $('#step3-badge').textContent = '待启封';
  }

  $('#dossier-count').textContent = String(loadVerificationRecords().length);
}

function refreshPosterCanvas(): string {
  const topic = getActiveTopic();
  if (!topic) return '';
  const st = ensurePlayState(topic);
  const spec = latestSpec ?? buildCartridgeSpec(topic, st.useSisterDuration);
  const calc = latestCalc ?? spec.compute(getActiveParams(st), topic);
  const betVal = st.bet ?? spec.shortcutBet;
  const rawDelta = calc.truthNumeric - betVal;
  const deltaStr = formatDeltaValue(spec, rawDelta);
  const isGenius = !calc.isFalsifiedForBet(betVal);
  const verifiedCamp = topic.camps[calc.verifiedCampIndex] ?? topic.camps[0];
  const verifiedSource = topicSources.get(topic.id) ?? defaultDataSource;
  const isVerifiedLive = isLiveGroundedTopic(topic, verifiedSource) && verifiedCamp.claimSource !== 'demo_sample';
  const activeSlot = buildFiveSlots().find((s) => s.topic.id === topic.id);

  const canvas = $('#poster-canvas') as HTMLCanvasElement;
  const img = $('#kanshan-img') as HTMLImageElement;
  const dataUrl = renderPopPosterCanvas(canvas, {
    theme: currentTheme,
    cartPill: activeSlot?.slotNo || topic.plateNo,
    questionTitle: topic.questionTitle,
    rankText: isGenius ? '直觉校准命中 · 避开高频误区' : '直觉偏差显著 · 亲手证伪误区',
    betDisplay: formatBetValue(spec, betVal),
    truthDisplay: calc.truthText,
    deltaDisplay: deltaStr,
    isGenius,
    punchline: calc.punchline,
    attributionLine: isVerifiedLive
      ? `证伪误区：${topic.commentFallacy.flawTag} · 出处参考：@${verifiedCamp.authorName}`
      : `证伪误区：${topic.commentFallacy.flawTag} · 验证前提：${verifiedCamp.campTag}（演示样本）`,
    kanshanImg: img,
    kanshanEnabled: kanshanManifest.enabled
  });

  lastExportedPngDataUrl = dataUrl;
  const dl = $('#poster-download-link') as HTMLAnchorElement;
  dl.href = dataUrl;
  dl.download = `zhios-${currentTheme === 'swiss-ink' ? 'ink' : 'paper'}-${topic.id}.png`;
  return dataUrl;
}

/* ==========================================================================
   User Actions: Bet, Reveal, Progressive Toggles, Switch Topic, Modals
   ========================================================================== */
function pickBet(betVal: number): void {
  const topic = getActiveTopic();
  if (!topic) return;
  const st = ensurePlayState(topic);
  const spec = latestSpec ?? buildCartridgeSpec(topic, st.useSisterDuration);
  st.bet = betVal;
  renderLiveStage();
  setKanshanMood(
    'exploring',
    `已锁定你的盲押档位【${formatBetValue(spec, betVal)}】，点击「揭晓真值」即刻展开验算偏差 Δ。`
  );
}

function revealTruth(): void {
  const topic = getActiveTopic();
  if (!topic) return;
  const st = ensurePlayState(topic);
  const spec = latestSpec ?? buildCartridgeSpec(topic, st.useSisterDuration);
  if (st.bet === null) {
    st.bet = spec.shortcutBet;
  }
  st.unlocked = true;
  st.revealed = true;
  st.stage1Expanded = false;
  st.stage2Expanded = true;
  kanshanCollapsed = true;
  $('#referee-body').hidden = true;
  $('#btn-toggle-kanshan').setAttribute('aria-expanded', 'false');
  $('#btn-toggle-kanshan').textContent = '▸ 展开';
  renderLiveStage();

  const calc = latestCalc ?? spec.compute(getActiveParams(st), topic);
  const rawDelta = calc.truthNumeric - st.bet;
  const deltaStr = formatDeltaValue(spec, rawDelta);
  const falsified = calc.isFalsifiedForBet(st.bet);

  saveVerificationRecord({
    id: `${topic.id}-${Date.now()}`,
    topicId: topic.id,
    questionTitle: topic.questionTitle,
    betLabel: formatBetValue(spec, st.bet),
    confidence: st.confidence,
    measuredText: calc.truthText,
    deltaText: deltaStr,
    falsifiedAt: new Date().toISOString()
  });
  $('#dossier-count').textContent = String(loadVerificationRecords().length);

  if (falsified) {
    setKanshanMood('falsified', `实测真值为 ${calc.truthText}（偏差 ${deltaStr}）。拨动左侧三根参数杆，观察结论反转临界点。`);
  } else {
    setKanshanMood('verified', `校准命中！实测真值 ${calc.truthText}，你准确避开了评论区最高频的直觉陷阱。`);
  }
}

function switchTopicById(topicId: string, toastMsg?: string): void {
  const found = getAllKnownTopics().find((t) => t.id === topicId);
  if (!found) return;
  if (found.labKind === 'counterfactual') {
    customCounterfactualTopic = found;
  }
  activeTopicId = found.id;
  if (!globalDegradedEnv && !found.id.startsWith('dyn-')) {
    const banner = document.getElementById('resilience-banner');
    if (banner) banner.hidden = true;
  }
  const st = ensurePlayState(found);
  kanshanCollapsed = st.revealed;
  $('#referee-body').hidden = kanshanCollapsed;
  $('#btn-toggle-kanshan').setAttribute('aria-expanded', String(!kanshanCollapsed));
  $('#btn-toggle-kanshan').textContent = kanshanCollapsed ? '▸ 展开' : '▾ 收起';
  renderTopicShell();
  renderHeroHotChips();
  setKanshanMood('greeting', `已切换至「${found.shortTitle}」，先选定一枚直觉档位吧。`);
  if (toastMsg) showToast(toastMsg);
}

function shortHotChipText(it: ZhihuHotItem): string {
  if (it.topicId === 'hot-ai-junior') return 'AI 编程与初级岗';
  if (it.topicId === 'hot-ev-war') return '新能源价格战利好谁';
  if (it.topicId === 'hot-rto') return '大厂强制重返办公室';
  const matched = it.topicId ? getAllKnownTopics().find((t) => t.id === it.topicId) : undefined;
  const raw = (matched?.shortTitle || it.Title || '知乎热榜')
    .replace(/^(AI\s*编程工具大规模普及后，?|远程办公工具已经如此成熟，?)/i, '')
    .replace(/[？?！!。.\s]+$/g, '')
    .trim();
  const chars = Array.from(raw);
  return chars.length <= 12 ? raw : chars.slice(0, 11).join('') + '…';
}

function renderHeroHotChips(): void {
  const wrap = document.getElementById('hero-hot-chips');
  if (!wrap) return;
  const topHot = hotItems.slice(0, 3);
  if (!topHot.length) {
    wrap.innerHTML = '';
    return;
  }
  wrap.innerHTML =
    `<span class="live-hot-prefix">今日热榜</span>` +
    topHot
      .map((it, idx) => {
        const isActive = Boolean(
          (it.topicId && it.topicId === activeTopicId) ||
            (customCounterfactualTopic &&
              (customCounterfactualTopic.questionUrl === it.Url || customCounterfactualTopic.questionTitle === it.Title))
        );
        return `
          <button
            type="button"
            class="live-hot-chip ${isActive ? 'is-active' : ''}"
            data-hero-hot-idx="${idx}"
            data-testid="hero-hot-chip-${idx}"
            title="${esc(it.Title)}"
          >
            <span class="live-hot-rank">0${idx + 1}</span>
            <span>${esc(shortHotChipText(it))}</span>
          </button>
        `;
      })
      .join('');
}

function renderFavoritesDialog(): void {
  const eyebrow = $('#fav-drawer-eyebrow');
  const loginLink = $('#fav-login-link') as HTMLAnchorElement;

  if (authStatus.loggedIn && authStatus.user) {
    eyebrow.textContent = `已连接知乎账号 @${authStatus.user.fullname} (UID: ${authStatus.user.uid})`;
    loginLink.textContent = '退出知乎登录';
    loginLink.href = '/api/auth/logout';
  } else {
    eyebrow.textContent = '免登录吃灰收藏夹演练（4 篇高危「以为懂了」收藏问答，点选即刻验真）';
    loginLink.textContent = authStatus.configured ? '使用知乎 OAuth 读取真实收藏 →' : '知乎 OAuth 入口（当前免登录直玩）';
    loginLink.href = '/api/auth/login';
  }

  $('#dust-count-badge').textContent = String(favItems.length || 4);
  $('#fav-list-grid').innerHTML = favItems
    .map((it, idx) => {
      const folder = it.Favlists?.[0]?.Title || '默认收藏夹';
      return `
        <article class="dust-card" data-testid="fav-card-${idx}">
          <div class="dust-meta">
            <span>收藏夹 · ${esc(folder)}</span>
            <span class="dust-risk-pill">吃灰 ${it.daysDusty || 90} 天 · ${it.illusionRiskPct || 88}% 误判率</span>
          </div>
          <h3 class="dust-title">${esc(it.Title)}</h3>
          <p class="dust-roast">${esc(it.Summary)}</p>
          <button type="button" class="swiss-btn swiss-btn--cinnabar" data-fav-idx="${idx}" data-testid="btn-load-fav-${idx}">
            载入实验台盲押验真 →
          </button>
        </article>
      `;
    })
    .join('');
}

function renderExplorerDialog(): void {
  $('#hot-list-grid').innerHTML = hotItems
    .slice(0, 5)
    .map(
      (it, idx) => `
      <button type="button" class="hot-item-card" data-hot-idx="${idx}" data-testid="hot-item-${idx}">
        <span class="hot-item-meta">
          <span>TOP ${idx + 1} · ${esc(it.category || '知乎热榜')}</span>
          <span>${esc(it.heatText || '实时热议')}</span>
        </span>
        <span class="hot-item-title">${esc(it.Title)}</span>
      </button>
    `
    )
    .join('');

  const recs = loadVerificationRecords();
  const box = $('#dossier-list');
  if (!recs.length) {
    box.innerHTML = `<p class="dust-roast">本机暂无验真记录。在主舞台完成一次「盲押 + 揭晓真值」后自动记录。</p>`;
    return;
  }
  box.innerHTML = recs
    .slice(0, 6)
    .map((r) => {
      const recallBadge =
        r.recallGrade === 'green'
          ? ' · 闭卷 ✓绿灯'
          : r.recallGrade === 'yellow'
            ? ' · 闭卷 △黄灯'
            : r.recallGrade === 'red'
              ? ' · 闭卷 ×红灯'
              : '';
      return `
      <button type="button" class="dossier-item-card" data-dossier-topic="${esc(r.topicId)}">
        <span class="hot-item-meta">
          <span>盲押 ${esc(r.betLabel)} → 实测 ${esc(r.measuredText)}</span>
          <span>偏差 ${esc(r.deltaText)}${recallBadge}</span>
        </span>
        <span class="hot-item-title">${esc(r.questionTitle)}</span>
      </button>
    `;
    })
    .join('');
}

async function analyzeCustomQuery(
  raw: string,
  opts: { topicId?: string; fromHero?: boolean } = {}
): Promise<void> {
  const q = raw.trim();
  if (!q && !opts.topicId) {
    showToast('请输入知乎问题链接或议题关键词');
    if (opts.fromHero) {
      (document.getElementById('hero-live-input') as HTMLInputElement | null)?.focus();
    }
    return;
  }

  const dialogBtn = $('#btn-analyze-submit') as HTMLButtonElement;
  const heroBtn = document.getElementById('hero-live-submit') as HTMLButtonElement | null;
  const heroInput = document.getElementById('hero-live-input') as HTMLInputElement | null;
  if (heroInput && q && opts.fromHero) {
    heroInput.value = q;
  }

  dialogBtn.disabled = true;
  dialogBtn.textContent = '拆解中…';
  if (heroBtn) {
    heroBtn.disabled = true;
    heroBtn.textContent = '拆解中…';
  }

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 18000);
  try {
    const resp = await fetch(appendMockParam('/api/analyze'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topicId: opts.topicId, queryOrUrl: q }),
      signal: ctrl.signal
    });
    const env = (await resp.json()) as AdapterEnvelope<ZhiLabTopic | null>;
    if (env.requiresLiveKey || !env.data) {
      updateModeStatus(env);
      ($('#explorer-dialog') as HTMLDialogElement).close();
      setKanshanMood('idle', '当前为离线体验，暂无法联网抓取该知乎链接正文，可点右侧今日热榜或上方 5 组专题继续试玩！');
      showToast('离线模式暂不支持联网抓取外部链接，已保留当前实验台');
      return;
    }
    const isCustomOffline = !opts.topicId && env.source === 'offline_curated' && env.state === 'success' && !env.degraded;
    updateModeStatus(env, { isCustomOfflineAnalyze: isCustomOffline });
    const topic = env.data;
    topicSources.set(topic.id, env.source);
    if (topic.labKind === 'counterfactual') {
      customCounterfactualTopic = topic;
    }
    activeTopicId = topic.id;
    playStates.delete(topic.id);
    ($('#explorer-dialog') as HTMLDialogElement).close();
    const st = ensurePlayState(topic);
    kanshanCollapsed = st.revealed;
    $('#referee-body').hidden = kanshanCollapsed;
    $('#btn-toggle-kanshan').setAttribute('aria-expanded', String(!kanshanCollapsed));
    $('#btn-toggle-kanshan').textContent = kanshanCollapsed ? '▸ 展开' : '▾ 收起';
    renderTopicShell();
    renderHeroHotChips();
    setKanshanMood('exploring', `已拆解「${topic.shortTitle}」多派隐含前提，先选一枚直觉档位验真吧。`);
    showToast(`已载入实验台：${topic.shortTitle}`);
  } catch {
    showToast('拆解请求超时或受阻，请重试');
  } finally {
    window.clearTimeout(timer);
    dialogBtn.disabled = false;
    dialogBtn.textContent = '拆解进推演台';
    if (heroBtn) {
      heroBtn.disabled = false;
      heroBtn.textContent = '拆解实验台 →';
    }
  }
}

/* ==========================================================================
   Event Wiring
   ========================================================================== */
function bindEvents(): void {
  // Light-dismiss on <dialog> backdrop click
  document.querySelectorAll<HTMLDialogElement>('dialog.zl-dialog').forEach((dlg) => {
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.closeDialog;
      if (id) (document.getElementById(id) as HTMLDialogElement | null)?.close();
    });
  });

  // 0ms Instant Warm Swiss Paper <-> Ink Theme Switcher
  $('#btn-theme-toggle').addEventListener('click', () => {
    const next: SwissTheme = currentTheme === 'swiss-paper' ? 'swiss-ink' : 'swiss-paper';
    applyTheme(next, true);
    showToast(next === 'swiss-ink' ? '已切换至「深墨」主题' : '已切换至「暖纸」主题');
  });

  // Cartridge Tabs Switch
  $('#cartridge-strip').addEventListener('click', (e) => {
    const tab = (e.target as HTMLElement).closest<HTMLElement>('.cartridge-tab');
    if (!tab?.dataset.topicId) return;
    if (tab.dataset.topicId !== activeTopicId) {
      switchTopicById(tab.dataset.topicId);
    }
  });

  // Random Cartridge Selector
  $('#btn-blindbox').addEventListener('click', () => {
    const slots = buildFiveSlots();
    const others = slots.filter((s) => s.topic.id !== activeTopicId);
    if (!others.length) return;
    const chosen = others[Math.floor(Math.random() * others.length)];
    const tabs = Array.from(document.querySelectorAll<HTMLElement>('#cartridge-strip .cartridge-tab'));
    let step = 0;
    const timer = window.setInterval(() => {
      tabs.forEach((t, i) => t.classList.toggle('is-shuffling', i === step % tabs.length));
      step++;
      if (step >= 5) {
        window.clearInterval(timer);
        tabs.forEach((t) => t.classList.remove('is-shuffling'));
        switchTopicById(chosen.topic.id, `已随机抽选议题：${chosen.slotNo}`);
      }
    }, 60);
  });

  // Dusty Favorites Modal
  $('#btn-dustbox').addEventListener('click', async () => {
    if (authStatus.loggedIn) {
      try {
        const r = await fetch(appendMockParam('/api/collections/me'));
        if (r.ok) {
          const env = (await r.json()) as AdapterEnvelope<ZhihuCollectionItem[]>;
          updateModeStatus(env);
          if (env.data.length > 0) favItems = env.data;
        }
      } catch {
        // Keep demo items
      }
    }
    renderFavoritesDialog();
    ($('#dust-dialog') as HTMLDialogElement).showModal();
    setKanshanMood('collection');
  });

  $('#fav-list-grid').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-fav-idx]');
    if (!btn) return;
    const fav = favItems[Number(btn.dataset.favIdx)];
    if (!fav) return;
    ($('#dust-dialog') as HTMLDialogElement).close();
    const matched = getAllKnownTopics().find((t) => t.id === fav.zhilabTopicId);
    if (matched) {
      switchTopicById(matched.id, `已载入吃灰收藏问答：${matched.shortTitle}`);
    } else {
      void analyzeCustomQuery(fav.Title || fav.Url);
    }
  });

  // Explorer & Dossier Modal
  const openExplorer = () => {
    renderExplorerDialog();
    ($('#explorer-dialog') as HTMLDialogElement).showModal();
  };
  $('#btn-explorer').addEventListener('click', openExplorer);
  $('#btn-open-dossier').addEventListener('click', openExplorer);

  $('#explorer-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('#explorer-input') as HTMLInputElement;
    void analyzeCustomQuery(inp.value);
  });

  // First-screen Live Source Command Bar (URL / custom topic / 1-click hot chips -> CART 05)
  $('#hero-live-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('#hero-live-input') as HTMLInputElement;
    void analyzeCustomQuery(inp.value, { fromHero: true });
  });

  $('#hero-hot-chips').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-hero-hot-idx]');
    if (!btn) return;
    const hit = hotItems[Number(btn.dataset.heroHotIdx)];
    if (!hit) return;
    const heroInp = document.getElementById('hero-live-input') as HTMLInputElement | null;
    if (heroInp) heroInp.value = hit.Title;
    const matched = hit.topicId ? getAllKnownTopics().find((t) => t.id === hit.topicId) : undefined;
    if (matched && matched.labKind === 'counterfactual') {
      switchTopicById(matched.id, `已切入今日热榜：${matched.shortTitle}`);
    } else {
      void analyzeCustomQuery(hit.Url || hit.Title, { topicId: hit.topicId, fromHero: true });
    }
  });

  $('#hot-list-grid').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-hot-idx]');
    if (!btn) return;
    const hit = hotItems[Number(btn.dataset.hotIdx)];
    if (!hit) return;
    ($('#explorer-dialog') as HTMLDialogElement).close();
    const matched = getAllKnownTopics().find((t) => t.id === hit.topicId);
    if (matched) {
      switchTopicById(matched.id, `已切入热榜推演：${matched.shortTitle}`);
    } else {
      void analyzeCustomQuery(hit.Url || hit.Title);
    }
  });

  $('#dossier-list').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-dossier-topic]');
    if (!btn?.dataset.dossierTopic) return;
    ($('#explorer-dialog') as HTMLDialogElement).close();
    switchTopicById(btn.dataset.dossierTopic);
  });

  $('#btn-clear-dossier').addEventListener('click', () => {
    clearVerificationRecords();
    $('#dossier-count').textContent = '0';
    renderExplorerDialog();
    showToast('已清空本机验真记录');
  });

  // Progressive Drawer: 3 Zhihu Camps Toggle + Card Pick
  $('#btn-toggle-camps').addEventListener('click', () => {
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    st.stancesExpanded = !st.stancesExpanded;
    renderLiveStage();
  });

  $('#camps-row').addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('a')) return;
    const card = (e.target as HTMLElement).closest<HTMLElement>('[data-camp-bet]');
    if (!card) return;
    pickBet(Number(card.dataset.campBet));
  });

  $('#camps-row').addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).closest('a')) return;
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = (e.target as HTMLElement).closest<HTMLElement>('[data-camp-bet]');
    if (!card) return;
    e.preventDefault();
    pickBet(Number(card.dataset.campBet));
  });

  // Progressive Drawer: STAGE 01 Re-Bet Expand / Collapse
  $('#btn-expand-stage1').addEventListener('click', () => {
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    st.stage1Expanded = true;
    renderLiveStage();
  });

  $('#btn-collapse-stage1').addEventListener('click', () => {
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    st.stage1Expanded = false;
    renderLiveStage();
  });

  // Progressive Drawer: STAGE 02 Direct Trial Expand / Collapse
  $('#btn-expand-stage2').addEventListener('click', () => {
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    st.unlocked = true;
    st.stage2Expanded = true;
    renderLiveStage();
    setKanshanMood('verified', '实验图版已在本页展开，可自由拨动三根参数杆观察结论反转边界。');
  });

  $('#btn-collapse-stage2').addEventListener('click', () => {
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    if (!st.revealed) {
      st.stage2Expanded = false;
      renderLiveStage();
    }
  });

  // Progressive Drawer ②: Zhihu Comment Draft Toggle
  $('#btn-toggle-quote').addEventListener('click', () => {
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    st.quoteExpanded = !st.quoteExpanded;
    renderLiveStage();
  });

  // Progressive Drawer ①: STAGE 03 Closed-Book Recall Toggle
  $('#btn-toggle-stage3').addEventListener('click', () => {
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    st.stage3Expanded = !st.stage3Expanded;
    renderLiveStage();
  });

  // Confidence Toggle
  $('#conf-group').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-conf]');
    if (!btn) return;
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    st.confidence = btn.dataset.conf === 'guess' ? 'guess' : 'high';
    document.querySelectorAll<HTMLElement>('#conf-group .conf-pill').forEach((b) => {
      const on = b.dataset.conf === st.confidence;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', String(on));
    });
    renderLiveStage();
  });

  // Bet Chips
  $('#bet-capsules').addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-bet]');
    if (!chip) return;
    pickBet(Number(chip.dataset.bet));
  });

  // Reveal & Shortcut
  $('#btn-reveal').addEventListener('click', revealTruth);
  $('#btn-mystery-shortcut').addEventListener('click', revealTruth);

  // Quick Unlock Sliders
  $('#btn-quick-unlock').addEventListener('click', () => {
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    st.unlocked = true;
    st.stage2Expanded = true;
    renderLiveStage();
    setKanshanMood('verified', '实验图版已解锁，可自由拨动下方参数杆观察结论反转边界。');
    showToast('实验图版已解锁试玩');
  });

  // Sister Lab Switch (Multiplier <-> Duration)
  $('#btn-sister-toggle').addEventListener('click', () => {
    const topic = getActiveTopic();
    if (!topic || !topic.sisterLab) return;
    const st = ensurePlayState(topic);
    st.useSisterDuration = !st.useSisterDuration;
    st.bet = null;
    st.revealed = false;
    st.unlocked = true;
    st.stage1Expanded = true;
    st.stage2Expanded = true;
    st.activePreset = 'default';
    renderTopicShell();
    setKanshanMood(
      'exploring',
      st.useSisterDuration
        ? '已切换至姊妹图版：债券久期切线与正凸性红利。'
        : '已切回：商业银行 T 型账与货币乘数阀门。'
    );
  });

  // Presets
  $('#preset-pills').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-preset-id]');
    if (!btn?.dataset.presetId) return;
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    const spec = latestSpec ?? buildCartridgeSpec(topic, st.useSisterDuration);
    const found = spec.presets.find((p) => p.id === btn.dataset.presetId);
    if (!found) return;
    st.unlocked = true;
    st.stage2Expanded = true;
    st.activePreset = found.id;
    const targetParams = getActiveParams(st);
    Object.assign(targetParams, found.vals);
    renderTopicShell();
    setKanshanMood('verified', `已载入场景「${found.label}」，注意观察真值变化。`);
  });

  // Sliders Input
  $('#sliders-list').addEventListener('input', (e) => {
    const inp = e.target as HTMLInputElement;
    if (!inp.classList.contains('pop-fader')) return;
    const key = inp.dataset.paramKey;
    if (!key) return;
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    st.unlocked = true;
    st.stage2Expanded = true;
    st.activePreset = '';
    getActiveParams(st)[key] = Number(inp.value);
    syncSliderProgress(inp, inp.dataset.unit || '');
    document.querySelectorAll<HTMLElement>('#preset-pills .preset-btn').forEach((b) => b.classList.remove('is-active'));
    renderLiveStage();
  });

  // Kanshan Slim Mood Drawer Toggle + Mood Keys + Window Collapse
  $('#btn-toggle-moods').addEventListener('click', () => {
    kanshanMoodsExpanded = !kanshanMoodsExpanded;
    syncKanshanMoodDrawer();
  });

  $('#mood-keys-row').addEventListener('click', (e) => {
    const keyBtn = (e.target as HTMLElement).closest<HTMLElement>('.mood-key');
    if (!keyBtn) return;
    setKanshanMood(keyBtn.dataset.mood || 'greeting', keyBtn.dataset.say);
  });

  $('#btn-toggle-kanshan').addEventListener('click', () => {
    kanshanCollapsed = !kanshanCollapsed;
    $('#referee-body').hidden = kanshanCollapsed;
    const btn = $('#btn-toggle-kanshan');
    btn.setAttribute('aria-expanded', String(!kanshanCollapsed));
    btn.textContent = kanshanCollapsed ? '▸ 展开' : '▾ 收起';
  });

  // Export 3:4 PNG Audit Card & Copy Draft & Copy Share URL
  $('#btn-export-png').addEventListener('click', () => {
    const url = refreshPosterCanvas();
    if (!url.startsWith('data:image/png;base64,')) {
      showToast('生成战报签失败');
      return;
    }
    ($('#poster-dialog') as HTMLDialogElement).showModal();
    setKanshanMood('verified', '3:4 认知验真战报已生成，点击下方按钮即可保存高清 PNG。');
  });

  $('#btn-copy-comment').addEventListener('click', () => {
    const draft = $('#report-comment-draft').textContent || '';
    void copyText(draft, '已复制知乎回流神评草稿（≤120字）');
  });

  $('#btn-copy-share').addEventListener('click', () => {
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    const hash = encodeShareHash({
      t: topic.id,
      b: st.bet ?? undefined,
      c: st.confidence,
      s: st.useSisterDuration ? 'duration' : 'primary',
      th: currentTheme
    });
    window.history.replaceState(null, '', hash);
    void copyText(window.location.href, '已复制自包含验真分享链接');
  });

  // STAGE 03: Closed-Book 1-Sentence Recall Check + 3 Judge Sample Chips
  $('#recall-form').addEventListener('submit', (e) => {
    e.preventDefault();
    void submitRecallCheck();
  });

  $('#recall-input').addEventListener('input', (e) => {
    const topic = getActiveTopic();
    if (!topic) return;
    const st = ensurePlayState(topic);
    const val = (e.target as HTMLInputElement).value;
    if (st.useSisterDuration) st.sisterRecallText = val;
    else st.recallText = val;
  });

  $('#recall-sample-strip').addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-recall-sample]');
    if (!chip) return;
    const sampleText = chip.dataset.sampleText || '';
    void submitRecallCheck(sampleText);
  });
}

/* ==========================================================================
   Boot Sequence
   ========================================================================== */
async function boot(): Promise<void> {
  window.__zhilab = {
    getTheme: () => currentTheme,
    getActiveTopic: () => getActiveTopic(),
    getLastPngDataUrl: () => lastExportedPngDataUrl,
    getCurrentCalc: () => latestCalc,
    getLastRecallResult: () => lastRecallResult
  };

  bindEvents();

  // Preload manifest & all 6 official Kanshan GIFs
  try {
    const mRes = await fetch('/assets/kanshan/kanshan-manifest.json');
    if (mRes.ok) {
      kanshanManifest = (await mRes.json()) as KanshanManifest;
    }
  } catch {
    // Keep built-in manifest defaults
  }
  syncKanshanVisibility();
  if (kanshanManifest.enabled) {
    Object.values(kanshanManifest.moods).forEach((m) => {
      const pre = new Image();
      pre.src = m.file;
    });
  }

  // Fetch initial data in parallel from zero-DB backend
  const [topicsEnv, hotEnv, favEnv, authRes] = await Promise.all([
    fetch(appendMockParam('/api/topics')).then((r) => r.json() as Promise<AdapterEnvelope<{ evergreen: ZhiLabTopic[]; extra: ZhiLabTopic[] }>>),
    fetch(appendMockParam('/api/hot?limit=6')).then((r) => r.json() as Promise<AdapterEnvelope<ZhihuHotItem[]>>),
    fetch(appendMockParam('/api/collections/demo')).then((r) => r.json() as Promise<AdapterEnvelope<ZhihuCollectionItem[]>>),
    fetch('/api/auth/status')
      .then((r) => r.json() as Promise<AuthStatusResponse>)
      .catch(() => authStatus)
  ]);

  evergreenTopics = topicsEnv.data.evergreen;
  extraTopics = topicsEnv.data.extra;
  defaultDataSource = topicsEnv.source;
  for (const t of [...evergreenTopics, ...extraTopics]) {
    topicSources.set(t.id, topicsEnv.source);
  }
  hotItems = hotEnv.data;
  favItems = favEnv.data;
  authStatus = authRes;

  // Reflect degraded state if any endpoint degraded (e.g. ?mock_state=429)
  if (hotEnv.degraded) {
    globalDegradedEnv = hotEnv;
    updateModeStatus(hotEnv);
  } else {
    globalDegradedEnv = topicsEnv.degraded ? topicsEnv : null;
    updateModeStatus(topicsEnv);
  }

  // Restore from URL share hash if present (explicit URL ?theme= takes priority)
  const shared = decodeShareHash(window.location.hash);
  const urlTheme = normalizeSwissTheme(new URLSearchParams(window.location.search).get('theme'));
  const sharedTheme = normalizeSwissTheme(shared?.th);
  if (sharedTheme && !urlTheme) {
    currentTheme = sharedTheme;
  }

  if (shared?.t) {
    const hit = getAllKnownTopics().find((t) => t.id === shared.t);
    if (hit) {
      if (hit.labKind === 'counterfactual') customCounterfactualTopic = hit;
      activeTopicId = hit.id;
      const st = ensurePlayState(hit);
      if (shared.s === 'duration' && hit.sisterLab) st.useSisterDuration = true;
      if (shared.c) st.confidence = shared.c;
      if (typeof shared.b === 'number') {
        st.bet = shared.b;
        st.unlocked = true;
        st.revealed = true;
        st.stage1Expanded = false;
        st.stage2Expanded = true;
      }
    }
  } else if (evergreenTopics[0]) {
    activeTopicId = evergreenTopics[0].id;
  }

  applyTheme(currentTheme, Boolean(urlTheme));
  renderHeroHotChips();
  renderTopicShell();

  if (new URLSearchParams(window.location.search).get('auth') === 'ok' && authStatus.loggedIn) {
    showToast(`已连接知乎账号 @${authStatus.user?.fullname || '知友'}`);
  }
}

void boot();
