import type pg from 'pg';
import type { MailAdapter } from './adapters/mail/index.js';
import type { WorkerKeyProvider } from './adapters/keys/index.js';
import type { Clock } from './clock.js';

// worker のジョブのハンドラが受け取る依存（YGO-080・YGO-084）。worker の入口（src/worker.ts）がそろえて渡す。
// テストでは偽の時計・モックのメール・偽の鍵を渡す。
// - db はプールにする。ジョブが複数の表を 1 つのトランザクションで変えるのに connect() が要るため [assumed]。
// - keys は worker の鍵だけ（EMAIL_KEYRING。HMAC の鍵は持たない、security.md §6.1）。
export interface JobDeps {
  clock: Clock;
  db: pg.Pool;
  mail: MailAdapter;
  keys: WorkerKeyProvider;
  // PUBLIC_BASE_URL（environment.md §8.1）。J18 のリンクの起点。
  publicBaseUrl: string;
}

// 動かしているジョブの情報（pg-boss のジョブの行から）。J18 が再試行が尽きたかを判断するのに使う [assumed]。
export interface JobMeta {
  id: string;
  name: string;
  retryCount: number;
  retryLimit: number;
}

export type JobHandler<P> = (payload: P, deps: JobDeps, job: JobMeta) => Promise<void>;
