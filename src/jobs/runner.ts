// ジョブを取って動かす口（YGO-084、async.md §5「M1 の worker のジョブの実行」）。
// worker の入口（src/worker.ts）とテストが同じ道を通る。キューから 1 件取り、名前で登録したハンドラに
// 中身・依存（JobDeps）・ジョブの情報（JobMeta）を渡して待ち、成功なら complete、投げたら fail にする。
// 成功のときハンドラが数の出力（JobOutput）を返せば complete の出力に書く。失敗のときの出力には例外の名前だけを書き、メッセージ・宛先・トークンは書かない（security.md §2.5）。
import type { JobDeps, JobHandler, JobMeta } from '../job.js';
import type { MailSendPayload } from './enqueue.js';
import { M1_QUEUES, type M1QueueName } from './queues.js';

// キューの名前ごとのハンドラの中身。J14 の data は {}（日付は singletonKey にだけ使う、async.md §5）。
export interface JobPayloads {
  'retention.purge': Record<string, never>;
  'mail.send': MailSendPayload;
}

// M1 のキュー名ごとに任意で 1 つ。中身は src/jobs/handlers/ の M1_HANDLERS（J14 は YGO-092、J18 は YGO-096）。
export type JobHandlers = { [N in M1QueueName]?: JobHandler<JobPayloads[N]> };

// pg-boss のジョブの行のうち、ここで読むもの（includeMetadata のときの JobWithMetadata）。
export interface FetchedJob {
  id: string;
  name: string;
  data: unknown;
  retryCount: number;
  retryLimit: number;
}

// pg-boss のうち、ここで使う形だけ（PgBoss がそのまま渡せる）。
export interface JobQueue {
  fetch(name: string, options: { batchSize: number; includeMetadata: true }): Promise<FetchedJob[]>;
  complete(name: string, id: string, data?: object): Promise<void>;
  fail(name: string, id: string, data: object): Promise<void>;
}

// 登録の誤り・M1 の外の名前。メッセージには名前だけを書く。
export class JobRunnerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JobRunnerError';
  }
}

// 1 回の runOnce の結果。キューが空なら null。
export interface RunResult {
  id: string;
  name: M1QueueName;
  ok: boolean;
}

export interface JobRunner {
  runOnce(name: M1QueueName): Promise<RunResult | null>;
  // 登録した名前ごとに、キューが空になるまで 1 件ずつ動かす。1 回の呼び出しで最大 DRAIN_LIMIT 件。
  drain(): Promise<RunResult[]>;
}

// 1 回の drain で動かす件数の上限 [assumed]（async.md §5）。
export const DRAIN_LIMIT = 100;

function isQueueName(name: unknown): name is M1QueueName {
  return typeof name === 'string' && Object.hasOwn(M1_QUEUES, name);
}

export function createJobRunner(input: { queue: JobQueue; handlers: JobHandlers; deps: JobDeps }): JobRunner {
  const { queue, deps } = input;
  const handlers = new Map<M1QueueName, JobHandler<never>>();
  for (const [name, handler] of Object.entries(input.handlers)) {
    if (!isQueueName(name)) {
      throw new JobRunnerError(`ハンドラの名前 ${name} は M1 のキュー（retention.purge・mail.send）でない`);
    }
    if (typeof handler !== 'function') {
      throw new JobRunnerError(`${name} のハンドラが関数でない`);
    }
    handlers.set(name, handler as JobHandler<never>);
  }

  const runOnce = async (name: M1QueueName): Promise<RunResult | null> => {
    if (!isQueueName(name)) {
      throw new JobRunnerError('名前が M1 のキュー（retention.purge・mail.send）でない');
    }
    const handler = handlers.get(name);
    if (handler === undefined) {
      // 取ってから断るとジョブが active のまま残るので、取る前に断る。
      throw new JobRunnerError(`${name} のハンドラが登録されていない`);
    }
    const [job] = await queue.fetch(name, { batchSize: 1, includeMetadata: true });
    if (job === undefined) return null;
    const meta: JobMeta = { id: job.id, name: job.name, retryCount: job.retryCount, retryLimit: job.retryLimit };
    let output: Awaited<ReturnType<JobHandler<unknown>>>;
    try {
      output = await (handler as JobHandler<unknown>)(job.data, deps, meta);
    } catch (e) {
      const errorName = e instanceof Error ? e.name : 'Error';
      await queue.fail(name, job.id, { error: errorName });
      return { id: job.id, name, ok: false };
    }
    if (output === undefined) {
      await queue.complete(name, job.id);
    } else {
      await queue.complete(name, job.id, output);
    }
    return { id: job.id, name, ok: true };
  };

  const drain = async (): Promise<RunResult[]> => {
    const results: RunResult[] = [];
    for (const name of handlers.keys()) {
      while (results.length < DRAIN_LIMIT) {
        const r = await runOnce(name);
        if (r === null) break;
        results.push(r);
      }
    }
    return results;
  };

  return { runOnce, drain };
}
