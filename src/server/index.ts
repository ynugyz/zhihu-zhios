import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express, type Request, type Response } from 'express';
import { ZhihuOAuthManager, type OAuthRouterConfig } from './auth/oauth.js';
import { ZhihuAdapter, type ZhihuAdapterOptions } from './zhihu/adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadLocalDotEnvIfPresent(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    if (typeof process.loadEnvFile === 'function') {
      process.loadEnvFile(envPath);
    }
  } catch {
    // Ignore optional local .env parse issues; production uses platform env vars
  }
}

export interface CreateAppOptions {
  adapterOptions?: ZhihuAdapterOptions;
  oauthOptions?: OAuthRouterConfig;
  clientDistDir?: string;
}

export function createZhiLabApp(opts: CreateAppOptions = {}): {
  app: Express;
  adapter: ZhihuAdapter;
  oauth: ZhihuOAuthManager;
} {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const adapter = new ZhihuAdapter(opts.adapterOptions);
  const oauth = new ZhihuOAuthManager(opts.oauthOptions);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'zhihu-zhilab',
      mode: adapter.getMode(),
      liveReady: adapter.isLiveReady(),
      uptimeSec: Math.round(process.uptime())
    });
  });

  app.get('/api/topics', async (req: Request, res: Response) => {
    const result = await adapter.getTopics(req.query.mock_state);
    res.json(result);
  });

  app.get('/api/hot', async (req: Request, res: Response) => {
    const limit = Number(req.query.limit) || 10;
    const result = await adapter.getHotList(limit, req.query.mock_state);
    res.json(result);
  });

  app.get('/api/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q : typeof req.query.Query === 'string' ? req.query.Query : '';
    const count = Number(req.query.count || req.query.Count) || 6;
    const result = await adapter.searchZhihu(q, count, req.query.mock_state);
    res.json(result);
  });

  const handleAnalyze = async (req: Request, res: Response) => {
    const topicId =
      typeof req.body?.topicId === 'string'
        ? req.body.topicId
        : typeof req.query.topicId === 'string'
          ? req.query.topicId
          : undefined;
    const queryOrUrl =
      typeof req.body?.queryOrUrl === 'string'
        ? req.body.queryOrUrl
        : typeof req.query.q === 'string'
          ? req.query.q
          : typeof req.query.url === 'string'
            ? req.query.url
            : undefined;
    const mockState = req.body?.mock_state ?? req.query.mock_state;
    const result = await adapter.analyzeTopic({ topicId, queryOrUrl }, mockState);
    res.json(result);
  };
  app.post('/api/analyze', handleAnalyze);
  app.get('/api/analyze', handleAnalyze);

  app.get('/api/collections/demo', (req: Request, res: Response) => {
    res.json(adapter.getDemoCollections(req.query.mock_state));
  });

  // Stateless 1-sentence closed-book recall check (zero DB, zero disk writes)
  app.post('/api/tutor/recall', async (req: Request, res: Response) => {
    const mockRaw = req.body?.mockState ?? req.body?.mock_state ?? req.query.mock_state;
    const result = await adapter.evaluateRecall(req.body ?? {}, mockRaw);
    res.status(200).json(result);
  });

  oauth.registerRoutes(app, adapter);

  // Static client hosting + SPA fallback (zero DB, zero disk writes)
  const clientDir = opts.clientDistDir ?? path.resolve(__dirname, '../client');
  if (fs.existsSync(clientDir)) {
    app.use(express.static(clientDir, { index: false, maxAge: '1h' }));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'api_route_not_found' });
        return;
      }
      const indexHtml = path.join(clientDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Client bundle not built yet. Run npm run build.');
      }
    });
  } else {
    app.use('/api/*', (_req: Request, res: Response) => {
      res.status(404).json({ error: 'api_route_not_found' });
    });
  }

  return { app, adapter, oauth };
}

const isDirectEntry =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  loadLocalDotEnvIfPresent();
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  const { app, adapter } = createZhiLabApp();
  app.listen(port, host, () => {
    console.log(`[ZhiLab] Ready on http://${host}:${port} (mode=${adapter.getMode()})`);
  });
}
