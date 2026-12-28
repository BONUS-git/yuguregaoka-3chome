// 起動のときに pg-boss のスキーマ（pgboss）と M1 のキューを入れる（YGO-231、gaps.md G-088、async.md §5）。
// web と worker の入口が、設定を読んだあと、ほかの接続を開く前に呼ぶ。何度呼んでも、同時に呼んでも失敗しない。
// scripts/queue-install.mjs（check.sh の 5 の段がひな型の DB に入れる）と同じ手順で、キューはないときだけ作る
// （あるキューの設定は変えない）[assumed]。
import pg from 'pg';
import PgBoss from 'pg-boss';
import { M1_QUEUES, QUEUE_SCHEMA } from './queues.js';

// メッセージに元の例外のメッセージ・接続の文字列・DB の名前は入れない（security.md §2.5）。元の例外の name だけを持つ。
export class QueueInstallError extends Error {
  readonly causeName: string;
  constructor(causeName: string) {
    super(`pg-boss のスキーマとキューを入れられない（${causeName}）`);
    this.name = 'QueueInstallError';
    this.causeName = causeName;
  }
}

function nameOf(e: unknown): string {
  return e instanceof Error ? e.name : 'Error';
}

// 同時に起動した web と worker が、スキーマの作成で競わないための鍵（接続を閉じると外れる）。値に意味はない [assumed]。
const INSTALL_LOCK_KEY = 231088;

export async function installQueues(databaseUrl: string): Promise<void> {
  const lock = new pg.Client({ connectionString: databaseUrl });
  lock.on('error', () => undefined);
  try {
    await lock.connect();
    await lock.query('SELECT pg_advisory_lock($1::bigint)', [INSTALL_LOCK_KEY]);
    await install(databaseUrl);
  } catch (e) {
    throw e instanceof QueueInstallError ? e : new QueueInstallError(nameOf(e));
  } finally {
    await lock.end().catch(() => undefined);
  }
}

async function install(databaseUrl: string): Promise<void> {
  const boss = new PgBoss({
    connectionString: databaseUrl,
    schema: QUEUE_SCHEMA,
    migrate: true,
    supervise: false,
    schedule: false,
    max: 1,
  });
  boss.on('error', (e) => console.error(`pg-boss の誤り ${e.name}`));
  try {
    await boss.start();
    for (const [name, settings] of Object.entries(M1_QUEUES)) {
      if (await boss.getQueue(name)) continue;
      try {
        await boss.createQueue(name, { name, ...settings });
      } catch (e) {
        // 同時に起動した相手が先に作ったときは成功とする。
        if (!(await boss.getQueue(name))) throw e;
      }
    }
  } catch (e) {
    throw new QueueInstallError(nameOf(e));
  } finally {
    await boss.stop({ graceful: false }).catch(() => undefined);
  }
}
