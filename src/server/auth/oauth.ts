import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import type { AuthStatusResponse, OAuthUserProfile } from '../../shared/contracts.js';
import type { ZhihuAdapter } from '../zhihu/adapter.js';
import { ZhihuUpstreamError } from '../zhihu/http-client.js';

const SESSION_COOKIE = 'zhilab_sid';
const PENDING_STATE_COOKIE = 'zhilab_oauth_state';
const MAX_SESSIONS = 512;

export interface OAuthSessionRecord {
  sid: string;
  accessToken: string;
  expiresAt: number;
  user: OAuthUserProfile;
}

export interface OAuthRouterConfig {
  oauthBaseUrl?: string;
  appId?: string;
  appKey?: string;
  redirectUri?: string;
  timeoutMs?: number;
}

/**
 * Losslessly preserves 64-bit integer `uid` values in raw JSON text before JSON.parse
 * so unsafe integers like 969570047710216201 never pass through IEEE-754 Number.
 */
export function parseJsonPreserveInt64Uid(rawJson: string): Record<string, unknown> {
  const safeJson = rawJson.replace(/("uid"\s*:\s*)(-?\d{1,24})(?=\s*[,}\]\r\n])/g, '$1"$2"');
  return JSON.parse(safeJson) as Record<string, unknown>;
}

export function extractOAuthUserProfile(rawJson: string): OAuthUserProfile {
  const parsed = parseJsonPreserveInt64Uid(rawJson);
  const code = parsed.code;

  // Per oauth.md & hackathon-user-profile-api.md: code === 20000 or 0 or undefined can indicate success,
  // while {"code":404,"data":"User don't exist"} or missing user identity must fail!
  if (typeof code === 'number' && code !== 0 && code !== 20000) {
    throw new Error(`OAuth profile error code: ${code}`);
  }

  const candidate =
    parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
      ? (parsed.data as Record<string, unknown>)
      : parsed;

  const uidRaw = candidate.uid ?? parsed.uid;
  const uid = uidRaw !== undefined && uidRaw !== null ? String(uidRaw).trim() : '';
  const hashId = typeof candidate.hash_id === 'string' ? candidate.hash_id.trim() : '';

  if (!uid && !hashId) {
    throw new Error('OAuth profile missing valid uid or hash_id');
  }

  return {
    uid: uid || hashId,
    hash_id: hashId,
    fullname: typeof candidate.fullname === 'string' && candidate.fullname.trim() ? candidate.fullname.trim() : '知乎授权用户',
    gender: typeof candidate.gender === 'string' ? candidate.gender : 'unknown',
    headline: typeof candidate.headline === 'string' ? candidate.headline : '',
    description: typeof candidate.description === 'string' ? candidate.description : '',
    avatar_path: typeof candidate.avatar_path === 'string' ? candidate.avatar_path : '',
    url: typeof candidate.url === 'string' ? candidate.url : ''
  };
}

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https') return true;
  return false;
}

