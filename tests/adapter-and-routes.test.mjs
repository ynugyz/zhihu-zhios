import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createZhiLabApp } from '../dist/server/index.js';
import { extractOAuthUserProfile, parseJsonPreserveInt64Uid } from '../dist/server/auth/oauth.js';
import {
  MAX_DAILY_ZHIDA_ANALYZE,
  MAX_DAILY_ZHIDA_RECALL,
  getUtc8DayKey,
  normalizeZhihuQuestionUrl
} from '../dist/server/zhihu/adapter.js';
import { ZhihuHttpClient } from '../dist/server/zhihu/http-client.js';

function listenEphemeral(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        port: addr.port,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r()))
      });
    });
  });
}

test('1. Lossless 64-bit integer uid parsing & code:20000 compatibility', () => {
  // 969570047710216201 exceeds Number.MAX_SAFE_INTEGER (Number("969570047710216201") === 969570047710216200)
  const rawProfile = `{
    "code": 20000,
    "message": "success",
    "data": {
      "uid": 969570047710216201,
      "hash_id": "0e4f7a9981",
      "fullname": "看山实验员",
      "gender": "male",
      "headline": "认知验真测试号",
      "avatar_path": "",
      "url": "https://openapi.zhihu.com/users/969570047710216201"
    }
  }`;

  const parsedRaw = parseJsonPreserveInt64Uid(rawProfile);
  assert.equal(parsedRaw.data.uid, '969570047710216201');

  const profile = extractOAuthUserProfile(rawProfile);
  assert.equal(profile.uid, '969570047710216201');
  assert.equal(profile.fullname, '看山实验员');

  // Verify HTTP 200 {"code":404,"data":"User don't exist"} is strictly rejected
  assert.throws(() => {
    extractOAuthUserProfile(`{"code":404,"data":"User don't exist"}`);
  }, /404/);
});

