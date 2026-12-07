export class ZhihuUpstreamError extends Error {
  readonly kind: 'timeout' | 'rate_limited_429' | 'auth_failed' | 'upstream_error';
  readonly zhihuCode: number;
  readonly httpStatus: number;

  constructor(
    kind: 'timeout' | 'rate_limited_429' | 'auth_failed' | 'upstream_error',
    message: string,
    zhihuCode = 90001,
    httpStatus = 502
  ) {
    super(message);
    this.name = 'ZhihuUpstreamError';
    this.kind = kind;
    this.zhihuCode = zhihuCode;
    this.httpStatus = httpStatus;
  }
}

export interface ZhihuClientConfig {
  baseUrl?: string;
  accessSecret?: string;
  timeoutMs?: number;
}

export interface ZhihuOpenEnvelope<T> {
  Code: number;
  Message: string;
  Data: T;
}

export interface QuotaItem {
  APIID: string;
  APIName: string;
  TotalQuota: number;
  TotalUsed: number;
  RemainingQuota: number;
}

export class ZhihuHttpClient {
  private readonly baseUrl: string;
  private readonly accessSecret: string;
  private readonly timeoutMs: number;

  constructor(cfg: ZhihuClientConfig = {}) {
    this.baseUrl = (cfg.baseUrl || process.env.ZHIHU_API_BASE_URL || 'https://developer.zhihu.com').replace(/\/+$/, '');
    this.accessSecret = (cfg.accessSecret ?? process.env.ZHIHU_ACCESS_SECRET ?? '').trim();
    this.timeoutMs = cfg.timeoutMs ?? 6500;
  }

  hasAccessSecret(): boolean {
    return this.accessSecret.length > 0;
  }

  private buildHeaders(oauthToken?: string): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.accessSecret}`,
      'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
      'Content-Type': 'application/json'
    };
    if (oauthToken) {
      headers['X-OAuth-Token'] = oauthToken;
    }
    return headers;
  }

  async getOpenApi<T>(
    pathname: string,
    query: Record<string, string | number | undefined> = {},
    oauthToken?: string
  ): Promise<ZhihuOpenEnvelope<T>> {
    if (!this.accessSecret) {
      throw new ZhihuUpstreamError('auth_failed', 'Missing ZHIHU_ACCESS_SECRET on server', 20001, 401);
    }
    const url = new URL(`${this.baseUrl}${pathname}`);
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
    }

    let resp: Response;
    try {
      resp = await fetch(url, {
        method: 'GET',
        headers: this.buildHeaders(oauthToken),
        signal: AbortSignal.timeout(this.timeoutMs)
      });
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new ZhihuUpstreamError('timeout', 'Zhihu upstream request timed out', 50400, 504);
      }
      throw new ZhihuUpstreamError('upstream_error', 'Zhihu upstream network unreachable', 90001, 502);
    }

    if (resp.status === 429) {
      throw new ZhihuUpstreamError('rate_limited_429', 'HTTP 429 rate limited', 30001, 429);
    }
    if (resp.status === 401 || resp.status === 403) {
      throw new ZhihuUpstreamError('auth_failed', 'Zhihu authentication rejected', 20001, resp.status);
    }

    let body: ZhihuOpenEnvelope<T>;
    try {
      body = (await resp.json()) as ZhihuOpenEnvelope<T>;
    } catch {
      throw new ZhihuUpstreamError('upstream_error', 'Malformed JSON from Zhihu OpenAPI', 90001, resp.status);
    }

    if (body.Code === 30001 || body.Code === 30002) {
      throw new ZhihuUpstreamError('rate_limited_429', body.Message || 'Rate or quota limit exceeded', body.Code, 429);
    }
    if (body.Code === 20001) {
      throw new ZhihuUpstreamError('auth_failed', body.Message || 'Permission denied', 20001, 401);
    }
    if (body.Code !== 0) {
      throw new ZhihuUpstreamError('upstream_error', body.Message || 'Upstream business error', body.Code || 90001, 502);
    }

    return body;
  }

  async postZhidaChat(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    model: 'zhida-fast-1p5' | 'zhida-thinking-1p5' = 'zhida-fast-1p5',
    timeoutMsOverride?: number
  ): Promise<string> {
    if (!this.accessSecret) {
      throw new ZhihuUpstreamError('auth_failed', 'Missing ZHIHU_ACCESS_SECRET on server', 20001, 401);
    }
    const effectiveTimeoutMs =
      typeof timeoutMsOverride === 'number' && timeoutMsOverride > 0
        ? timeoutMsOverride
        : Math.max(this.timeoutMs, 15000);
    let resp: Response;
    try {
      resp = await fetch(`${this.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify({
          model,
          messages,
          stream: false
        }),
        signal: AbortSignal.timeout(effectiveTimeoutMs)
      });
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new ZhihuUpstreamError('timeout', 'Zhihu Zhida completion timed out', 50400, 504);
      }
      throw new ZhihuUpstreamError('upstream_error', 'Zhihu Zhida network error', 90001, 502);
    }

    if (resp.status === 429) {
      throw new ZhihuUpstreamError('rate_limited_429', 'Zhida HTTP 429 rate limit', 30001, 429);
    }
    const payload = (await resp.json()) as {
      Code?: number;
      choices?: Array<{ message?: { content?: string } }>;
      error?: { code?: string; message?: string };
    };
    if (payload.Code === 30001 || payload.Code === 30002 || payload.error?.code === 'rate_limit_exceeded') {
      throw new ZhihuUpstreamError('rate_limited_429', 'Zhida quota or rate limit exceeded', 30001, 429);
    }
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new ZhihuUpstreamError('upstream_error', payload.error?.message || 'Empty Zhida completion', 90001, 502);
    }
    return content;
  }

  async checkQuota(apiIds = 'zhihu_search,hot_list,question_discovery,zhida_openai,user_data'): Promise<QuotaItem[]> {
    const res = await this.getOpenApi<QuotaItem[]>('/api/v1/quota', { APIIDs: apiIds });
    return Array.isArray(res.Data) ? res.Data : [];
  }
}
