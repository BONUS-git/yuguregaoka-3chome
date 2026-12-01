// ジョブを積む口（YGO-081、async.md §1 の 2・§5）。呼び出し側のトランザクション（DB の接続）を受け取り、
// その接続の中でジョブの行を入れる。登録の行とジョブが同じトランザクションで入り、巻き戻れば両方とも残らない。
// トランザクションを開く・閉じるのは呼び出し側。ジョブを取り出して動かすのは src/jobs/runner.ts。
import { M1_QUEUES, type M1QueueName } from './queues.js';

// pg.Client と pg.PoolClient がそのまま渡せる形。
export interface TxClient {
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
}

export type MailTokenKind = 'email_verification' | 'password_reset' | 'email_change' | 'email_change_notice';

// J18 の中身（async.md §4 J18 の入力）。ID だけで、トークンとメールアドレスは含めない（security.md §2.5）。
export type MailSendPayload =
  | { kind: MailTokenKind; auth_token_id: string }
  | { kind: 'registration_attempt_notice'; resident_id: string };

// J14 の date は JST の日付（YYYY-MM-DD）で、singletonKey にだけ使う。呼び出し側が jstDateOf で作る [assumed]。
export type JobRequest =
  | { name: 'mail.send'; data: MailSendPayload }
  | { name: 'retention.purge'; date: string };

// 形の外の要求。メッセージには項目の名前だけを書き、値は書かない（security.md §2.5）。
export class JobPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JobPayloadError';
  }
}

// pg-boss の send のうち、ここで使う形だけ（PgBoss がそのまま渡せる）。
export interface JobSender {
  send(name: string, data: object, options: object): Promise<string | null>;
}

export type Enqueue = (tx: TxClient, job: JobRequest) => Promise<string | null>;

const TOKEN_KINDS: readonly string[] = ['email_verification', 'password_reset', 'email_change', 'email_change_notice'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function assertKeys(o: Record<string, unknown>, keys: readonly string[], where: string): void {
  const got = Object.keys(o).sort();
  const want = [...keys].sort();
  if (got.length !== want.length || got.some((k, i) => k !== want[i])) {
    throw new JobPayloadError(`${where} の項目は ${want.join('・')} だけにする`);
  }
}

function isValidDate(s: string): boolean {
  if (!DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// 形を確かめ、積む名前・中身・singletonKey を返す（async.md §5 の singletonKey の列）。
function prepare(job: unknown): { name: M1QueueName; data: object; singletonKey: string } {
  if (!isRecord(job) || typeof job.name !== 'string' || !Object.hasOwn(M1_QUEUES, job.name)) {
    throw new JobPayloadError('name が M1 のキュー（retention.purge・mail.send）でない');
  }
  if (job.name === 'retention.purge') {
    assertKeys(job, ['name', 'date'], 'retention.purge');
    if (typeof job.date !== 'string' || !isValidDate(job.date)) {
      throw new JobPayloadError('retention.purge の date が YYYY-MM-DD の日付でない');
    }
    return { name: 'retention.purge', data: {}, singletonKey: `retention.purge:${job.date}` };
  }
  assertKeys(job, ['name', 'data'], 'mail.send');
  const data = job.data;
  if (!isRecord(data) || typeof data.kind !== 'string') {
    throw new JobPayloadError('mail.send の data に kind がない');
  }
  const kind = data.kind;
  const idKey =
    kind === 'registration_attempt_notice' ? 'resident_id' : TOKEN_KINDS.includes(kind) ? 'auth_token_id' : null;
  if (idKey === null) {
    throw new JobPayloadError('mail.send の kind が決まった 5 つの種類でない');
  }
  assertKeys(data, ['kind', idKey], 'mail.send の data');
  const id = data[idKey];
  if (typeof id !== 'string' || !UUID.test(id)) {
    throw new JobPayloadError(`mail.send の ${idKey} が UUID の形でない`);
  }
  return { name: 'mail.send', data: { kind, [idKey]: id }, singletonKey: `mail.send:${kind}:${id}` };
}

// 積む口を作る。boss は PgBoss（start() は要らない。send は渡した接続だけを使う）。
// 返す値はジョブの ID。同じ singletonKey のジョブが同じ状態で待っていて積まなかったときは null（誤りではない）。
// pg-boss はない名前のキューにも null を返すので、名前は prepare で先に確かめる。
export function createEnqueue(boss: JobSender): Enqueue {
  return async (tx, job) => {
    const { name, data, singletonKey } = prepare(job);
    // policy はキューの設定で、ジョブの設定ではないので send に渡さない。
    const { policy: _policy, ...settings } = M1_QUEUES[name];
    return boss.send(name, data, {
      ...settings,
      singletonKey,
      db: { executeSql: (text: string, values?: unknown[]) => tx.query(text, values) },
    });
  };
}
