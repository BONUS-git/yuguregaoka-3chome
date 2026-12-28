// worker の入口（YGO-084、ADR-0100・async.md §5「M1 の worker のジョブの実行」）。
// 設定（YGO-082）を読み、DB のプール・メールのアダプタ（YGO-083）・KeyProvider（YGO-085）・時計（YGO-080）・
// PUBLIC_BASE_URL（J18 のリンクの起点）をそろえ、キュー（YGO-081）から取ったジョブを名前で登録したハンドラに渡して動かす。待ち受けはしない。
// 起動のたびに、設定を読んだあと、ほかの接続を開く前に pg-boss のスキーマとキューを入れる（YGO-231、gaps.md G-088）。
// ファイルを直に動かしたとき（environment.md §3.2 の worker の起動のコマンド）だけ、M1_HANDLERS で start() し、SIGINT・SIGTERM で stop() する。
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import PgBoss from 'pg-boss';
import { createWorkerKeyProvider } from './adapters/keys/index.js';
import { createMailAdapter } from './adapters/mail/index.js';
import { clockFromOffset, type Clock } from './clock.js';
import { loadWorkerConfig, type Env, type WorkerConfig } from './config.js';
import type { JobDeps } from './job.js';
import { createJobRunner, type JobHandlers, type JobQueue, type JobRunner } from './jobs/runner.js';
import { M1_HANDLERS } from './jobs/handlers/index.js';
import { installQueues } from './jobs/install.js';
import { QUEUE_SCHEMA } from './jobs/queues.js';

// start() のループの既定の間隔 [assumed]（async.md §5）。
export const DEFAULT_POLL_INTERVAL_MS = 2000;

export interface WorkerOptions {
  env?: Env;
  handlers: JobHandlers;
  clock?: Clock;
  // pg-boss の保守（期限切れの処理など）。本番は true。テストは false にできる [assumed]。
  supervise?: boolean;
  pollIntervalMs?: number;
}

export interface Worker extends JobRunner {
  readonly config: WorkerConfig;
  readonly deps: JobDeps;
  // pollIntervalMs ごとに drain を動かす。2 回目以降の呼び出しは何もしない。
  start(): void;
  // ループを止め、動いている drain を待ってから pg-boss とプールを閉じる。何度呼んでも同じ。
  stop(): Promise<void>;
}

export async function buildWorker(options: WorkerOptions): Promise<Worker> {
  // 設定が足りなければ、どの接続も開かずに ConfigError で止まる。
  const config = loadWorkerConfig(options.env ?? process.env);
  await installQueues(config.databaseUrl);
  const mail = createMailAdapter(config.mailAdapter);
  const keys = createWorkerKeyProvider(config);
  const clock = options.clock ?? clockFromOffset(config.clockOffsetSeconds);
  const db = new pg.Pool({ connectionString: config.databaseUrl });

  const boss = new PgBoss({
    connectionString: config.databaseUrl,
    schema: QUEUE_SCHEMA,
    migrate: false,
    schedule: false,
    supervise: options.supervise ?? true,
  });
  // 例外のメッセージには接続の文字列などが入りうるので、名前だけを書く（security.md §2.5）。
  boss.on('error', (e) => console.error(`worker: pg-boss の誤り ${e.name}`));
  try {
    await boss.start();
  } catch (e) {
    await db.end().catch(() => undefined);
    throw e;
  }

  const deps: JobDeps = { clock, db, mail, keys, publicBaseUrl: config.publicBaseUrl };
  const runner = createJobRunner({ queue: boss as unknown as JobQueue, handlers: options.handlers, deps });
  const interval = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;

  let timer: NodeJS.Timeout | undefined;
  let running: Promise<unknown> | undefined;
  let started = false;
  let stopping: Promise<void> | undefined;

  const tick = (): void => {
    timer = undefined;
    if (stopping) return;
    running = runner
      .drain()
      .catch((e: unknown) => console.error(`worker: ジョブの実行の誤り ${e instanceof Error ? e.name : 'Error'}`))
      .finally(() => {
        running = undefined;
        if (!stopping) timer = setTimeout(tick, interval);
      });
  };

  return {
    config,
    deps,
    runOnce: runner.runOnce,
    drain: runner.drain,
    start() {
      if (started || stopping) return;
      started = true;
      timer = setTimeout(tick, 0);
    },
    stop() {
      stopping ??= (async () => {
        if (timer !== undefined) clearTimeout(timer);
        timer = undefined;
        if (running) await running;
        await boss.stop({ graceful: false });
        await db.end();
      })();
      return stopping;
    },
  };
}

// ファイルを直に動かしたときだけ起動する（import しただけでは何も開かない）。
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
    const worker = await buildWorker({ handlers: M1_HANDLERS });
    const shutdown = (): void => {
      worker.stop().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    worker.start();
  } catch (e) {
    // 例外のメッセージには接続の文字列などが入りうるので、名前だけを書く（security.md §2.5）。ConfigError の本文は秘密を含まない。
    console.error(`worker: 起動できない ${e instanceof Error ? e.name : 'Error'}`);
    if (e instanceof Error && e.name === 'ConfigError') console.error(e.message);
    process.exit(1);
  }
}