function serializeCookie(
  name: string,
  value: string,
  opts: { maxAgeSec: number; secure: boolean }
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(opts.maxAgeSec))}`
  ];
  if (opts.secure) parts.push('Secure');
  return parts.join('; ');
}

export class ZhihuOAuthManager {
  private readonly sessions = new Map<string, OAuthSessionRecord>();
  private readonly cfg: OAuthRouterConfig;

  constructor(cfg: OAuthRouterConfig = {}) {
    this.cfg = cfg;
  }

  private getCredentials() {
    const oauthBaseUrl = (this.cfg.oauthBaseUrl || process.env.ZHIHU_OAUTH_BASE_URL || 'https://openapi.zhihu.com').replace(/\/+$/, '');
    const appId = (this.cfg.appId ?? process.env.ZHIHU_OAUTH_APP_ID ?? '').trim();
    const appKey = (this.cfg.appKey ?? process.env.ZHIHU_OAUTH_APP_KEY ?? '').trim();
    const redirectUri = (this.cfg.redirectUri ?? process.env.ZHIHU_OAUTH_REDIRECT_URI ?? '').trim();
    const timeoutMs = this.cfg.timeoutMs ?? 6500;
    return {
      oauthBaseUrl,
      appId,
      appKey,
      redirectUri,
      timeoutMs,
      configured: Boolean(appId && appKey && redirectUri),
      appIdConfigured: Boolean(appId)
    };
  }

  getSessionFromRequest(req: Request): OAuthSessionRecord | null {
    const cookies = parseCookies(req.headers.cookie);
    const sid = cookies[SESSION_COOKIE];
    if (!sid) return null;
    const rec = this.sessions.get(sid);
    if (!rec) return null;
    if (Date.now() >= rec.expiresAt) {
      this.sessions.delete(sid);
      return null;
    }
    return rec;
  }

  invalidateSession(req: Request, res: Response): void {
    const cookies = parseCookies(req.headers.cookie);
    const sid = cookies[SESSION_COOKIE];
    if (sid) this.sessions.delete(sid);
    res.append(
      'Set-Cookie',
      serializeCookie(SESSION_COOKIE, '', { maxAgeSec: 0, secure: isSecureRequest(req) })
    );
  }

  registerRoutes(app: Express, adapter: ZhihuAdapter): void {
    app.get('/api/auth/status', (req: Request, res: Response) => {
      const creds = this.getCredentials();
      const session = this.getSessionFromRequest(req);
      const body: AuthStatusResponse = {
        mode: adapter.getMode(),
        configured: creds.configured,
        appIdConfigured: creds.appIdConfigured,
        loggedIn: Boolean(session),
        demoCollectionAvailable: true,
        user: session ? session.user : null
      };
      res.json(body);
    });

    app.get('/api/auth/me', (req: Request, res: Response) => {
      const session = this.getSessionFromRequest(req);
      if (!session) {
        res.json({ loggedIn: false, user: null });
        return;
      }
      // Never return accessToken to the browser!
      res.json({ loggedIn: true, user: session.user });
    });

    app.get('/api/auth/login', (req: Request, res: Response) => {
      const creds = this.getCredentials();
      if (!creds.configured) {
        res.redirect(302, '/?auth_notice=oauth_not_configured');
        return;
      }
      const state = crypto.randomBytes(18).toString('hex');
      res.append(
        'Set-Cookie',
        serializeCookie(PENDING_STATE_COOKIE, state, {
          maxAgeSec: 600,
          secure: isSecureRequest(req)
        })
      );
      const authUrl = new URL(`${creds.oauthBaseUrl}/authorize`);
      authUrl.searchParams.set('redirect_uri', creds.redirectUri);
      authUrl.searchParams.set('app_id', creds.appId);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('state', state);
      res.redirect(302, authUrl.toString());
    });

    app.get('/api/auth/callback', async (req: Request, res: Response) => {
      const creds = this.getCredentials();
      const secure = isSecureRequest(req);
      // Clear pending state cookie regardless of outcome
      const cookies = parseCookies(req.headers.cookie);
      const expectedState = cookies[PENDING_STATE_COOKIE];
      res.append('Set-Cookie', serializeCookie(PENDING_STATE_COOKIE, '', { maxAgeSec: 0, secure }));

      if (!creds.configured) {
        res.redirect(302, '/?auth=not_configured');
        return;
      }

      // Per oauth.md L135: callback query uses `authorization_code` in verified production, with `code` fallback
      const rawAuthCode =
        typeof req.query.authorization_code === 'string' && req.query.authorization_code.trim()
          ? req.query.authorization_code.trim()
          : typeof req.query.code === 'string' && req.query.code.trim()
            ? req.query.code.trim()
            : '';

      if (!rawAuthCode) {
        this.invalidateSession(req, res);
        res.redirect(302, '/?auth=missing_code');
        return;
      }

      // State correlation check:
      // 1) Require pending OAuth login cookie initiated from this browser;
      // 2) If callback returns `state`, verify exact match; if callback omits `state` (documented Zhihu 2077 quirk), pending cookie proves browser-initiated correlation.
      const returnedState = typeof req.query.state === 'string' ? req.query.state.trim() : '';
      if (!expectedState || (returnedState && returnedState !== expectedState)) {
        this.invalidateSession(req, res);
        res.status(400).json({ error: 'oauth_state_mismatch', message: 'Invalid or expired OAuth state correlation' });
        return;
      }

      try {
        const form = new URLSearchParams();
        form.set('app_id', creds.appId);
        form.set('app_key', creds.appKey);
        form.set('grant_type', 'authorization_code');
        form.set('redirect_uri', creds.redirectUri);
        form.set('code', rawAuthCode);

        const tokenResp = await fetch(`${creds.oauthBaseUrl}/access_token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
          signal: AbortSignal.timeout(creds.timeoutMs)
        });

        const tokenText = await tokenResp.text();
        const tokenObj = parseJsonPreserveInt64Uid(tokenText);
        const tokenCode = tokenObj.code;
        if (typeof tokenCode === 'number' && tokenCode !== 0 && tokenCode !== 20000) {
          throw new Error(`Token exchange rejected with code ${tokenCode}`);
        }
        const nestedData =
          tokenObj.data && typeof tokenObj.data === 'object' ? (tokenObj.data as Record<string, unknown>) : tokenObj;
        const accessToken =
          typeof nestedData.access_token === 'string'
            ? nestedData.access_token.trim()
            : typeof tokenObj.access_token === 'string'
              ? tokenObj.access_token.trim()
              : '';
        if (!tokenResp.ok || !accessToken) {
          throw new Error('Missing access_token in OAuth exchange response');
        }
        const expiresInSec = Number(nestedData.expires_in ?? tokenObj.expires_in ?? 3600) || 3600;

        // Fetch authorized user profile from https://openapi.zhihu.com/user using Bearer <access_token>
        const userResp = await fetch(`${creds.oauthBaseUrl}/user`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(creds.timeoutMs)
        });
        if (!userResp.ok) {
          throw new Error(`OAuth /user HTTP ${userResp.status}`);
        }
        const userRawText = await userResp.text();
        const profile = extractOAuthUserProfile(userRawText);

        if (this.sessions.size >= MAX_SESSIONS) {
          const firstKey = this.sessions.keys().next().value;
          if (firstKey) this.sessions.delete(firstKey);
        }
        const sid = crypto.randomBytes(24).toString('hex');
        this.sessions.set(sid, {
          sid,
          accessToken,
          expiresAt: Date.now() + expiresInSec * 1000,
          user: profile
        });

        res.append(
          'Set-Cookie',
          serializeCookie(SESSION_COOKIE, sid, { maxAgeSec: expiresInSec, secure })
        );
        res.redirect(302, '/?auth=ok');
      } catch {
        this.invalidateSession(req, res);
        res.redirect(302, '/?auth=failed');
      }
    });

    const handleLogout = (req: Request, res: Response) => {
      this.invalidateSession(req, res);
      res.json({ ok: true, loggedIn: false });
    };
    app.post('/api/auth/logout', handleLogout);
    app.get('/api/auth/logout', handleLogout);

    app.get('/api/collections/me', async (req: Request, res: Response) => {
      const session = this.getSessionFromRequest(req);
      if (!session) {
        res.status(401).json({
          error: 'oauth_session_required',
          message: '请先使用知乎账号授权登录，或体验免登录演示收藏夹。'
        });
        return;
      }
      try {
        const envelope = await adapter.getUserCollections(session.accessToken, req.query.mock_state);
        res.json(envelope);
      } catch (err) {
        if (err instanceof ZhihuUpstreamError && err.kind === 'auth_failed') {
          // Token expired or rejected: clear session and NEVER switch to Access Secret owner's account!
          this.invalidateSession(req, res);
          res.status(401).json({
            error: 'oauth_token_expired',
            message: '知乎授权已过期，请重新登录授权（绝不自动回退至开发者本人账号）。'
          });
          return;
        }
        res.status(502).json({
          error: 'collections_fetch_failed',
          message: '读取近期收藏暂时受阻，请稍后重试。'
        });
      }
    });
  }
}
