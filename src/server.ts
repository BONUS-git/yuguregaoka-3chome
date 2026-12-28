// web の入口（YGO-231、ADR-0100、environment.md §3.2）。設定（YGO-082）を読み、pg-boss のスキーマとキューを入れ
// （gaps.md G-088）、DB のプール・KeyProvider・流量の制限・ジョブを積む口をそろえて buildApp でアプリを組み立てる。
// 設定が誤りなら、どの接続も開かずに ConfigError で止まる。
// ファイルを直に動かしたとき（environment.md §3.2 の web の起動のコマンド）だけ 127.0.0.1:3000 で待ち受け、SIGINT・SIGTERM で閉じる [assumed]。
// 信じるプロキシは TRUST_PROXY（IP・CIDR の一覧、既定は信じない）で選び buildApp に渡す（ADR-0124）。本番の値はデプロイの側で入れる。
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import PgBoss from 'pg-boss';
import { createWebKeyProvider } from './adapters/keys/index.js';
import { buildApp } from './app.js';
import { clockFromOffset, type Clock } from './clock.js';
import { loadWebConfig, type Env } from './config.js';
import { createEnqueue } from './jobs/enqueue.js';
import { installQueues } from './jobs/install.js';
import { createRateLimiter } from './rate-limit/limiter.js';

export const WEB_HOST = '127.0.0.1';
export const WEB_PORT = 3000;

export interface WebOptions {
  env?: Env;
  clock?: Clock;
}

export interface Web {
  app: FastifyInstance;
  close(): Promise<void>;
}

export async function startWeb(options: WebOptions = {}): Promise<Web> {
  // 設定が誤りなら、どの接続も開かずに ConfigError で止まる。
  const config = loadWebConfig(options.env ?? process.env);
  await installQueues(config.databaseUrl);

  const clock = options.clock ?? clockFromOffset(config.clockOffsetSeconds);
  const db = new pg.Pool({ connectionString: config.databaseUrl });
  const keys = createWebKeyProvider(config);
  // start() はしない。send は渡した接続だけを使うので、pg-boss 自身の接続は開かない。
  const boss = new PgBoss({ connectionString: config.databaseUrl, migrate: false, supervise: false, schedule: false });
  const enqueue = createEnqueue(boss);
  const rateLimiter = createRateLimiter({ db, clock, hmacKey: config.rateLimitHmacKey });
  const app = buildApp({
    clock,
    db,
    keys,
    rateLimiter,
    enqueue,
    resetTokenSigningKey: config.resetTokenSigningKey,
    trustProxy: config.trustProxy,
  });
  try {
    await app.ready();
  } catch (e) {
    await db.end().catch(() => undefined);
    throw e;
  }
  let closing: Promise<void> | undefined;
  return {
    app,
    close() {
      closing ??= (async () => {
        await app.close();
        await db.end();
      })();
      return closing;
    },
  };
}

// ファイルを直に動かしたときだけ起動する（import しただけでは待ち受けない）。
function isMain(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  try {
    const web = await startWeb();
    const shutdown = (): void => {
      web.close().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    await web.app.listen({ host: WEB_HOST, port: WEB_PORT });
  } catch (e) {
    // 例外のメッセージには接続の文字列などが入りうるので、名前だけを書く（security.md §2.5）。ConfigError の本文は秘密を含まない。
    console.error(`web: 起動できない ${e instanceof Error ? e.name : 'Error'}`);
    if (e instanceof Error && e.name === 'ConfigError') console.error(e.message);
    process.exit(1);
  }
}