test('2. Offline default routes & 4-state resilient contract (?mock_state=timeout|429|empty)', async () => {
  const { app } = createZhiLabApp({
    adapterOptions: { mode: 'offline' }
  });
  const srv = await listenEphemeral(http.createServer(app));

  try {
    const health = await fetch(`${srv.baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.mode, 'offline');

    const topics = await fetch(`${srv.baseUrl}/api/topics`).then((r) => r.json());
    assert.equal(topics.state, 'success');
    assert.equal(topics.data.evergreen.length, 4);
    assert.equal(topics.zhihuRaw.Code, 0);
    for (const t of [...topics.data.evergreen, ...topics.data.extra]) {
      const len = Array.from(t.falsifyTarget.commentDraft).length;
      assert.ok(len <= 120, `Topic ${t.id} commentDraft exceeds 120 chars: ${len}`);
    }

    const hot429 = await fetch(`${srv.baseUrl}/api/hot?mock_state=429`).then((r) => r.json());
    assert.equal(hot429.state, 'rate_limited_429');
    assert.equal(hot429.degraded, true);
    assert.equal(hot429.zhihuRaw.Code, 30001);
    assert.ok(hot429.data.length >= 4, '429 fallback must preserve curated hot list so UI never white-screens');

    const searchTimeout = await fetch(`${srv.baseUrl}/api/search?q=贝叶斯&mock_state=timeout`).then((r) => r.json());
    assert.equal(searchTimeout.state, 'timeout');
    assert.equal(searchTimeout.degraded, true);
    assert.equal(searchTimeout.data.matchedTopic.id, 'prob-bayes');

    const searchEmpty = await fetch(`${srv.baseUrl}/api/search?q=不存在词条&mock_state=empty`).then((r) => r.json());
    assert.equal(searchEmpty.state, 'empty');
    assert.equal(searchEmpty.data.items.length, 0);

    const demoFavs = await fetch(`${srv.baseUrl}/api/collections/demo`).then((r) => r.json());
    assert.equal(demoFavs.state, 'success');
    assert.equal(demoFavs.data.length, 4);
  } finally {
    await srv.close();
  }
});

test('3. Live mode Singleflight deduplication, TTL cache, headers & upstream 30001 degradation', async () => {
  let hotUpstreamHits = 0;
  let forceRateLimit = false;
  let capturedHeaders = {};

  const mockZhihuApi = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    capturedHeaders = req.headers;

    if (u.pathname === '/api/v1/quota') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          Code: 0,
          Message: 'success',
          Data: [
            { APIID: 'hot_list', APIName: '热榜', TotalQuota: 100, TotalUsed: 5, RemainingQuota: 95 },
            { APIID: 'zhida_openai', APIName: '直答', TotalQuota: 100, TotalUsed: 10, RemainingQuota: 90 }
          ]
        })
      );
      return;
    }

    if (u.pathname === '/api/v1/content/hot_list') {
      hotUpstreamHits++;
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (forceRateLimit) {
          res.end(JSON.stringify({ Code: 30001, Message: 'rate limit exceeded', Data: null }));
          return;
        }
        res.end(
          JSON.stringify({
            Code: 0,
            Message: 'success',
            Data: {
              Total: 1,
              Items: [
                {
                  Title: '知乎实时联调测试热榜题',
                  Url: 'https://www.zhihu.com/question/99887766',
                  ThumbnailUrl: '',
                  Summary: '实时热榜摘要'
                }
              ]
            }
          })
        );
      }, 45);
      return;
    }

    res.writeHead(404).end();
  });

  const upstream = await listenEphemeral(mockZhihuApi);
  const client = new ZhihuHttpClient({
    baseUrl: upstream.baseUrl,
    accessSecret: 'unit_test_secret_token',
    timeoutMs: 2000
  });
  const { app, adapter } = createZhiLabApp({
    adapterOptions: { mode: 'live', httpClient: client }
  });
  const srv = await listenEphemeral(http.createServer(app));

  try {
    // Fire 12 concurrent requests: Singleflight must collapse them into 1 upstream call
    const burst = await Promise.all(
      Array.from({ length: 12 }, () => fetch(`${srv.baseUrl}/api/hot?limit=5`).then((r) => r.json()))
    );
    assert.equal(hotUpstreamHits, 1);
    assert.equal(burst[0].state, 'success');
    assert.equal(burst[0].mode, 'live');
    assert.equal(burst[0].data[0].Title, '知乎实时联调测试热榜题');
    assert.equal(capturedHeaders.authorization, 'Bearer unit_test_secret_token');
    assert.ok(Number(capturedHeaders['x-request-timestamp']) > 1700000000);

    // Subsequent call must hit in-memory TTL cache without calling upstream
    const second = await fetch(`${srv.baseUrl}/api/hot?limit=5`).then((r) => r.json());
    assert.equal(second.cached, true);
    assert.equal(hotUpstreamHits, 1);

    // Clear cache and trigger upstream Code 30001 -> must gracefully degrade to snapshot
    adapter.cache.clear();
    forceRateLimit = true;
    const degraded = await fetch(`${srv.baseUrl}/api/hot?limit=5`).then((r) => r.json());
    assert.equal(degraded.state, 'rate_limited_429');
    assert.equal(degraded.degraded, true);
    assert.ok(degraded.data.length >= 4);
  } finally {
    await srv.close();
    await upstream.close();
  }
});

test('4. OAuth login, authorization_code exchange, int64 session, user collections & strict expiry isolation', async () => {
  let tokenValid = true;
  let lastCollectionsHeaders = {};

  const mockOAuthAndApi = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/access_token' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const params = new URLSearchParams(body);
      assert.equal(params.get('grant_type'), 'authorization_code');
      assert.equal(params.get('code'), 'zhihu_real_auth_code_777');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          code: 20000,
          access_token: 'oauth_user_tok_abc',
          token_type: 'Bearer',
          expires_in: 3600
        })
      );
      return;
    }

    if (u.pathname === '/user' && req.method === 'GET') {
      assert.equal(req.headers.authorization, 'Bearer oauth_user_tok_abc');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      // Raw JSON with unsafe 64-bit integer uid + code: 20000
      res.end(
        `{"code":20000,"uid":969570047710216209,"hash_id":"h_209","fullname":"刘看山真机号","headline":"OAuth实测"}`
      );
      return;
    }

    if (u.pathname === '/api/v1/user/collections' && req.method === 'GET') {
      lastCollectionsHeaders = req.headers;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (!tokenValid) {
        res.end(JSON.stringify({ Code: 20001, Message: 'oauth token expired', Data: null }));
        return;
      }
      res.end(
        JSON.stringify({
          Code: 0,
          Message: 'success',
          Data: {
            Items: [
              {
                ContentType: 'answer',
                Url: 'https://www.zhihu.com/question/20263102/answer/90101',
                CreatedAt: 1740000000,
                FavTime: 1750000000,
                LikeCount: 520,
                CommentCount: 33,
                FavoriteCount: 1200,
                Title: '罕见病检测准确率高达 99% 测出阳性',
                Summary: 'OAuth 授权读取的用户真实近期收藏',
                Favlists: [{ UrlToken: 101, Title: '我的公开收藏', Url: 'https://www.zhihu.com/collection/101' }]
              }
            ]
          }
        })
      );
      return;
    }

    res.writeHead(404).end();
  });

  const mockSrv = await listenEphemeral(mockOAuthAndApi);
  const client = new ZhihuHttpClient({
    baseUrl: mockSrv.baseUrl,
    accessSecret: 'dev_access_secret_xyz'
  });

  const { app } = createZhiLabApp({
    adapterOptions: { mode: 'live', httpClient: client },
    oauthOptions: {
      oauthBaseUrl: mockSrv.baseUrl,
      appId: 'app_s3_01',
      appKey: 'key_s3_secret',
      redirectUri: 'http://127.0.0.1/api/auth/callback'
    }
  });
  const srv = await listenEphemeral(http.createServer(app));

  try {
    // Unsolicited callback without login state cookie must be rejected (400)
    const unauthCb = await fetch(`${srv.baseUrl}/api/auth/callback?authorization_code=zhihu_real_auth_code_777`, {
      redirect: 'manual'
    });
    assert.equal(unauthCb.status, 400);

    // 1) Initiate login -> capture pending state cookie + verify authorize URL
    const loginRes = await fetch(`${srv.baseUrl}/api/auth/login`, { redirect: 'manual' });
    assert.equal(loginRes.status, 302);
    const loc = loginRes.headers.get('location') || '';
    assert.ok(loc.includes('/authorize?'));
    assert.ok(loc.includes('app_id=app_s3_01'));
    assert.ok(loc.includes('response_type=code'));
    const pendingCookie = (loginRes.headers.getSetCookie?.() || [loginRes.headers.get('set-cookie') || ''])
      .map((c) => c.split(';')[0])
      .find((c) => c.startsWith('zhilab_oauth_state='));
    assert.ok(pendingCookie, 'Pending state cookie must be set');

    // 2) Callback using verified `authorization_code` parameter (and omitting `state`, matching Zhihu 2077 behavior)
    const cbRes = await fetch(`${srv.baseUrl}/api/auth/callback?authorization_code=zhihu_real_auth_code_777`, {
      redirect: 'manual',
      headers: { Cookie: pendingCookie }
    });
    assert.equal(cbRes.status, 302);
    assert.equal(cbRes.headers.get('location'), '/?auth=ok');
    const sidCookie = (cbRes.headers.getSetCookie?.() || [cbRes.headers.get('set-cookie') || ''])
      .find((c) => c.startsWith('zhilab_sid='));
    assert.ok(sidCookie && sidCookie.includes('HttpOnly'));
    const sidPair = sidCookie.split(';')[0];

    // 3) Check /api/auth/me -> lossless int64 uid & zero access_token exposure
    const meRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Cookie: sidPair }
    }).then((r) => r.json());
    assert.equal(meRes.loggedIn, true);
    assert.equal(meRes.user.uid, '969570047710216209');
    assert.equal(meRes.user.fullname, '刘看山真机号');
    assert.equal('accessToken' in meRes, false);
    assert.equal('access_token' in meRes.user, false);

    // 4) Fetch /api/collections/me -> verifies dual-credential headers (Bearer Access Secret + X-OAuth-Token)
    const colRes = await fetch(`${srv.baseUrl}/api/collections/me`, {
      headers: { Cookie: sidPair }
    }).then((r) => r.json());
    assert.equal(colRes.state, 'success');
    assert.equal(colRes.data.length, 1);
    assert.equal(lastCollectionsHeaders.authorization, 'Bearer dev_access_secret_xyz');
    assert.equal(lastCollectionsHeaders['x-oauth-token'], 'oauth_user_tok_abc');

    // 5) Expire OAuth token -> must return 401 and invalidate session without falling back to developer account
    tokenValid = false;
    const expiredRes = await fetch(`${srv.baseUrl}/api/collections/me`, {
      headers: { Cookie: sidPair }
    });
    assert.equal(expiredRes.status, 401);

    const afterExpireMe = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Cookie: sidPair }
    }).then((r) => r.json());
    assert.equal(afterExpireMe.loggedIn, false);
  } finally {
    await srv.close();
    await mockSrv.close();
  }
});

test('5. Stateless POST /api/tutor/recall 4-state contract (success green/yellow/red, empty, timeout, 429) & dynamic CART 05', async () => {
  const { app } = createZhiLabApp({
    adapterOptions: { mode: 'offline' }
  });
  const srv = await listenEphemeral(http.createServer(app));

  try {
    const postRecall = async (body, query = '') => {
      const resp = await fetch(`${srv.baseUrl}/api/tutor/recall${query}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      assert.equal(resp.status, 200, 'POST /api/tutor/recall must return HTTP 200 across all 4 states');
      return resp.json();
    };

    // 1a) success -> GREEN (all 3 points in user's own words, zero rote copy)
    const greenBayes = await postRecall({
      cardId: 'prob-bayes',
      userRecall:
        '无症状普筛的先验基率极低，健康大基数下的 1% 误报会产生十倍假阳性把后验稀释到约 9%；唯有专科高危人群或独立二次复检才会反转超 90%。'
    });
    assert.equal(greenBayes.modeState, 'success');
    assert.equal(greenBayes.grade, 'green');
    assert.equal(greenBayes.copiedDetected, false);
    assert.equal(greenBayes.trapTriggered, false);
    assert.equal(greenBayes.points.length, 3);
    assert.ok(greenBayes.points.every((p) => p.status === 'hit'));
    assert.equal(greenBayes.quotaProtected, true);

    // 1b) success -> YELLOW (hits 2/3 points, misses reversal boundary)
    const yellowBayes = await postRecall({
      cardId: 'prob-bayes',
      userRecall: '因为罕见病在普通人里先验发病率极低，健康人基数太大产生很多假阳性，所以真患病率不到 10%。'
    });
    assert.equal(yellowBayes.modeState, 'success');
    assert.equal(yellowBayes.grade, 'yellow');
    assert.equal(yellowBayes.hitCount, 2);
    assert.equal(yellowBayes.points[0].status, 'hit');
    assert.equal(yellowBayes.points[1].status, 'hit');
    assert.equal(yellowBayes.points[2].status, 'miss');

    // 1c) success -> YELLOW via anti-rote-copy detection (verbatim copy of sourceReference)
    const roteCopy = await postRecall({
      cardId: 'prob-bayes',
      sourceReference:
        '单看 99% 准确率毫无意义：当罕见病先验发病率仅 0.1% 时，每万人里 9990 个健康人按 1% 误报就会制造约 100 个假阳性，把仅有的 10 个真患者彻底淹没，高危复检才反转。',
      userRecall:
        '单看 99% 准确率毫无意义：当罕见病先验发病率仅 0.1% 时，每万人里 9990 个健康人按 1% 误报就会制造约 100 个假阳性，把仅有的 10 个真患者彻底淹没，高危复检才反转。'
    });
    assert.equal(roteCopy.modeState, 'success');
    assert.equal(roteCopy.copiedDetected, true);
    assert.equal(roteCopy.grade, 'yellow');

    // 1d) success -> RED (hits common trap misconception)
    const redTrap = await postRecall({
      cardId: 'prob-bayes',
      userRecall: '试剂盒准确率都高达 99% 了，测出阳性肯定就是 99% 概率确诊得病，只剩 1% 的机器误差。'
    });
    assert.equal(redTrap.modeState, 'success');
    assert.equal(redTrap.grade, 'red');
    assert.equal(redTrap.trapTriggered, true);

    // 1e) CART 02 sister duration & CART 05 dynamic levers verification
    const greenDuration = await postRecall({
      cardId: 'finance-duration',
      userRecall:
        '修正久期仅是一阶切线近似，债券贴现曲线的二阶正凸性令其涨多跌少；且期限越长的长债在大幅利率冲击下凸性红利越显著。'
    });
    assert.equal(greenDuration.grade, 'green');

    const greenDynamicCart05 = await postRecall({
      cardId: 'dyn-custom-topic',
      questionTitle: '开源大模型本地部署是否会替代公有云 API？',
      requiredPoints: ['推理算力边际成本降幅', '企业数据合规私有化刚需', '长上下文运维复杂度反转边界'],
      userRecall:
        '只有推理算力成本显著下降且存在严苛的数据合规私有化刚需时本地部署才占优；一旦长上下文运维复杂度过高越过临界边界，公有云 API 反而更划算。'
    });
    assert.equal(greenDynamicCart05.grade, 'green');
    assert.equal(greenDynamicCart05.points.length, 3);

    // 2) empty -> blank / whitespace / ultra-short input guides cleanly without crash
    const emptyBlank = await postRecall({ cardId: 'cs-dijkstra', userRecall: '   ' });
    assert.equal(emptyBlank.modeState, 'empty');
    assert.equal(emptyBlank.isEmptyInput, true);
    assert.equal(emptyBlank.points.length, 3);
    assert.ok(emptyBlank.summary.length > 10);

    // 3) timeout -> mockState='timeout' falls back to deterministic rule grading with HTTP 200
    const timeoutFallback = await postRecall({
      cardId: 'cs-dijkstra',
      mockState: 'timeout',
      userRecall:
        '零负环只保证最短路存在，标准 Dijkstra 首次出堆即锁死节点无法响应后续负边反超；唯有边权非负才保贪心正确，含负边应改用 Bellman-Ford。'
    });
    assert.equal(timeoutFallback.modeState, 'timeout');
    assert.equal(timeoutFallback.degraded, true);
    assert.equal(timeoutFallback.grade, 'green');
    assert.equal(timeoutFallback.quotaProtected, true);

    // 4) rate_limited_429 -> mockState='429' & ?mock_state=429 fall back to deterministic rules with quotaProtected: true
    const rateLimitedBody = await postRecall({
      cardId: 'math-eigen',
      mockState: '429',
      userRecall:
        '因为存在非对角耦合项，0° 和 90° 坐标轴都会被拽偏，只有落在 45°/135° 特征向量主轴上才共线纯伸缩。'
    });
    assert.equal(rateLimitedBody.modeState, 'rate_limited_429');
    assert.equal(rateLimitedBody.degraded, true);
    assert.equal(rateLimitedBody.quotaProtected, true);
    assert.equal(rateLimitedBody.grade, 'yellow');

    const rateLimitedQuery = await postRecall(
      {
        cardId: 'hot-ai-junior',
        userRecall:
          '初级岗走向取决于三根前提：若长尾软件需求弹性释放且生产事故需人类追责兜底，岗位会升级为验收把关；唯独存量锁死且全是纯样板 CRUD 搬砖时才会缩编。'
      },
      '?mock_state=429'
    );
    assert.equal(rateLimitedQuery.modeState, 'rate_limited_429');
    assert.equal(rateLimitedQuery.quotaProtected, true);
    assert.equal(rateLimitedQuery.grade, 'green');
  } finally {
    await srv.close();
  }
});

