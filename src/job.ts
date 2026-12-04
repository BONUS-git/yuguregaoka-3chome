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

// ハンドラが返すジョブの出力（pg-boss の complete の出力に書く）。中身は数だけで、ID・値・宛先は入れない [assumed]
// （出力はジョブの履歴の集計にし、個々の行を指すものはログの行に書く。async.md §4 J14）。何も返さなければ出力は書かない。
export type JobOutput = Readonly<Record<string, number>>;

export type JobHandler<P> = (payload: P, deps: JobDeps, job: JobMeta) => Promise<void | JobOutput>;
