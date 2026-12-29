import Fastify, { type FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { WebKeyProvider } from './adapters/keys/index.js';
import { type Clock, systemClock } from './clock.js';
import { applyCookieCsrfGuard } from './http/cookie-csrf.js';
import { sendInternal, sendValidationFailed } from './http/errors.js';
import type { Enqueue } from './jobs/enqueue.js';
import type { RateLimiter } from './rate-limit/limiter.js';
import { registerAddressRoutes } from './routes/addresses.js';
import { registerAuthRequestRoutes } from './routes/auth-requests.js';
import { registerEmailVerificationRoutes } from './routes/email-verifications.js';
import { registerMapBaseRoute } from './routes/map-base.js';
import { registerMeRoutes } from './routes/me.js';
import { registerPasswordResetRoutes } from './routes/password-resets.js';
import { registerProfileRoutes } from './routes/profiles.js';
import { registerRegistrationRoutes } from './routes/registrations.js';
import { registerSessionRoutes } from './routes/sessions.js';

declare module 'fastify' {
  interface FastifyInstance {
    clock: Clock;
  }
}

export interface AppDeps {
  // 経路が今の時刻を読む時計（YGO-080）。省くと実時間の時計。テストでは偽の時計を渡す。
  clock?: Clock;
  // DB の接続のプール（DATABASE_URL から作る）。省くと、DB を使う経路は 500 `internal` を返す。
  db?: pg.Pool;
  // KeyProvider（YGO-085）。省くと、鍵を使う経路は 500 `internal` を返す。
  keys?: WebKeyProvider;
  // 流量の制限（YGO-093）。省くと、制限をつないだ経路は 500 `internal` を返す。
  rateLimiter?: RateLimiter;
  // ジョブを積む口（YGO-081）。省くと、ジョブを積む経路は 500 `internal` を返す。
  enqueue?: Enqueue;
  // config.resetTokenSigningKey（RESET_TOKEN_SIGNING_KEY）。省くと、トークンを作る経路は 500 `internal` を返す。
  resetTokenSigningKey?: string;
  // 信じるプロキシの IP・CIDR（config.trustProxy、ADR-0124）。省く・空なら X-Forwarded-For を信じず、接続の相手の IP を使う。
  trustProxy?: readonly string[];
}

// web のアプリを組み立てる（ADR-0115）。経路は M1 の FR のチケットで 1 つずつ足す。
// 経路は時刻を request.server.clock.now() で読む（Date.now() を直に呼ばない）。
// テストは listen せず、inject と printRoutes で確かめる（ポートを開かない）。
// 経路は依存の有無によらず常に登録する（ルートの一覧が依存で変わらない）。
export function buildApp(deps: AppDeps = {}): FastifyInstance {
  // maxParamLength: Fastify の既定（100）を超える経路の引数は経路に当たらず、別の本文の 404 になる。
  // `GET /profiles/{address}` の長い住所も認証（401）のあと NOT_FOUND_BODY の 404 にするため、Node の要求の頭の
  // 大きさの既定の上限（16 KiB）より大きくして、どの長さの住所も経路に当てる（YGO-110）[assumed]。
  const trustProxy = deps.trustProxy !== undefined && deps.trustProxy.length > 0 ? [...deps.trustProxy] : false;
  const app = Fastify({ logger: false, trustProxy, routerOptions: { maxParamLength: 65536 } });
  app.decorate('clock', deps.clock ?? systemClock);

  // 本文の解釈の失敗など、Fastify が返す 4xx は 400 `validation_failed`、それ以外は 500 `internal`（api.md §5）[assumed]。
  app.setErrorHandler((error: { statusCode?: number }, _request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) return sendValidationFailed(reply);
    return sendInternal(reply);
  });

  // Cookie だけの状態を変える要求の Origin・独自ヘッダの検査（YGO-224、ADR-0123）。経路の登録より前に置く。
  app.addHook('onRoute', applyCookieCsrfGuard);

  // 地図の土台の画像（C1 の静的なファイル、/api/v1/ の外。依存を持たない。YGO-118）。
  registerMapBaseRoute(app);
  registerAddressRoutes(app, { db: deps.db, rateLimiter: deps.rateLimiter });
  registerRegistrationRoutes(app, {
    db: deps.db,
    keys: deps.keys,
    rateLimiter: deps.rateLimiter,
    enqueue: deps.enqueue,
    resetTokenSigningKey: deps.resetTokenSigningKey,
  });
  registerSessionRoutes(app, { db: deps.db, keys: deps.keys, rateLimiter: deps.rateLimiter });
  registerMeRoutes(app, {
    db: deps.db,
    keys: deps.keys,
    rateLimiter: deps.rateLimiter,
    enqueue: deps.enqueue,
    resetTokenSigningKey: deps.resetTokenSigningKey,
  });
  registerProfileRoutes(app, { db: deps.db, rateLimiter: deps.rateLimiter });
  registerEmailVerificationRoutes(app, {
    db: deps.db,
    keys: deps.keys,
    rateLimiter: deps.rateLimiter,
    enqueue: deps.enqueue,
    resetTokenSigningKey: deps.resetTokenSigningKey,
  });
  registerAuthRequestRoutes(app, {
    db: deps.db,
    keys: deps.keys,
    rateLimiter: deps.rateLimiter,
    enqueue: deps.enqueue,
    resetTokenSigningKey: deps.resetTokenSigningKey,
  });
  registerPasswordResetRoutes(app, {
    db: deps.db,
    rateLimiter: deps.rateLimiter,
    resetTokenSigningKey: deps.resetTokenSigningKey,
  });
  return app;
}