test('6. Live mode POST /api/tutor/recall quota guard (<15 skips Zhida) & upstream 429 lossless rule fallback', async () => {
  let remainingZhida = 12;
  let zhidaCalls = 0;
  let forceZhida429 = false;

  const mockUpstream = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/api/v1/quota') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          Code: 0,
          Message: 'success',
          Data: [{ APIID: 'zhida_openai', APIName: '直答', TotalQuota: 100, TotalUsed: 100 - remainingZhida, RemainingQuota: remainingZhida }]
        })
      );
      return;
    }
    if (u.pathname === '/v1/chat/completions' && req.method === 'POST') {
      zhidaCalls++;
      if (forceZhida429) {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Code: 30001, Message: 'rate limit exceeded' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [{ message: { content: '若居民提前还贷加速，T型账超储与现金漏损还会如何挤压乘数？' } }]
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  const up = await listenEphemeral(mockUpstream);
  const client = new ZhihuHttpClient({
    baseUrl: up.baseUrl,
    accessSecret: 'live_recall_test_secret',
    timeoutMs: 2000
  });
  const { app, adapter } = createZhiLabApp({
    adapterOptions: { mode: 'live', httpClient: client }
  });
  const srv = await listenEphemeral(http.createServer(app));

  const sampleGreenRrr =
    '课本 1/r 只是零摩擦理论上限，银行惜贷超储与现金漏损会截断存款派生；唯有实体信贷需求回暖并顺畅放贷，宽货币才会转为宽信用。';

  try {
    // a) Remaining quota = 12 (< 15): must NOT call Zhida, must return deterministic green with quotaProtected: true
    const lowQuotaRes = await fetch(`${srv.baseUrl}/api/tutor/recall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cardId: 'finance-rrr', userRecall: sampleGreenRrr })
    }).then((r) => r.json());
    assert.equal(zhidaCalls, 0, 'Must skip Zhida call when remaining daily quota < 15');
    assert.equal(lowQuotaRes.grade, 'green');
    assert.equal(lowQuotaRes.quotaProtected, true);
    assert.equal(lowQuotaRes.evaluationSource, 'deterministic_rules');

    // b) Remaining quota = 40 (>= 15): calls Zhida for optional 1-sentence coachingNote
    adapter.cache.clear();
    remainingZhida = 40;
    const richQuotaRes = await fetch(`${srv.baseUrl}/api/tutor/recall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cardId: 'finance-rrr', userRecall: sampleGreenRrr })
    }).then((r) => r.json());
    assert.equal(zhidaCalls, 1);
    assert.equal(richQuotaRes.grade, 'green');
    assert.equal(richQuotaRes.modeState, 'success');
    assert.equal(richQuotaRes.quotaProtected, false);
    assert.equal(richQuotaRes.evaluationSource, 'rules_plus_zhida');
    assert.match(richQuotaRes.coachingNote, /提前还贷/);

    // c) Upstream Zhida throws HTTP 429: must return HTTP 200 + deterministic green + modeState='rate_limited_429'
    forceZhida429 = true;
    const fallback429Res = await fetch(`${srv.baseUrl}/api/tutor/recall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cardId: 'finance-rrr', userRecall: sampleGreenRrr })
    });
    assert.equal(fallback429Res.status, 200);
    const body429 = await fallback429Res.json();
    assert.equal(body429.modeState, 'rate_limited_429');
    assert.equal(body429.degraded, true);
    assert.equal(body429.quotaProtected, true);
    assert.equal(body429.grade, 'green');
  } finally {
    await srv.close();
    await up.close();
  }
});

test('7. Custom /api/analyze 4-state contract (success/empty/timeout/rate_limited_429) & semantic offline differentiation', async () => {
  const { app } = createZhiLabApp({
    adapterOptions: { mode: 'offline' }
  });
  const srv = await listenEphemeral(http.createServer(app));

  try {
    const postAnalyze = async (body, query = '') => {
      const resp = await fetch(`${srv.baseUrl}/api/analyze${query}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      assert.equal(resp.status, 200);
      return resp.json();
    };

    // 1) success on custom EV topic -> preserves custom title + domain-tailored levers, recallPoints, zhidaOneLiner, honest offline banner
    const evRes = await postAnalyze({ queryOrUrl: '新能源汽车价格战到底利好消费者吗' });
    assert.equal(evRes.state, 'success');
    assert.equal(evRes.source, 'offline_curated');
    assert.match(evRes.banner, /离线体验模式：已根据话题结构拆出核心前提与反转边界/);
    const evTopic = evRes.data;
    assert.match(evTopic.questionTitle, /新能源汽车价格战到底利好消费者吗/);
    assert.ok(evTopic.betPrompt && evTopic.betPrompt.includes('新能源汽车价格战'));
    assert.equal(evTopic.leverWeights.length, 3);
    assert.ok(evTopic.leverWeights.every((w) => w >= -25 && w <= 25));
    assert.equal(evTopic.recallPoints.length, 3);
    assert.ok(evTopic.zhidaOneLiner && Array.from(evTopic.zhidaOneLiner).length <= 60);
    assert.equal(evTopic.zhidaOneLinerSource, 'offline_rules');
    assert.ok(Array.from(evTopic.falsifyTarget.commentDraft).length <= 120);

    // 1b) success on custom delayed-retirement topic -> distinct domain levers & recallPoints (not stiff static copy!)
    const retireRes = await postAnalyze({ queryOrUrl: '延迟退休对年轻人就业影响大吗' });
    assert.equal(retireRes.state, 'success');
    const retireTopic = retireRes.data;
    assert.match(retireTopic.questionTitle, /延迟退休对年轻人就业影响大吗/);
    assert.notDeepEqual(
      retireTopic.counterfactualSpec.levers.map((l) => l.label),
      evTopic.counterfactualSpec.levers.map((l) => l.label),
      'Offline dynamic builder must generate distinct levers for different topic domains'
    );
    assert.notDeepEqual(retireTopic.recallPoints, evTopic.recallPoints);

    // 2) empty state (blank queryOrUrl & ?mock_state=empty)
    const emptyBlank = await postAnalyze({ queryOrUrl: '   ' });
    assert.equal(emptyBlank.state, 'empty');
    assert.equal(emptyBlank.degraded, true);
    assert.ok(emptyBlank.data?.questionTitle);

    const emptyMock = await postAnalyze({ queryOrUrl: '开源大模型商业化' }, '?mock_state=empty');
    assert.equal(emptyMock.state, 'empty');
    assert.equal(emptyMock.degraded, true);

    // 3) timeout state
    const timeoutRes = await postAnalyze({ queryOrUrl: '开源大模型商业化' }, '?mock_state=timeout');
    assert.equal(timeoutRes.state, 'timeout');
    assert.equal(timeoutRes.degraded, true);
    assert.equal(timeoutRes.zhihuRaw.Code, 50400);
    assert.ok(timeoutRes.data?.counterfactualSpec?.levers?.length === 3);

    // 4) rate_limited_429 state
    const rateRes = await postAnalyze({ queryOrUrl: '开源大模型商业化' }, '?mock_state=429');
    assert.equal(rateRes.state, 'rate_limited_429');
    assert.equal(rateRes.degraded, true);
    assert.equal(rateRes.zhihuRaw.Code, 30001);
    assert.ok(rateRes.data?.recallPoints?.length === 3);
  } finally {
    await srv.close();
  }
});

