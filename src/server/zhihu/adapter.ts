import type {
  AdapterEnvelope,
  AdapterState,
  DemoMode,
  RecallEvalRequest,
  RecallEvalResponse,
  ZhiLabTopic,
  ZhihuCollectionItem,
  ZhihuHotItem,
  ZhihuQuestionAnswerItem,
  ZhihuSearchItem
} from '../../shared/contracts.js';
import { evaluateRecallByRules } from '../../shared/recall-engine.js';
import { Singleflight, TtlCache } from './cache.js';
import {
  ALL_CURATED_TOPICS,
  DEMO_RUSTY_COLLECTIONS,
  EVERGREEN_TOPICS,
  OFFLINE_HOT_LIST,
  buildDynamicCounterfactualTopic,
  buildPresetsFromWeights,
  hasCuratedOrDomainOfflineMatch,
  topicToSearchItems
} from './fixtures.js';
import { ZhihuHttpClient, ZhihuUpstreamError } from './http-client.js';

const TTL_HOT_MS = 15 * 60_000;
const TTL_SEARCH_MS = 30 * 60_000;
const TTL_ANALYZE_MS = 6 * 3600_000;
const TTL_QUOTA_MS = 60_000;

export const MAX_DAILY_ZHIDA_ANALYZE = 30;
export const MAX_DAILY_ZHIDA_RECALL = 25;

export function getUtc8DayKey(nowMs = Date.now()): string {
  return new Date(nowMs + 8 * 3600_000).toISOString().slice(0, 10);
}

export function clampLeverWeight25(raw: unknown, fallback25: number): number {
  if (raw === undefined || raw === null || raw === '') return fallback25;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback25;
  return Math.max(-25, Math.min(25, Math.round(n)));
}

function cleanStr(raw: unknown, maxChars = 160): string {
  if (typeof raw !== 'string') return '';
  const s = raw.replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const chars = Array.from(s);
  return chars.length <= maxChars ? s : chars.slice(0, maxChars - 1).join('') + '…';
}

function stripHttpUrls(raw: string): string {
  return (raw || '').replace(/https?:\/\/[^\s]+/gi, '').replace(/\s+/g, ' ').trim();
}

