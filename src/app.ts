import Fastify, { type FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { WebKeyProvider } from './adapters/keys/index.js';
import { type Clock, systemClock } from './clock.js';
import { sendInternal, sendValidationFailed } from './http/errors.js';
import { registerAddressRoutes } from './routes/addresses.js';
import { registerRegistrationRoutes } from './routes/registrations.js';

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
}

// web のアプリを組み立てる（ADR-0009）。経路は M1 の FR のチケットで 1 つずつ足す。
// 経路は時刻を request.server.clock.now() で読む（Date.now() を直に呼ばない）。
// テストは listen せず、inject と printRoutes で確かめる（ポートを開かない）。
// 経路は依存の有無によらず常に登録する（ルートの一覧が依存で変わらない）。
export function buildApp(deps: AppDeps = {}): FastifyInstance {
  const app = Fastify({ logger: false });
  app.decorate('clock', deps.clock ?? systemClock);

  // 本文の解釈の失敗など、Fastify が返す 4xx は 400 `validation_failed`、それ以外は 500 `internal`（api.md §5）[assumed]。
  app.setErrorHandler((error: { statusCode?: number }, _request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) return sendValidationFailed(reply);
    return sendInternal(reply);
  });

  registerAddressRoutes(app, { db: deps.db });
  registerRegistrationRoutes(app, { db: deps.db, keys: deps.keys });
  return app;
}