test('8. Live /api/analyze ZhiOS prompt, dynamic fields, [-25,25] weight clamp, noisy JSON resilience & UTC+8 daily hard caps (30 / 25)', async () => {
  assert.equal(MAX_DAILY_ZHIDA_ANALYZE, 30);
  assert.equal(MAX_DAILY_ZHIDA_RECALL, 25);
  // 2026-11-30T16:30:00Z is 2026-12-01 00:30:00 in UTC+8
  assert.equal(getUtc8DayKey(Date.parse('2026-11-30T15:59:59Z')), '2026-11-30');
  assert.equal(getUtc8DayKey(Date.parse('2026-11-30T16:00:01Z')), '2026-12-01');

  let fakeNowMs = Date.parse('2026-11-30T10:00:00Z');
  let analyzeZhidaCalls = 0;
  let recallZhidaCalls = 0;
  let lastAnalyzeMessages = [];
  let lastRecallMessages = [];
  let returnBrokenJson = false;

  const mockUpstream = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/api/v1/quota') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          Code: 0,
          Message: 'success',
          Data: [{ APIID: 'zhida_openai', APIName: '直答', TotalQuota: 100, TotalUsed: 5, RemainingQuota: 95 }]
        })
      );
      return;
    }

    if (u.pathname === '/api/v1/content/zhihu_search') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          Code: 0,
          Message: 'success',
          Data: {
            HasMore: false,
            SearchHashId: 'live_h1',
            Items: [
              {
                Title: u.searchParams.get('Query') || '测试议题',
                ContentType: 'Answer',
                ContentID: 'ans_1',
                ContentText: '正方高赞实证摘要',
                Url: 'https://www.zhihu.com/question/88112233/answer/101',
                CommentCount: 88,
                VoteUpCount: 3200,
                AuthorName: '知乎实测答主甲',
                AuthorAvatar: '',
                AuthorBadge: '',
                AuthorBadgeText: '产业研究员',
                EditTime: 1763000000,
                AuthorityLevel: '4'
              },
              {
                Title: u.searchParams.get('Query') || '测试议题',
                ContentType: 'Answer',
                ContentID: 'ans_2',
                ContentText: '反方高赞约束摘要',
                Url: 'https://www.zhihu.com/question/88112233/answer/102',
                CommentCount: 64,
                VoteUpCount: 2700,
                AuthorName: '知乎实测答主乙',
                AuthorAvatar: '',
                AuthorBadge: '',
                AuthorBadgeText: '一线工程师',
                EditTime: 1763000100,
                AuthorityLevel: '3'
              }
            ]
          }
        })
      );
      return;
    }

    if (u.pathname === '/v1/chat/completions' && req.method === 'POST') {
      let rawBody = '';
      for await (const chunk of req) rawBody += chunk;
      const body = JSON.parse(rawBody);
      const firstMsg = body.messages?.[0]?.content || '';
      res.writeHead(200, { 'Content-Type': 'application/json' });

      if (firstMsg.includes('认知拆包引擎')) {
        analyzeZhidaCalls++;
        lastAnalyzeMessages = body.messages || [];
        if (returnBrokenJson) {
          res.end(JSON.stringify({ choices: [{ message: { content: '当前没有可用的搜索结果，无法针对该议题给出有依据的回答' } }] }));
          return;
        }
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content:
                    '```json\n' +
                    JSON.stringify({
                      questionTitle: '直答定制：具身智能机器人三年内能否进入普通家庭？',
                      camp1Name: '供应链降本派',
                      camp1Claim: '供应链摩尔定律正在快速压低灵巧手BOM成本。',
                      camp1Premise: '核心执行器良率突破且非结构化家务泛化达标',
                      camp2Name: '物理安全审慎派',
                      camp2Claim: '家庭安全责任与长尾泛化仍是未来五年的硬骨头。',
                      camp2Premise: '物理碰撞安全零容忍且长尾家务故障率偏高',
                      commentFallacy: '热评：明年就能两万块买一台全能保姆机器人！',
                      lever1: '灵巧手与端到端模型泛化突破度',
                      lever2: '居家物理安全事故责任严苛度',
                      lever3: '整机BOM与售后维保总持有成本',
                      betPrompt: '1 秒盲押：三年内具身机器人真正走入普通家庭做家务的概率有多高？',
                      lever1Weight: 88,
                      lever2Weight: -75,
                      lever3Weight: -16,
                      recallPoint1: '执行器降本与非结构化泛化能力',
                      recallPoint2: '居家物理碰撞安全零容忍边界',
                      recallPoint3: 'BOM与维保总成本越过家庭支付阈值反转',
                      zhidaOneLiner: '家庭落地取决于泛化可靠性与物理安全兜底：工厂结构化场景先行，走入寻常客厅仍受制于安全与成本双门槛。'
                    }) +
                    '\n```'
                }
              }
            ]
          })
        );
        return;
      }

      recallZhidaCalls++;
      lastRecallMessages = body.messages || [];
      res.end(
        JSON.stringify({
          choices: [{ message: { content: '若先在半结构化养老院试点，哪根前提杆会率先松动？' } }]
        })
      );
      return;
    }

    res.writeHead(404).end();
  });

  const up = await listenEphemeral(mockUpstream);
  const client = new ZhihuHttpClient({
    baseUrl: up.baseUrl,
    accessSecret: 'live_slice5_secret',
    timeoutMs: 2000
  });

  // Configure small caps (2 analyze, 2 recall) to verify exact hard-cap enforcement & UTC+8 reset
  const { app, adapter } = createZhiLabApp({
    adapterOptions: {
      mode: 'live',
      httpClient: client,
      maxDailyAnalyze: 2,
      maxDailyRecall: 2,
      nowFn: () => fakeNowMs
    }
  });
  const srv = await listenEphemeral(http.createServer(app));

  try {
    // a) Concurrent burst on uncached custom topic -> Singleflight + TTL cache calls Zhida exactly ONCE
    const burst = await Promise.all(
      Array.from({ length: 5 }, () =>
        fetch(`${srv.baseUrl}/api/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ queryOrUrl: '具身智能家庭机器人' })
        }).then((r) => r.json())
      )
    );
    assert.equal(analyzeZhidaCalls, 1);
    assert.equal(lastAnalyzeMessages.length, 1, 'analyzeTopic must send a single user message without system role');
    assert.equal(lastAnalyzeMessages[0].role, 'user');
    assert.match(lastAnalyzeMessages[0].content, /《知悟·ZhiOS》/);
    assert.doesNotMatch(lastAnalyzeMessages[0].content, /知验·ZhiLab/);
    assert.doesNotMatch(lastAnalyzeMessages[0].content, /https?:\/\//i);

    const t = burst[0].data;
    assert.equal(burst[0].state, 'success');
    assert.equal(burst[0].degraded, false);
    assert.equal(t.questionTitle, '直答定制：具身智能机器人三年内能否进入普通家庭？');
    assert.equal(t.camps[0].campTag, '供应链降本派');
    assert.equal(t.camps[1].campTag, '物理安全审慎派');
    assert.equal(t.counterfactualSpec.proLabel, '供应链降本派');
    assert.equal(t.counterfactualSpec.conLabel, '物理安全审慎派');
    assert.match(t.counterfactualSpec.rightCampLabel, /供应链降本派/);
    assert.match(t.counterfactualSpec.leftCampLabel, /物理安全审慎派/);
    assert.equal(t.betConfig.prompt, '1 秒盲押：三年内具身机器人真正走入普通家庭做家务的概率有多高？');
    assert.deepEqual(t.leverWeights, [25, -25, -16], 'Out-of-range weights (88, -75) must clamp strictly to [-25, 25]');
    assert.equal(t.counterfactualSpec.levers[0].weight, 0.5);
    assert.equal(t.counterfactualSpec.levers[1].weight, -0.5);
    assert.deepEqual(t.recallPoints, [
      '执行器降本与非结构化泛化能力',
      '居家物理碰撞安全零容忍边界',
      'BOM与维保总成本越过家庭支付阈值反转'
    ]);
    assert.equal(t.zhidaOneLinerSource, 'zhida_live');
    assert.ok(Array.from(t.zhidaOneLiner).length <= 60);
    assert.ok(Array.from(t.falsifyTarget.commentDraft).length <= 120);

    // b) Noisy/broken LLM JSON on 2nd distinct topic (consumes 2/2 daily analyze cap) -> never crashes, keeps search-grounded topic
    returnBrokenJson = true;
    const noisyRes = await fetch(`${srv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queryOrUrl: '低空经济eVTOL商业化' })
    }).then((r) => r.json());
    assert.equal(analyzeZhidaCalls, 2);
    assert.equal(noisyRes.state, 'success');
    assert.ok(noisyRes.data.questionTitle.length > 0);
    assert.equal(noisyRes.data.zhidaOneLinerSource, 'offline_rules');

    // c) 3rd distinct topic hits daily analyze hard cap (2/2) -> skips Zhida, returns search-grounded topic with degraded=true
    returnBrokenJson = false;
    const cappedAnalyze = await fetch(`${srv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queryOrUrl: '固态电池量产时间表' })
    }).then((r) => r.json());
    assert.equal(analyzeZhidaCalls, 2, 'Must NOT call Zhida once daily analyze cap is reached');
    assert.equal(cappedAnalyze.state, 'success');
    assert.equal(cappedAnalyze.degraded, true);
    assert.match(cappedAnalyze.banner, /今日深度拆解额度已达上限/);

    // d) Daily recall hard cap (2/2): first 2 calls use Zhida, 3rd call skips Zhida in 0ms with quotaProtected=true
    const customRecallBody = {
      cardId: t.id,
      questionTitle: t.questionTitle,
      requiredPoints: t.recallPoints,
      userRecall: '具身机器人进家庭需要执行器降本与非结构化泛化突破，同时受居家物理碰撞安全零容忍约束，BOM与维保总成本越过阈值就会反转。'
    };
    const r1 = await fetch(`${srv.baseUrl}/api/tutor/recall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(customRecallBody)
    }).then((r) => r.json());
    const r2 = await fetch(`${srv.baseUrl}/api/tutor/recall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(customRecallBody)
    }).then((r) => r.json());
    const r3 = await fetch(`${srv.baseUrl}/api/tutor/recall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(customRecallBody)
    }).then((r) => r.json());

    assert.equal(recallZhidaCalls, 2, '3rd recall must be blocked by daily recall hard cap');
    assert.equal(lastRecallMessages.length, 1, 'evaluateRecall must send a single user message without system role');
    assert.equal(lastRecallMessages[0].role, 'user');
    assert.equal(r1.evaluationSource, 'rules_plus_zhida');
    assert.equal(r2.evaluationSource, 'rules_plus_zhida');
    assert.equal(r3.evaluationSource, 'deterministic_rules');
    assert.equal(r3.quotaProtected, true);
    assert.equal(r3.grade, 'green');

    // e) Advance clock across UTC+8 natural midnight (+24h) -> both analyze & recall counters reset automatically!
    fakeNowMs += 24 * 3600_000;
    assert.equal(adapter.getDailyZhidaStats().analyzeUsed, 0);
    assert.equal(adapter.getDailyZhidaStats().recallUsed, 0);

    const nextDayRecall = await fetch(`${srv.baseUrl}/api/tutor/recall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(customRecallBody)
    }).then((r) => r.json());
    assert.equal(recallZhidaCalls, 3);
    assert.equal(nextDayRecall.evaluationSource, 'rules_plus_zhida');
  } finally {
    await srv.close();
    await up.close();
  }
});

test('9. Offline URL/unknown-topic honest guard (zero fabricated #ID cards) & Live /question/<qid>/answer/<aid> normalization', async () => {
  const answerUrl = 'https://www.zhihu.com/question/2017210364081754127/answer/2030967886945236533';
  const norm = normalizeZhihuQuestionUrl(answerUrl);
  assert.equal(norm.isQuestionUrl, true);
  assert.equal(norm.questionId, '2017210364081754127');
  assert.equal(norm.canonicalQuestionUrl, 'https://www.zhihu.com/question/2017210364081754127');

  // A) Offline mode: arbitrary Zhihu answer URL & unknown phrase MUST NOT fabricate #20172... or 结构支持派 cards
  const { app: offlineApp } = createZhiLabApp({ adapterOptions: { mode: 'offline' } });
  const offlineSrv = await listenEphemeral(http.createServer(offlineApp));

  try {
    const urlRes = await fetch(`${offlineSrv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queryOrUrl: answerUrl })
    }).then((r) => r.json());

    assert.equal(urlRes.state, 'empty');
    assert.equal(urlRes.degraded, true);
    assert.equal(urlRes.requiresLiveKey, true);
    assert.equal(urlRes.data, null);
    assert.equal(urlRes.sourceUrl, answerUrl);
    assert.match(urlRes.banner, /当前为离线体验模式.*暂无法联网抓取该知乎链接正文/);
    const serialized = JSON.stringify(urlRes);
    assert.doesNotMatch(serialized, /问题 #20172/);
    assert.doesNotMatch(serialized, /结构支持派/);
    assert.doesNotMatch(serialized, /边界审慎派/);

    const unknownPhraseRes = await fetch(`${offlineSrv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queryOrUrl: '火星温室种土豆到底划不划算' })
    }).then((r) => r.json());
    assert.equal(unknownPhraseRes.state, 'empty');
    assert.equal(unknownPhraseRes.requiresLiveKey, true);
    assert.equal(unknownPhraseRes.data, null);
    assert.doesNotMatch(JSON.stringify(unknownPhraseRes), /结构支持派|边界审慎派/);
  } finally {
    await offlineSrv.close();
  }

  // B) Live mode: normalizes /question/<qid>/answer/<aid> -> /question/<qid> for question_answers API & never passes raw URL into Zhida prompt
  let receivedQuestionUrlParam = '';
  let capturedUrlAnalyzeMessages = [];
  const mockLiveUpstream = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/api/v1/quota') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          Code: 0,
          Message: 'success',
          Data: [{ APIID: 'zhida_openai', APIName: '直答', TotalQuota: 100, TotalUsed: 2, RemainingQuota: 98 }]
        })
      );
      return;
    }
    if (u.pathname === '/api/v1/content/question_answers') {
      receivedQuestionUrlParam = u.searchParams.get('QuestionUrl') || '';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          Code: 0,
          Message: 'success',
          Data: {
            Items: [
              {
                ContentType: 'answer',
                ContentToken: '2030967886945236533',
                Url: answerUrl,
                Summary: '高赞实证认为长周期复合复利决定了技术迭代的真实收益边界。'
              },
              {
                ContentType: 'answer',
                ContentToken: '2030967886945236999',
                Url: 'https://www.zhihu.com/question/2017210364081754127/answer/2030967886945236999',
                Summary: '审慎观点指出短期执行摩擦与隐性转换成本往往抵消纸面收益。'
              }
            ]
          }
        })
      );
      return;
    }
    if (u.pathname === '/v1/chat/completions' && req.method === 'POST') {
      let rawBody = '';
      for await (const chunk of req) rawBody += chunk;
      const body = JSON.parse(rawBody);
      capturedUrlAnalyzeMessages = body.messages || [];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  questionTitle: '真实知乎问题：长期复利迭代与短期执行摩擦如何权衡？',
                  camp1Name: '长期复利护城河派',
                  camp1Claim: '复合复利决定长期技术收益边界。',
                  camp1Premise: '迭代周期足够长且反馈闭环清晰',
                  camp2Name: '执行摩擦冲击派',
                  camp2Claim: '短期执行摩擦与隐性成本常拖垮收益。',
                  camp2Premise: '落地转换成本高且容错空间小',
                  commentFallacy: '热评：不管前提直接二选一！',
                  lever1: '长期复合迭代复利斜率',
                  lever2: '短期执行转换成本强度',
                  lever3: '反馈闭环与试错容错裕度',
                  betPrompt: '1 秒盲押：在现实约束下长期复利派占优的概率大约多少？',
                  lever1Weight: 20,
                  lever2Weight: -19,
                  lever3Weight: 16,
                  recallPoint1: '长期复合迭代复利斜率',
                  recallPoint2: '短期执行转换成本强度',
                  recallPoint3: '试错容错裕度越过临界线的反转边界',
                  zhidaOneLiner: '长周期低摩擦时复利派成立，高转换成本且短视考核下审慎派占优。'
                })
              }
            }
          ]
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  const liveUp = await listenEphemeral(mockLiveUpstream);
  const liveClient = new ZhihuHttpClient({
    baseUrl: liveUp.baseUrl,
    accessSecret: 'live_url_norm_secret',
    timeoutMs: 2000
  });
  const { app: liveApp } = createZhiLabApp({ adapterOptions: { mode: 'live', httpClient: liveClient } });
  const liveSrv = await listenEphemeral(http.createServer(liveApp));

  try {
    const liveRes = await fetch(`${liveSrv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queryOrUrl: answerUrl })
    }).then((r) => r.json());

    assert.equal(receivedQuestionUrlParam, 'https://www.zhihu.com/question/2017210364081754127');
    assert.equal(capturedUrlAnalyzeMessages.length, 1, 'URL analyze must send single user message to Zhida');
    assert.equal(capturedUrlAnalyzeMessages[0].role, 'user');
    assert.doesNotMatch(
      capturedUrlAnalyzeMessages[0].content,
      /https?:\/\/|zhihu\.com/i,
      'Zhida prompt MUST NOT contain raw https:// or zhihu.com URL'
    );
    assert.equal(liveRes.state, 'success');
    assert.equal(liveRes.data.questionUrl, answerUrl, 'Original answer URL must be preserved for provenance link');
    assert.equal(liveRes.data.questionTitle, '真实知乎问题：长期复利迭代与短期执行摩擦如何权衡？');
    assert.equal(liveRes.data.camps[0].campTag, '长期复利护城河派');
    assert.equal(liveRes.data.camps[1].campTag, '执行摩擦冲击派');
    assert.equal(liveRes.data.counterfactualSpec.proLabel, '长期复利护城河派');
    assert.equal(liveRes.data.counterfactualSpec.conLabel, '执行摩擦冲击派');
    assert.equal(liveRes.data.zhidaOneLinerSource, 'zhida_live');
    assert.doesNotMatch(liveRes.data.questionTitle, /^https?:\/\//i);
    assert.doesNotMatch(liveRes.data.questionTitle, /问题 #20172/);
  } finally {
    await liveSrv.close();
    await liveUp.close();
  }
});