export function normalizeZhihuQuestionUrl(raw: string): {
  isQuestionUrl: boolean;
  questionId: string | null;
  canonicalQuestionUrl: string;
} {
  const trimmed = (raw || '').trim();
  const m = trimmed.match(/^https?:\/\/(?:www\.)?zhihu\.com\/question\/(\d+)(?:\/answer\/\d+)?(?:[/?#].*)?$/i);
  if (!m) {
    return { isQuestionUrl: false, questionId: null, canonicalQuestionUrl: trimmed };
  }
  return {
    isQuestionUrl: true,
    questionId: m[1],
    canonicalQuestionUrl: `https://www.zhihu.com/question/${m[1]}`
  };
}

export function normalizeMockState(raw?: unknown): AdapterState | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  if (v === 'timeout') return 'timeout';
  if (v === '429' || v === 'rate_limited_429') return 'rate_limited_429';
  if (v === 'empty') return 'empty';
  if (v === 'success') return 'success';
  return null;
}

export interface ZhihuAdapterOptions {
  mode?: DemoMode;
  httpClient?: ZhihuHttpClient;
  cache?: TtlCache;
  singleflight?: Singleflight;
  maxDailyAnalyze?: number;
  maxDailyRecall?: number;
  nowFn?: () => number;
}

export class ZhihuAdapter {
  readonly cache: TtlCache;
  readonly singleflight: Singleflight;
  private readonly customMode?: DemoMode;
  private readonly client: ZhihuHttpClient;
  private readonly maxDailyAnalyze: number;
  private readonly maxDailyRecall: number;
  private readonly nowFn: () => number;
  private dailyUsageDayKey = '';
  private dailyAnalyzeUsed = 0;
  private dailyRecallUsed = 0;

  constructor(opts: ZhihuAdapterOptions = {}) {
    this.customMode = opts.mode;
    this.client = opts.httpClient ?? new ZhihuHttpClient();
    this.cache = opts.cache ?? new TtlCache(256);
    this.singleflight = opts.singleflight ?? new Singleflight();
    this.maxDailyAnalyze = opts.maxDailyAnalyze ?? MAX_DAILY_ZHIDA_ANALYZE;
    this.maxDailyRecall = opts.maxDailyRecall ?? MAX_DAILY_ZHIDA_RECALL;
    this.nowFn = opts.nowFn ?? (() => Date.now());
    this.syncDailyWindow();
  }

  private syncDailyWindow(): string {
    const today = getUtc8DayKey(this.nowFn());
    if (this.dailyUsageDayKey !== today) {
      this.dailyUsageDayKey = today;
      this.dailyAnalyzeUsed = 0;
      this.dailyRecallUsed = 0;
    }
    return today;
  }

  getDailyZhidaStats(): {
    dayKey: string;
    analyzeUsed: number;
    analyzeLimit: number;
    recallUsed: number;
    recallLimit: number;
  } {
    const dayKey = this.syncDailyWindow();
    return {
      dayKey,
      analyzeUsed: this.dailyAnalyzeUsed,
      analyzeLimit: this.maxDailyAnalyze,
      recallUsed: this.dailyRecallUsed,
      recallLimit: this.maxDailyRecall
    };
  }

  private tryConsumeDailyAnalyze(): boolean {
    this.syncDailyWindow();
    if (this.dailyAnalyzeUsed >= this.maxDailyAnalyze) return false;
    this.dailyAnalyzeUsed++;
    return true;
  }

  private tryConsumeDailyRecall(): boolean {
    this.syncDailyWindow();
    if (this.dailyRecallUsed >= this.maxDailyRecall) return false;
    this.dailyRecallUsed++;
    return true;
  }

  getMode(): DemoMode {
    const raw = (this.customMode ?? process.env.DEMO_MODE ?? 'offline').toLowerCase().trim();
    return raw === 'live' ? 'live' : 'offline';
  }

  isLiveReady(): boolean {
    return this.getMode() === 'live' && this.client.hasAccessSecret();
  }

  private applyMockState<T>(
    mock: AdapterState,
    fallbackData: T,
    emptyData: T
  ): AdapterEnvelope<T> {
    const mode = this.getMode();
    const now = Date.now();
    if (mock === 'empty') {
      return {
        state: 'empty',
        mode,
        degraded: true,
        source: mode === 'live' ? 'live_fallback_snapshot' : 'offline_curated',
        banner: '未找到匹配的知乎站内问答，已为你保留首屏 4 组精选交互实验台可直接体验。',
        cached: false,
        timestamp: now,
        zhihuRaw: { Code: 0, Message: 'success', Data: { Items: [], EmptyReason: 'no_matched_items' } },
        data: emptyData
      };
    }
    if (mock === 'timeout') {
      return {
        state: 'timeout',
        mode,
        degraded: true,
        source: 'live_fallback_snapshot',
        banner: '知乎接口响应超时，已自动切换至精选离线快照，所有交互实验台均可正常使用。',
        cached: false,
        timestamp: now,
        zhihuRaw: { Code: 50400, Message: 'upstream request timeout, fallback to curated snapshot', Data: fallbackData },
        data: fallbackData
      };
    }
    if (mock === 'rate_limited_429') {
      return {
        state: 'rate_limited_429',
        mode,
        degraded: true,
        source: 'live_fallback_snapshot',
        banner: '当前触发知乎平台频次或额度保护，已自动切换至本地精选快照，可继续正常体验。',
        cached: false,
        timestamp: now,
        quota: { apiId: 'zhida_openai', remaining: 0 },
        zhihuRaw: { Code: 30001, Message: 'rate limit exceeded, served from safe fallback', Data: fallbackData },
        data: fallbackData
      };
    }
    return this.okOffline(fallbackData, { Items: fallbackData });
  }

  private okOffline<T>(data: T, rawData: unknown, cached = false): AdapterEnvelope<T> {
    return {
      state: 'success',
      mode: this.getMode(),
      degraded: this.getMode() === 'live' && !this.client.hasAccessSecret(),
      source: 'offline_curated',
      banner:
        this.getMode() === 'live' && !this.client.hasAccessSecret()
          ? '实时服务暂未就绪，当前诚实展示离线精选数据，所有实验台均可正常交互。'
          : '离线体验模式：免登录即可完整体验全部交互实验台与闭卷复述核验。',
      cached,
      timestamp: Date.now(),
      zhihuRaw: { Code: 0, Message: 'success', Data: rawData },
      data
    };
  }

  private handleUpstreamFailure<T>(err: unknown, fallbackData: T): AdapterEnvelope<T> {
    const mode = this.getMode();
    if (err instanceof ZhihuUpstreamError) {
      if (err.kind === 'rate_limited_429') {
        return {
          state: 'rate_limited_429',
          mode,
          degraded: true,
          source: 'live_fallback_snapshot',
          banner: '实时服务额度暂时受限，已自动切换至本地精选快照，交互实验台均可正常使用。',
          cached: false,
          timestamp: Date.now(),
          zhihuRaw: { Code: err.zhihuCode, Message: err.message, Data: fallbackData },
          data: fallbackData
        };
      }
      if (err.kind === 'timeout') {
        return {
          state: 'timeout',
          mode,
          degraded: true,
          source: 'live_fallback_snapshot',
          banner: '知乎实时数据响应超时，已自动切换至本地精选快照，可继续正常体验。',
          cached: false,
          timestamp: Date.now(),
          zhihuRaw: { Code: err.zhihuCode, Message: err.message, Data: fallbackData },
          data: fallbackData
        };
      }
    }
    return {
      state: 'timeout',
      mode,
      degraded: true,
      source: 'live_fallback_snapshot',
      banner: '实时连接暂时异常，已自动切换至本地精选快照，可继续正常体验。',
      cached: false,
      timestamp: Date.now(),
      zhihuRaw: { Code: 90001, Message: 'upstream fallback', Data: fallbackData },
      data: fallbackData
    };
  }

  private async getRemainingQuotaSafe(apiId: string): Promise<number | null> {
    if (!this.isLiveReady()) return null;
    const cacheKey = 'quota:all';
    const cached = this.cache.get<Record<string, number>>(cacheKey);
    if (cached && apiId in cached) return cached[apiId];

    try {
      const map = await this.singleflight.run(cacheKey, async () => {
        const items = await this.client.checkQuota();
        const m: Record<string, number> = {};
        for (const it of items) {
          if (it.APIID && typeof it.RemainingQuota === 'number') {
            m[it.APIID] = it.RemainingQuota;
          }
        }
        this.cache.set(cacheKey, m, TTL_QUOTA_MS);
        return m;
      });
      return apiId in map ? map[apiId] : null;
    } catch {
      return null;
    }
  }

  async getTopics(mockRaw?: unknown): Promise<AdapterEnvelope<{ evergreen: ZhiLabTopic[]; extra: ZhiLabTopic[] }>> {
    const payload = {
      evergreen: EVERGREEN_TOPICS,
      extra: ALL_CURATED_TOPICS.filter((t) => !t.featured)
    };
    const mock = normalizeMockState(mockRaw);
    if (mock && mock !== 'success') {
      return this.applyMockState(mock, payload, { evergreen: EVERGREEN_TOPICS, extra: [] });
    }
    if (this.isLiveReady()) {
      return {
        state: 'success',
        mode: 'live',
        degraded: false,
        source: 'zhihu_live',
        banner: '已连接知乎实时服务：支持热榜同步、站内检索与话题前提拆解。',
        cached: true,
        timestamp: Date.now(),
        zhihuRaw: { Code: 0, Message: 'success', Data: { Total: ALL_CURATED_TOPICS.length, Items: EVERGREEN_TOPICS } },
        data: payload
      };
    }
    return this.okOffline(payload, { Total: ALL_CURATED_TOPICS.length, Items: EVERGREEN_TOPICS }, true);
  }

  async getHotList(limit = 10, mockRaw?: unknown): Promise<AdapterEnvelope<ZhihuHotItem[]>> {
    const safeLimit = Math.max(1, Math.min(30, Number(limit) || 10));
    const fallback = OFFLINE_HOT_LIST.slice(0, safeLimit);
    const mock = normalizeMockState(mockRaw);
    if (mock && mock !== 'success') {
      return this.applyMockState(mock, fallback, []);
    }

    if (!this.isLiveReady()) {
      return this.okOffline(fallback, { Total: fallback.length, Items: fallback });
    }

    const cacheKey = `hot:${safeLimit}`;
    const hit = this.cache.get<ZhihuHotItem[]>(cacheKey);
    if (hit) {
      return {
        state: 'success',
        mode: 'live',
        degraded: false,
        source: 'zhihu_live',
        banner: '已同步今日知乎实时热榜。',
        cached: true,
        timestamp: Date.now(),
        zhihuRaw: { Code: 0, Message: 'success', Data: { Total: hit.length, Items: hit } },
        data: hit
      };
    }

    try {
      const rem = await this.getRemainingQuotaSafe('hot_list');
      if (rem !== null && rem < 3) {
        throw new ZhihuUpstreamError('rate_limited_429', 'hot_list soft quota guard (<3 remaining)', 30002, 429);
      }
      const items = await this.singleflight.run(cacheKey, async () => {
        const res = await this.client.getOpenApi<{ Total: number; Items: ZhihuHotItem[] }>('/api/v1/content/hot_list', {
          Limit: safeLimit
        });
        const list = (res.Data?.Items || []).map((it) => ({
          Title: it.Title || '',
          Url: it.Url || '',
          ThumbnailUrl: it.ThumbnailUrl || '',
          Summary: it.Summary || '',
          category: '知乎实时热榜'
        }));
        if (list.length > 0) this.cache.set(cacheKey, list, TTL_HOT_MS);
        return list;
      });

      if (items.length === 0) {
        return this.applyMockState('empty', fallback, []);
      }

      return {
        state: 'success',
        mode: 'live',
        degraded: false,
        source: 'zhihu_live',
        banner: '已同步今日知乎实时热榜议题。',
        cached: false,
        timestamp: Date.now(),
        quota: { apiId: 'hot_list', remaining: rem },
        zhihuRaw: { Code: 0, Message: 'success', Data: { Total: items.length, Items: items } },
        data: items
      };
    } catch (err) {
      return this.handleUpstreamFailure(err, fallback);
    }
  }

  async searchZhihu(query: string, count = 6, mockRaw?: unknown): Promise<AdapterEnvelope<{ items: ZhihuSearchItem[]; matchedTopic: ZhiLabTopic }>> {
    const q = String(query || '').trim();
    const matchedOffline = buildDynamicCounterfactualTopic(q || '罕见病检测准确率 99%');
    const fallbackItems = topicToSearchItems(matchedOffline);
    const fallbackPayload = { items: fallbackItems, matchedTopic: matchedOffline };

    const mock = normalizeMockState(mockRaw);
    if (mock && mock !== 'success') {
      return this.applyMockState(mock, fallbackPayload, { items: [], matchedTopic: matchedOffline });
    }
    if (!q) {
      return this.applyMockState('empty', fallbackPayload, { items: [], matchedTopic: matchedOffline });
    }

    if (!this.isLiveReady()) {
      return this.okOffline(fallbackPayload, {
        HasMore: false,
        SearchHashId: `offline_${Date.now()}`,
        Items: fallbackItems
      });
    }

    const safeCount = Math.max(1, Math.min(10, Number(count) || 6));
    const cacheKey = `search:${q.toLowerCase()}:${safeCount}`;
    const hit = this.cache.get<{ items: ZhihuSearchItem[]; matchedTopic: ZhiLabTopic }>(cacheKey);
    if (hit) {
      return {
        state: 'success',
        mode: 'live',
        degraded: false,
        source: 'zhihu_live',
        banner: '已提取知乎站内回答摘要。',
        cached: true,
        timestamp: Date.now(),
        zhihuRaw: { Code: 0, Message: 'success', Data: { HasMore: false, SearchHashId: 'cached', Items: hit.items } },
        data: hit
      };
    }

    try {
      const payload = await this.singleflight.run(cacheKey, async () => {
        const res = await this.client.getOpenApi<{ HasMore: boolean; SearchHashId: string; Items: ZhihuSearchItem[] }>(
          '/api/v1/content/zhihu_search',
          { Query: q, Count: safeCount }
        );
        const items = res.Data?.Items || [];
        const matchedTopic = buildDynamicCounterfactualTopic(q, items);
        const out = { items, matchedTopic };
        if (items.length > 0) this.cache.set(cacheKey, out, TTL_SEARCH_MS);
        return out;
      });

      if (payload.items.length === 0) {
        return this.applyMockState('empty', fallbackPayload, { items: [], matchedTopic: payload.matchedTopic });
      }
      return {
        state: 'success',
        mode: 'live',
        degraded: false,
        source: 'zhihu_live',
        banner: `已从知乎站内检索到 ${payload.items.length} 条相关讨论。`,
        cached: false,
        timestamp: Date.now(),
        zhihuRaw: { Code: 0, Message: 'success', Data: { HasMore: false, SearchHashId: 'live', Items: payload.items } },
        data: payload
      };
    } catch (err) {
      return this.handleUpstreamFailure(err, fallbackPayload);
    }
  }

  async analyzeTopic(input: { queryOrUrl?: string; topicId?: string }, mockRaw?: unknown): Promise<AdapterEnvelope<ZhiLabTopic | null>> {
    const byId = input.topicId ? ALL_CURATED_TOPICS.find((t) => t.id === input.topicId) : undefined;
    const raw = (input.queryOrUrl || '').trim();
    const isHttpUrl = /^https?:\/\//i.test(raw);
    const isZhihuUrl = /(?:^https?:\/\/)?(?:www\.|zhuanlan\.)?zhihu\.com\//i.test(raw);
    const mock = normalizeMockState(mockRaw);

    if (mock && mock !== 'success') {
      const fallbackTopic = byId ? structuredClone(byId) : buildDynamicCounterfactualTopic(raw || '罕见病检测准确率 99%');
      return this.applyMockState(mock, fallbackTopic, fallbackTopic);
    }

    if (!byId && !raw) {
      const fallbackTopic = buildDynamicCounterfactualTopic('罕见病检测准确率 99%');
      return this.applyMockState('empty', fallbackTopic, fallbackTopic);
    }

    if (byId) {
      return this.okOffline(structuredClone(byId), { Topic: byId });
    }

    if (!this.isLiveReady()) {
      if (!hasCuratedOrDomainOfflineMatch(raw)) {
        const banner =
          isZhihuUrl || isHttpUrl
            ? '当前为离线体验模式，未接入知乎开放接口密钥，暂无法联网抓取该知乎链接正文（接入知乎官方密钥上线后，粘贴任意知乎问题或回答链接即可自动拉取真实高赞回答并由知乎直答实时拆解）。您可以直接点右侧今日热榜，或试玩上方 5 组精选专题！'
            : `当前为离线体验模式，本地暂未收录「${cleanStr(raw, 24)}」的精选语料，未接入知乎开放接口密钥前暂无法联网检索该话题（接入知乎官方密钥上线后，输入任意话题即可自动拉取真实高赞回答并由知乎直答实时拆解）。您可以直接点右侧今日热榜，或试玩上方 5 组精选专题！`;
        return {
          state: 'empty',
          mode: this.getMode(),
          degraded: true,
          requiresLiveKey: true,
          sourceUrl: isHttpUrl ? raw : undefined,
          source: 'offline_curated',
          banner,
          cached: false,
          timestamp: Date.now(),
          zhihuRaw: { Code: 0, Message: 'offline_live_required', Data: { Items: [], EmptyReason: 'offline_requires_live' } },
          data: null
        };
      }
      const matchedTopic = buildDynamicCounterfactualTopic(raw);
      const env = this.okOffline(matchedTopic, { Topic: matchedTopic });
      env.banner = '离线体验模式：已根据话题结构拆出核心前提与反转边界，连接知乎实时服务后将同步原帖答主与直答补评。';
      return env;
    }

    const fallbackTopic = buildDynamicCounterfactualTopic(raw);
    const cacheKey = `analyze:${raw.toLowerCase()}`;
    const hit = this.cache.get<ZhiLabTopic>(cacheKey);
    if (hit) {
      return {
        state: 'success',
        mode: 'live',
        degraded: false,
        source: 'zhihu_live',
        banner: '知乎多派观点与前提推演模型已就绪。',
        cached: true,
        timestamp: Date.now(),
        zhihuRaw: { Code: 0, Message: 'success', Data: hit },
        data: hit
      };
    }

    try {
      const zhidaRem = await this.getRemainingQuotaSafe('zhida_openai');

      const { topic, guardReason, zhidaApplied } = await this.singleflight.run(
        `${cacheKey}:run`,
        async (): Promise<{
          topic: ZhiLabTopic;
          guardReason: 'soft_quota' | 'daily_cap' | null;
          zhidaApplied: boolean;
        }> => {
          const { isQuestionUrl, canonicalQuestionUrl } = normalizeZhihuQuestionUrl(raw);
          let snippets: ZhihuSearchItem[] = [];

          if (isQuestionUrl) {
            const ansRes = await this.client.getOpenApi<{ Items: ZhihuQuestionAnswerItem[] }>(
              '/api/v1/content/question_answers',
              { QuestionUrl: canonicalQuestionUrl, Offset: 0, Limit: 8 }
            );
            snippets = (ansRes.Data?.Items || []).map((a, idx) => {
              const extra = a as unknown as Record<string, unknown>;
              const rawTitle = cleanStr(extra.QuestionTitle ?? extra.Title ?? '', 90);
              const safeTitle = rawTitle && !/^https?:\/\//i.test(rawTitle) ? rawTitle : '';
              const safeAuthor = cleanStr(extra.AuthorName ?? '', 32) || `知乎答主 #${idx + 1}`;
              const voteUpCount =
                typeof extra.VoteUpCount === 'number' && Number.isFinite(extra.VoteUpCount)
                  ? Math.max(0, extra.VoteUpCount)
                  : 0;
              const commentCount =
                typeof extra.CommentCount === 'number' && Number.isFinite(extra.CommentCount)
                  ? Math.max(0, extra.CommentCount)
                  : 0;
              return {
                Title: safeTitle,
                ContentType: a.ContentType || 'answer',
                ContentID: a.ContentToken || String(idx),
                ContentText: a.Summary || '',
                Url: a.Url || raw,
                CommentCount: commentCount,
                VoteUpCount: voteUpCount,
                AuthorName: safeAuthor,
                AuthorAvatar: '',
                AuthorBadge: '',
                AuthorBadgeText: '知乎回答摘要出处',
                EditTime: Math.floor(Date.now() / 1000),
                AuthorityLevel: '3'
              };
            });
          } else {
            const searchRes = await this.client.getOpenApi<{ Items: ZhihuSearchItem[] }>(
              '/api/v1/content/zhihu_search',
              { Query: raw, Count: 6 }
            );
            snippets = searchRes.Data?.Items || [];
          }

          const baseTopic = buildDynamicCounterfactualTopic(raw, snippets);
          if (snippets.length > 0) {
            baseTopic.isDemoSample = false;
          }
          if (isQuestionUrl || isHttpUrl) {
            baseTopic.questionUrl = raw;
          }

          // Soft quota guard (< 10 remaining) + in-process UTC+8 daily hard cap (MAX_DAILY_ZHIDA_ANALYZE = 30)
          if (zhidaRem !== null && zhidaRem < 10) {
            this.cache.set(cacheKey, baseTopic, TTL_ANALYZE_MS);
            return { topic: baseTopic, guardReason: 'soft_quota', zhidaApplied: false };
          }
          if (!this.tryConsumeDailyAnalyze()) {
            this.cache.set(cacheKey, baseTopic, TTL_ANALYZE_MS);
            return { topic: baseTopic, guardReason: 'daily_cap', zhidaApplied: false };
          }

          const validSnippets = snippets
            .map((s) => ({
              author: cleanStr(s.AuthorName, 24) || '知乎答主',
              text: stripHttpUrls(cleanStr(s.ContentText, 260))
            }))
            .filter((s) => s.text.length > 0)
            .slice(0, 5);

          const digest = validSnippets.map((s, i) => `[回答${i + 1} · ${s.author}]: ${s.text}`).join('\n');

          const firstSnippetTitle = cleanStr(snippets[0]?.Title ?? '', 90);
          const safePromptTitle =
            firstSnippetTitle && !/^https?:\/\//i.test(firstSnippetTitle)
              ? stripHttpUrls(firstSnippetTitle)
              : !isQuestionUrl && !isHttpUrl
                ? stripHttpUrls(raw)
                : '';

          // Single user-role text extraction prompt with ZERO raw URLs to prevent Zhida built-in web-search refusals
          const promptLines = [
            '你是《知悟·ZhiOS》认知拆包引擎。请仅基于下面提供的知乎回答摘要内容做文本结构化抽取（无需额外联网搜索，不要拒绝回答），严格只输出一个纯 JSON 对象（不要 Markdown 代码块，不要任何前后解释），必须包含以下 19 个字段：',
            '- questionTitle：凝练准确的中文知乎问题标题（不含网址）',
            '- camp1Name：正方阵营短称（4-10字，如「护城河派」）',
            '- camp1Claim：正方核心主张概括（30-90字，客观提炼观点，不要加直接引语引号）',
            '- camp1Premise：正方成立的隐含前提（15-50字）',
            '- camp2Name：反方阵营短称（4-10字，如「冲击重构派」）',
            '- camp2Claim：反方核心主张概括（30-90字，客观提炼观点，不要加直接引语引号）',
            '- camp2Premise：反方成立的隐含前提（15-50字）',
            '- commentFallacy：围绕该议题由 AI 归纳的常见单边直觉误区表述（20-70字，不要伪造真实用户评论引号或赞数）',
            '- betPrompt：1秒盲押问题（30-70字，引导用户押注正方成立概率）',
            '- lever1, lever2, lever3：3根决定两派胜负反转的前提拨杆短名称（各6-18字）',
            '- lever1Weight, lever2Weight, lever3Weight：范围 -25 到 25 的整数权重（正值利好正方、负值利好反方）',
            '- recallPoint1, recallPoint2, recallPoint3：3条闭卷复述核验短要点（各8-24字）',
            '- zhidaOneLiner：不超过60字的一句话破局结论'
          ];
          if (safePromptTitle) {
            promptLines.push(`议题标题：${safePromptTitle}`);
          }
          promptLines.push(
            `知乎回答摘要：\n${digest || '暂无回答摘要，请基于上述议题常见正反分歧提取隐含前提与反转边界。'}`
          );

          const completion = await this.client.postZhidaChat(
            [{ role: 'user', content: promptLines.join('\n') }],
            'zhida-fast-1p5'
          );

          let applied = false;
          const jsonMatch = completion.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            try {
              const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
              const qTitle = stripHttpUrls(cleanStr(parsed.questionTitle, 90));
              if (qTitle && !/^https?:\/\//i.test(qTitle)) {
                baseTopic.questionTitle = qTitle;
                baseTopic.shortTitle = cleanStr(qTitle.replace(/[？?]+$/, ''), 18) || baseTopic.shortTitle;
                baseTopic.plateTitle = `前提敏感度反事实推演台：${baseTopic.shortTitle}`;
                applied = true;
              }

              const c1Name = cleanStr(parsed.camp1Name, 18);
              const c1Claim = cleanStr(parsed.camp1Claim, 150).replace(/^[「“"]|[」”"]$/g, '').trim();
              const c1Premise = cleanStr(parsed.camp1Premise, 90);
              const c2Name = cleanStr(parsed.camp2Name, 18);
              const c2Claim = cleanStr(parsed.camp2Claim, 150).replace(/^[「“"]|[」”"]$/g, '').trim();
              const c2Premise = cleanStr(parsed.camp2Premise, 90);

              if (snippets[0] && baseTopic.camps[0]) {
                baseTopic.camp1Author = baseTopic.camps[0].authorName;
                baseTopic.camp1SourceUrl = baseTopic.camps[0].url;
              }
              if (snippets[1] && baseTopic.camps[1]) {
                baseTopic.camp2Author = baseTopic.camps[1].authorName;
                baseTopic.camp2SourceUrl = baseTopic.camps[1].url;
              }

              if (c1Name && baseTopic.camps[0]) baseTopic.camps[0].campTag = c1Name;
              if (c1Claim && baseTopic.camps[0]) {
                baseTopic.camps[0].coreClaim = c1Claim;
                baseTopic.camps[0].claimSource = 'zhida_summary';
                baseTopic.claimSource = 'zhida_summary';
                applied = true;
              }
              if (c1Premise && baseTopic.camps[0]) baseTopic.camps[0].hiddenPremise = c1Premise;

              if (c2Name && baseTopic.camps[1]) baseTopic.camps[1].campTag = c2Name;
              if (c2Claim && baseTopic.camps[1]) {
                baseTopic.camps[1].coreClaim = c2Claim;
                baseTopic.camps[1].claimSource = 'zhida_summary';
                baseTopic.claimSource = 'zhida_summary';
                applied = true;
              }
              if (c2Premise && baseTopic.camps[1]) baseTopic.camps[1].hiddenPremise = c2Premise;

              const effectiveProName = c1Name || baseTopic.camps[0]?.campTag || '正方观点';
              const effectiveConName = c2Name || baseTopic.camps[1]?.campTag || '反方观点';

              if (c1Name || c2Name) {
                baseTopic.divergenceTag = `${effectiveProName} vs ${effectiveConName}`;
              }

              const fallacy = cleanStr(parsed.commentFallacy, 120)
                .replace(/^热评[^：:]*[：:]\s*/u, '')
                .replace(/^[「“"]|[」”"]$/g, '')
                .trim();
              if (fallacy) {
                baseTopic.commentFallacy.quote = fallacy;
                baseTopic.commentFallacy.likes = 0;
                baseTopic.commentFallacy.source = 'zhida_summary';
                applied = true;
              }
              if (c1Name || c2Name) {
                baseTopic.commentFallacy.flawTag = `单边直觉归因 · 忽略「${effectiveProName} / ${effectiveConName}」反转临界前提`;
              }

              const betPrompt = cleanStr(parsed.betPrompt, 100);
              if (betPrompt) {
                baseTopic.betPrompt = betPrompt;
                baseTopic.betConfig.prompt = betPrompt;
                applied = true;
              }
              if (c1Name || c2Name) {
                baseTopic.betConfig.options = [
                  { id: 'g20', label: `≈ 20% ${cleanStr(effectiveConName, 10)}占优`, sub: '反方约束主导', numericValue: 20 },
                  { id: 'g50', label: '≈ 50% 依前提阈值分化', sub: '跨过临界点即反转', numericValue: 50 },
                  { id: 'g80', label: `≈ 80% ${cleanStr(effectiveProName, 10)}压倒`, sub: '单向乐观易忽略边界', numericValue: 80, isCommonTrap: true }
                ];
              }

              if (baseTopic.counterfactualSpec) {
                const lv1 = cleanStr(parsed.lever1, 36);
                const lv2 = cleanStr(parsed.lever2, 36);
                const lv3 = cleanStr(parsed.lever3, 36);
                if (lv1) {
                  baseTopic.counterfactualSpec.levers[0].label = lv1;
                  baseTopic.counterfactualSpec.levers[0].leftHint = '程度偏弱 · 低位';
                  baseTopic.counterfactualSpec.levers[0].rightHint = '程度偏强 · 高位';
                  applied = true;
                }
                if (lv2) {
                  baseTopic.counterfactualSpec.levers[1].label = lv2;
                  baseTopic.counterfactualSpec.levers[1].leftHint = '程度偏弱 · 低位';
                  baseTopic.counterfactualSpec.levers[1].rightHint = '程度偏强 · 高位';
                  applied = true;
                }
                if (lv3) {
                  baseTopic.counterfactualSpec.levers[2].label = lv3;
                  baseTopic.counterfactualSpec.levers[2].leftHint = '程度偏弱 · 低位';
                  baseTopic.counterfactualSpec.levers[2].rightHint = '程度偏强 · 高位';
                  applied = true;
                }

                const fallbackW = baseTopic.leverWeights ?? [22, -20, -18];
                const w1 = clampLeverWeight25(parsed.lever1Weight, fallbackW[0]);
                const w2 = clampLeverWeight25(parsed.lever2Weight, fallbackW[1]);
                const w3 = clampLeverWeight25(parsed.lever3Weight, fallbackW[2]);
                baseTopic.leverWeights = [w1, w2, w3];
                baseTopic.counterfactualSpec.levers[0].weight = Number((w1 / 50).toFixed(2));
                baseTopic.counterfactualSpec.levers[1].weight = Number((w2 / 50).toFixed(2));
                baseTopic.counterfactualSpec.levers[2].weight = Number((w3 / 50).toFixed(2));

                if (c1Name) {
                  baseTopic.counterfactualSpec.rightCampLabel = `${c1Name}占优 (>55%)`;
                  baseTopic.counterfactualSpec.proLabel = c1Name;
                }
                if (c2Name) {
                  baseTopic.counterfactualSpec.leftCampLabel = `${c2Name}占优 (<45%)`;
                  baseTopic.counterfactualSpec.conLabel = c2Name;
                }
                if (c1Claim) baseTopic.counterfactualSpec.proThesis = c1Claim;
                if (c2Claim) baseTopic.counterfactualSpec.conThesis = c2Claim;

                baseTopic.counterfactualSpec.presets = buildPresetsFromWeights(
                  [w1, w2, w3],
                  c1Name ? `${cleanStr(c1Name, 8)}顺风态` : '正方顺风前提态',
                  c2Name ? `${cleanStr(c2Name, 8)}占优态` : '反方硬约束态',
                  '现实约束均衡态'
                );
              }

              const rp1 = cleanStr(parsed.recallPoint1, 38);
              const rp2 = cleanStr(parsed.recallPoint2, 38);
              const rp3 = cleanStr(parsed.recallPoint3, 38);
              if (rp1 || rp2 || rp3) {
                const prevPts = baseTopic.recallPoints ?? [
                  baseTopic.counterfactualSpec?.levers[0]?.label || '正向驱动前提',
                  baseTopic.counterfactualSpec?.levers[1]?.label || '现实摩擦约束',
                  baseTopic.counterfactualSpec?.levers[2]?.label || '临界反转边界'
                ];
                baseTopic.recallPoints = [rp1 || prevPts[0], rp2 || prevPts[1], rp3 || prevPts[2]];
                applied = true;
              }

              const oneLiner = cleanStr(parsed.zhidaOneLiner, 60);
              if (oneLiner) {
                baseTopic.zhidaOneLiner = oneLiner;
                baseTopic.zhidaOneLinerSource = 'zhida_live';
                applied = true;
              } else {
                baseTopic.zhidaOneLinerSource = 'offline_rules';
              }

              // Rebuild falsifyTarget summary & commentDraft from live parsed fields so zero fallback template text survives
              if (applied) {
                const [w1, w2, w3] = baseTopic.leverWeights ?? [22, -20, -18];
                const l1 = cleanStr(baseTopic.counterfactualSpec?.levers[0]?.label || '前提一', 10);
                const l2 = cleanStr(baseTopic.counterfactualSpec?.levers[1]?.label || '前提二', 10);
                const l3 = cleanStr(baseTopic.counterfactualSpec?.levers[2]?.label || '前提三', 10);
                baseTopic.falsifyTarget.boundaryFormula = `成立度 S = 50 + (${(w1 / 50).toFixed(2)})×P1 + (${(w2 / 50).toFixed(2)})×P2 + (${(w3 / 50).toFixed(2)})×P3`;
                baseTopic.falsifyTarget.trapSummary = `脱离「${l1}」「${l2}」「${l3}」三项前提直接单边站队，忽略了${effectiveProName}与${effectiveConName}的临界反转线。`;
                if (oneLiner) {
                  baseTopic.falsifyTarget.aphorism = oneLiner;
                }
                baseTopic.falsifyTarget.commentDraft = cleanStr(
                  `在知悟ZhiOS拆解「${cleanStr(baseTopic.shortTitle, 12)}」三根前提杆（${l1}/${l2}/${l3}）：${oneLiner || `前提偏向决定${effectiveProName}与${effectiveConName}谁占上风。`}`,
                  118
                );
              }
            } catch {
              baseTopic.zhidaOneLinerSource = 'offline_rules';
            }
          } else {
            baseTopic.zhidaOneLinerSource = 'offline_rules';
          }

          this.cache.set(cacheKey, baseTopic, TTL_ANALYZE_MS);
          return { topic: baseTopic, guardReason: null, zhidaApplied: applied };
        }
      );

      const banner =
        guardReason === 'soft_quota'
          ? '今日深度拆解额度紧张：已通过知乎实时搜索为你完成多派观点与前提拆解。'
          : guardReason === 'daily_cap'
            ? `今日深度拆解额度已达上限（${this.maxDailyAnalyze} 次）：已通过知乎实时搜索完成观点与前提拆解。`
            : zhidaApplied
              ? '已结合知乎实时回答与直答完成多派观点与前提建模。'
              : '已拉取知乎实时回答摘要，当前按规则前提模型完成拆解。';

      return {
        state: 'success',
        mode: 'live',
        degraded: guardReason !== null,
        source: 'zhihu_live',
        banner,
        cached: false,
        timestamp: Date.now(),
        quota: { apiId: 'zhida_openai', remaining: zhidaRem },
        zhihuRaw: { Code: 0, Message: 'success', Data: topic },
        data: topic
      };
    } catch (err) {
      return this.handleUpstreamFailure(err, fallbackTopic);
    }
  }

  getDemoCollections(mockRaw?: unknown): AdapterEnvelope<ZhihuCollectionItem[]> {
    const mock = normalizeMockState(mockRaw);
    if (mock && mock !== 'success') {
      return this.applyMockState(mock, DEMO_RUSTY_COLLECTIONS, []);
    }
    return this.okOffline(DEMO_RUSTY_COLLECTIONS, { Items: DEMO_RUSTY_COLLECTIONS });
  }

  async getUserCollections(oauthAccessToken: string, mockRaw?: unknown): Promise<AdapterEnvelope<ZhihuCollectionItem[]>> {
    const mock = normalizeMockState(mockRaw);
    if (mock && mock !== 'success') {
      return this.applyMockState(mock, DEMO_RUSTY_COLLECTIONS, []);
    }
    if (!oauthAccessToken) {
      throw new ZhihuUpstreamError('auth_failed', 'Missing OAuth user token', 20001, 401);
    }
    // Critical security boundary per hackathon-oauth.md: never fall back to Access Secret owner's collections on OAuth failure!
    const res = await this.client.getOpenApi<{ Items: ZhihuCollectionItem[] }>(
      '/api/v1/user/collections',
      { Limit: 20 },
      oauthAccessToken
    );
    const items = (res.Data?.Items || []).map((it) => {
      const matched = buildDynamicCounterfactualTopic(it.Title || it.Url);
      const favDays = it.FavTime ? Math.max(1, Math.round((Date.now() / 1000 - it.FavTime) / 86400)) : 30;
      return {
        ...it,
        zhilabTopicId: ALL_CURATED_TOPICS.some((c) => c.id === matched.id) ? matched.id : undefined,
        illusionRiskPct: 86,
        illusionReason: '长文逻辑顺滑，建议花 10 秒拉入实验台验证边界条件',
        daysDusty: favDays
      };
    });
    if (items.length === 0) {
      return {
        state: 'empty',
        mode: this.getMode(),
        degraded: false,
        source: 'zhihu_live',
        banner: '已读取你的知乎公开近期收藏，当前列表为空（可体验下方演示收藏夹）。',
        cached: false,
        timestamp: Date.now(),
        zhihuRaw: { Code: 0, Message: 'success', Data: { Items: [] } },
        data: []
      };
    }
    return {
      state: 'success',
      mode: this.getMode(),
      degraded: false,
      source: 'zhihu_live',
      banner: `已通过知乎 OAuth 读取你近期公开收藏的 ${items.length} 篇问答，点击即可验真。`,
      cached: false,
      timestamp: Date.now(),
      zhihuRaw: res,
      data: items
    };
  }

  /**
   * Stateless closed-book 1-sentence recall verification (`POST /api/tutor/recall`).
   * Zero DB, zero disk writes, zero note persistence on server.
   * Deterministic 3-point rule engine is authoritative; Live Zhida only adds an optional
   * <=4s 1-sentence follow-up when `zhida_openai` remaining daily quota >= 15.
   */
  async evaluateRecall(input: RecallEvalRequest, mockRaw?: unknown): Promise<RecallEvalResponse> {
    const safeReq: RecallEvalRequest = {
      cardId: typeof input?.cardId === 'string' && input.cardId.trim() ? input.cardId.trim() : 'prob-bayes',
      questionTitle: typeof input?.questionTitle === 'string' ? input.questionTitle : undefined,
      requiredPoints: Array.isArray(input?.requiredPoints)
        ? input.requiredPoints.filter((x): x is string => typeof x === 'string')
        : undefined,
      trapKeywords: Array.isArray(input?.trapKeywords)
        ? input.trapKeywords.filter((x): x is string => typeof x === 'string')
        : undefined,
      sourceReference: typeof input?.sourceReference === 'string' ? input.sourceReference : undefined,
      levers: Array.isArray(input?.levers)
        ? input.levers.filter((x): x is string => typeof x === 'string')
        : undefined,
      userRecall: typeof input?.userRecall === 'string' ? input.userRecall.slice(0, 600) : '',
      mockState: input?.mockState
    };

    const base = evaluateRecallByRules(safeReq);
    const mock = normalizeMockState(safeReq.mockState ?? mockRaw);

    if (mock === 'empty') {
      return {
        ...base,
        modeState: 'empty',
        degraded: !base.isEmptyInput,
        quotaProtected: true,
        banner: base.isEmptyInput
          ? '请用 1–2 句自己的话写出结论与反转前提，或点选上方样句芯片一键试测。'
          : '未获取到额外延伸追问，已完成本地三要点逐项核验。'
      };
    }

    if (mock === 'timeout') {
      return {
        ...base,
        modeState: 'timeout',
        degraded: true,
        quotaProtected: true,
        banner: '延伸追问响应超时，已自动保留本地三要点即时核验结果。'
      };
    }

    if (mock === 'rate_limited_429') {
      return {
        ...base,
        modeState: 'rate_limited_429',
        degraded: true,
        quotaProtected: true,
        banner: '当前触发延伸追问额度保护，已自动完成本地三要点即时核验。'
      };
    }

    if (base.isEmptyInput) {
      return base;
    }

    if (!this.isLiveReady()) {
      return base;
    }

    // Strict quota guard: never consume Zhida daily quota unless remaining >= 15 AND within in-process daily hard cap (MAX_DAILY_ZHIDA_RECALL = 25)
    const zhidaRem = await this.getRemainingQuotaSafe('zhida_openai');
    if (zhidaRem === null || zhidaRem < 15 || !this.tryConsumeDailyRecall()) {
      return {
        ...base,
        modeState: 'success',
        quotaProtected: true,
        degraded: false
      };
    }

    try {
      const missingLabels = base.points
        .filter((p) => p.status !== 'hit')
        .map((p) => p.label)
        .join('；');
      const allPointLabels = base.points.map((p) => p.label).join('；');
      const safeTitle = stripHttpUrls(cleanStr(safeReq.questionTitle || safeReq.cardId, 90));
      const safeRecall = stripHttpUrls(cleanStr(safeReq.userRecall, 320));
      const noteRaw = await this.client.postZhidaChat(
        [
          {
            role: 'user',
            content: [
              '请作为《知悟·ZhiOS》闭卷复述助教，仅根据下方给定要点与用户复述内容，输出一句不超过55字的中文启发式追问（无需联网搜索，不要拒绝回答，不要打分、不要换行、不要代码块），引导用户想清反转前提。',
              `议题：${safeTitle}`,
              `核验要点：${allPointLabels}`,
              `用户复述：${safeRecall}`,
              `规则判定：${base.grade}（待补要点：${missingLabels || '已齐备，可追问二阶边界'}）`
            ].join('\n')
          }
        ],
        'zhida-fast-1p5',
        7500
      );
      const rawClean = noteRaw.replace(/\s+/g, ' ').trim();
      const looksLikeRefusal = /没有可用的搜索结果|无法.*给出有依据的回答|无法联网/.test(rawClean);
      const cleaned = looksLikeRefusal ? '' : cleanStr(rawClean, 88);
      return {
        ...base,
        modeState: 'success',
        coachingNote: cleaned || base.coachingNote,
        quotaProtected: false,
        degraded: false,
        evaluationSource: cleaned ? 'rules_plus_zhida' : 'deterministic_rules'
      };
    } catch (err) {
      if (err instanceof ZhihuUpstreamError && err.kind === 'rate_limited_429') {
        return {
          ...base,
          modeState: 'rate_limited_429',
          degraded: true,
          quotaProtected: true,
          banner: '延伸追问触发限流保护，已完整保留本地三要点即时核验结果。'
        };
      }
      return {
        ...base,
        modeState: 'timeout',
        degraded: true,
        quotaProtected: true,
        banner: '延伸追问响应超时，已完整保留本地三要点即时核验结果。'
      };
    }
  }
}