test('10. Provenance honesty: question_answers 0-upvote contract, ?? zero preservation, zhida_summary badge & zero fabricated counts', async () => {
  // A) Offline curated topics & dynamic offline topics: zero fabricated counts (5240/1860/1800) & explicit demo_sample provenance
  const { app: offlineApp } = createZhiLabApp({ adapterOptions: { mode: 'offline' } });
  const offlineSrv = await listenEphemeral(http.createServer(offlineApp));

  try {
    const topicsEnv = await fetch(`${offlineSrv.baseUrl}/api/topics`).then((r) => r.json());
    const allCurated = [...topicsEnv.data.evergreen, ...topicsEnv.data.extra];
    assert.equal(allCurated.length, 7);
    for (const t of allCurated) {
      assert.equal(t.isDemoSample, true, `Curated topic ${t.id} must be marked isDemoSample`);
      assert.equal(t.claimSource, 'demo_sample');
      assert.match(
        t.questionUrl,
        /^https:\/\/www\.zhihu\.com\/search\?type=content&q=/,
        `Curated topic ${t.id} must link to Zhihu search instead of unverified question ID`
      );
      assert.equal(t.commentFallacy.likes, 0);
      assert.equal(t.commentFallacy.source, 'demo_sample');
      for (const c of t.camps) {
        assert.equal(c.voteUpCount, 0, `Curated camp ${c.id} must not have fabricated voteUpCount`);
        assert.equal(c.commentCount, 0, `Curated camp ${c.id} must not have fabricated commentCount`);
        assert.equal(c.claimSource, 'demo_sample');
      }
    }

    const dynOffline = await fetch(`${offlineSrv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queryOrUrl: '新能源汽车价格战到底利好消费者吗' })
    }).then((r) => r.json());
    assert.equal(dynOffline.data.isDemoSample, true);
    assert.equal(dynOffline.data.claimSource, 'demo_sample');
    assert.equal(dynOffline.data.camps[0].voteUpCount, 0);
    assert.equal(dynOffline.data.camps[1].voteUpCount, 0);
    assert.equal(dynOffline.data.commentFallacy.likes, 0);
    const offlineJson = JSON.stringify({ topicsEnv, dynOffline });
    assert.doesNotMatch(offlineJson, /\b(5240|4390|1860|1800|368)\b/);
  } finally {
    await offlineSrv.close();
  }

  // B) Live question_answers path (omits VoteUpCount) + Zhida overwrite + zhihu_search real 0-upvote preservation
  let quotaRemaining = 80;
  let capturedPrompt = '';
  const qUrl = 'https://www.zhihu.com/question/6688991122';

  const mockUpstream = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/api/v1/quota') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          Code: 0,
          Message: 'success',
          Data: [{ APIID: 'zhida_openai', APIName: '直答', TotalQuota: 100, TotalUsed: 100 - quotaRemaining, RemainingQuota: quotaRemaining }]
        })
      );
      return;
    }
    if (u.pathname === '/api/v1/content/question_answers') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          Code: 0,
          Message: 'success',
          Data: {
            Items: [
              {
                ContentType: 'answer',
                ContentToken: 'tok_a1',
                Url: `${qUrl}/answer/501`,
                Summary: '回答一摘要：基础研究投入需要十年以上耐心资本周期。'
              },
              {
                ContentType: 'answer',
                ContentToken: 'tok_a2',
                Url: `${qUrl}/answer/502`,
                Summary: '回答二摘要：缺乏商业闭环考核容易导致资源低效空转。'
              }
            ]
          }
        })
      );
      return;
    }
    if (u.pathname === '/api/v1/content/zhihu_search') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          Code: 0,
          Message: 'success',
          Data: {
            HasMore: false,
            SearchHashId: 'zero_vote_search',
            Items: [
              {
                Title: '零赞真实回答测试题',
                ContentType: 'Answer',
                ContentID: 'z_1',
                ContentText: '这是一条真实 0 赞的知乎回答摘要。',
                Url: 'https://www.zhihu.com/question/777777/answer/888',
                CommentCount: 0,
                VoteUpCount: 0,
                AuthorName: '真实零赞答主',
                AuthorAvatar: '',
                AuthorBadge: '',
                AuthorBadgeText: '工程师',
                EditTime: 1763000000,
                AuthorityLevel: '3'
              }
            ]
          }
        })
      );
      return;
    }
    if (u.pathname === '/v1/chat/completions' && req.method === 'POST') {
      let rawBody = '';
      for await (const chunk of req) rawBody += chunk;
      const body = JSON.parse(rawBody);
      capturedPrompt = body.messages?.[0]?.content || '';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  questionTitle: '基础研究耐心资本与商业化考核如何平衡？',
                  camp1Name: '长周期耐心派',
                  camp1Claim: '「基础研究突破依赖十年周期容错与持续投入。」',
                  camp1Premise: '颠覆性技术早期无法用短期ROI衡量',
                  camp2Name: '里程碑约束派',
                  camp2Claim: '阶段性里程碑核验可防止经费空转。',
                  camp2Premise: '资源有限且缺乏外部淘汰机制易滋生低效',
                  commentFallacy: '热评：「要么完全不考核随便花，要么一年内必须盈利！」',
                  betPrompt: '1 秒盲押：长周期耐心资本模式占优的概率有多高？',
                  lever1: '底层技术长周期突破弹性',
                  lever2: '经费空转与逆向选择风险',
                  lever3: '阶段性同行评议透明度',
                  lever1Weight: 21,
                  lever2Weight: -19,
                  lever3Weight: 15,
                  recallPoint1: '底层技术长周期突破弹性',
                  recallPoint2: '经费空转与逆向选择风险',
                  recallPoint3: '里程碑透明度决定的反转边界',
                  zhidaOneLiner: '高透明同行评议下耐心资本占优，缺乏监督闭环时里程碑约束必不可少。'
                })
              }
            }
          ]
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  const liveUp = await listenEphemeral(mockUpstream);
  const liveClient = new ZhihuHttpClient({
    baseUrl: liveUp.baseUrl,
    accessSecret: 'honesty_unit_test_secret',
    timeoutMs: 2000
  });
  const { app: liveApp, adapter: liveAdapter } = createZhiLabApp({
    adapterOptions: { mode: 'live', httpClient: liveClient }
  });
  const liveSrv = await listenEphemeral(http.createServer(liveApp));

  try {
    // 1) question_answers URL path + Zhida summary overwrite
    const qRes = await fetch(`${liveSrv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queryOrUrl: qUrl })
    }).then((r) => r.json());

    assert.equal(qRes.state, 'success');
    assert.doesNotMatch(capturedPrompt, /评论区典型单边直觉误区原话/, 'Prompt must not ask LLM to fabricate verbatim user comments');
    const qt = qRes.data;
    assert.equal(qt.isDemoSample, false);
    assert.equal(qt.claimSource, 'zhida_summary');
    assert.equal(qt.camps[0].voteUpCount, 0, 'question_answers missing VoteUpCount must be 0, never 1800 or 5240');
    assert.equal(qt.camps[1].voteUpCount, 0, 'question_answers missing VoteUpCount must be 0, never 1500 or 4390');
    assert.equal(qt.camps[0].commentCount, 0);
    assert.equal(qt.camps[1].commentCount, 0);
    assert.equal(qt.camps[0].authorName, '知乎答主 #1', 'Neutral author fallback without 高赞');
    assert.equal(qt.camps[0].claimSource, 'zhida_summary');
    assert.equal(qt.camps[1].claimSource, 'zhida_summary');
    assert.equal(qt.camp1Author, '知乎答主 #1');
    assert.equal(qt.camp1SourceUrl, `${qUrl}/answer/501`);
    assert.equal(qt.camp2Author, '知乎答主 #2');
    assert.equal(qt.camp2SourceUrl, `${qUrl}/answer/502`);
    assert.doesNotMatch(qt.camps[0].coreClaim, /^[「“"]|[」”"]$/, 'AI summary claim must strip direct-quote marks');
    assert.equal(qt.commentFallacy.likes, 0, 'commentFallacy must carry 0 fabricated likes');
    assert.equal(qt.commentFallacy.source, 'zhida_summary');
    assert.doesNotMatch(qt.commentFallacy.quote, /^热评|[「」]/);

    // 2) zhihu_search path with real VoteUpCount: 0 when Zhida is skipped (soft quota < 10) -> ?? keeps 0 & answer_excerpt
    liveAdapter.cache.clear();
    quotaRemaining = 5;
    const zRes = await fetch(`${liveSrv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queryOrUrl: '零赞真实回答测试题' })
    }).then((r) => r.json());

    assert.equal(zRes.state, 'success');
    assert.equal(zRes.data.camps[0].authorName, '真实零赞答主');
    assert.equal(zRes.data.camps[0].voteUpCount, 0, 'Real 0 upvotes must remain 0 via ?? (never fallback to 5240)');
    assert.equal(zRes.data.camps[0].commentCount, 0);
    assert.equal(zRes.data.camps[0].claimSource, 'answer_excerpt');
  } finally {
    await liveSrv.close();
    await liveUp.close();
  }
});
