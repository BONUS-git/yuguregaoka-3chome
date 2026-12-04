import { randomBytes } from 'node:crypto';
import PgBoss from 'pg-boss';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { FAKE_KEY_PREFIX, createWorkerKeyProvider } from '../src/adapters/keys/index.js';
import { MockMailAdapter } from '../src/adapters/mail/index.js';
import { type Clock, jstDateOf } from '../src/clock.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import type { JobDeps } from '../src/job.js';
import { createEnqueue, type Enqueue } from '../src/jobs/enqueue.js';
import { M1_HANDLERS } from '../src/jobs/handlers/index.js';
import { createJobRunner, type JobQueue, type JobRunner } from '../src/jobs/runner.js';
import { TEST_START, type TestApp, buildTestApp, postRegistration, registrationBody } from './helpers/app.js';
import { countAllPublicTables, residentAt } from './helpers/registrations.js';

// TC-032（FR-092、ジョブ）: J14 `retention.purge` が `window_start < 時計の時刻 − 1 日` の rate_limit_buckets の行と
// `expires_at < 時計の時刻` の auth_tokens の行を消し、ほかの行を残す（YGO-125、async.md §4 J14、ADR-0102 の D4・D6、
// ADR-0091 の D14）。あわせて確かめる守り:
// - 時刻はジョブの始めに時計から 1 回だけ読み、DB の now() を使わない（ADR-0112）。時計を DB の実時間から遠い過去にする。
// - 1 行を消せなくても全体を止めない（YGO-142 と同じ考え方）。ジョブは completed で、飛ばした行ごとにログの行を 1 行書き、
//   次の回に消える。消せない行はテストの中の BEFORE DELETE のトリガで作る。
// - もう一度動かしても何も変わらない。1,000 件を超える行もすべて消える。
// 積む口と実行の口は本物、時計は偽物。値は偽物（example.com・FAKE の接頭辞のハッシュ・偽の鍵）。

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// DB の実時間から遠い過去の、偽の時計の時刻。DB の now() で比べると、ここで残すはずの行も消える。
const PAST = new Date('2001-03-01T00:00:00Z');
const past = (ms: number): Date => new Date(PAST.getTime() + ms);

let t: TestApp;
let boss: PgBoss;
let enqueue: Enqueue;
let runner: JobRunner;
let residentId: string;
const clockCalls = { count: 0 };

beforeAll(async () => {
  t = await buildTestApp();
  boss = new PgBoss({ connectionString: process.env.DATABASE_URL, migrate: false, supervise: false, schedule: false });
  await boss.start();
  enqueue = createEnqueue(boss);
  // ジョブが時計を何回読むかを数える。
  const countingClock: Clock = {
    now: () => {
      clockCalls.count += 1;
      return t.clock.now();
    },
  };
  const deps: JobDeps = {
    clock: countingClock,
    db: t.db,
    mail: new MockMailAdapter(),
    keys: createWorkerKeyProvider({ emailKeyring: `${FAKE_KEY_PREFIX}:email:1`, emailKeyCurrentVersion: 1 }),
    publicBaseUrl: 'https://town.example.invalid',
  };
  runner = createJobRunner({ queue: boss as unknown as JobQueue, handlers: M1_HANDLERS, deps });

  // auth_tokens の行が指す住民。確認を済ませておき、J14 の登録の掃除の対象にしない。
  t.clock.set(TEST_START);
  const address = ADDRESS_POOL[6201]!;
  expect((await postRegistration(t, registrationBody(address))).statusCode).toBe(201);
  residentId = (await residentAt(t.db, address))!;
  await t.db.query('UPDATE credentials SET email_verified_at = created_at WHERE resident_id = $1', [residentId]);
});

afterAll(async () => {
  await boss.stop({ graceful: false });
  await t.close();
});

let logged: string[];

beforeEach(async () => {
  await t.db.query('DELETE FROM pgboss.job');
  await t.db.query('DELETE FROM rate_limit_buckets');
  await t.db.query('DELETE FROM auth_tokens');
  t.clock.set(PAST);
  logged = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    logged.push(args.map(String).join(' '));
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await t.db.query('DROP TRIGGER IF EXISTS ygo125_block ON auth_tokens');
  await t.db.query('DROP TRIGGER IF EXISTS ygo125_block ON rate_limit_buckets');
  await t.db.query('DROP FUNCTION IF EXISTS ygo125_block_delete()');
  await t.db.query('DROP FUNCTION IF EXISTS ygo125_block_delete_bucket()');
});

const skipLines = (): string[] => logged.filter((l) => l.includes('alert=retention_purge_skipped'));

/** 偽の key（32 バイト）の rate_limit_buckets の行を入れ、key を返す。 */
async function bucket(windowStart: Date, count = 1): Promise<Buffer> {
  const key = randomBytes(32);
  await t.db.query('INSERT INTO rate_limit_buckets (key, window_start, count, updated_at) VALUES ($1, $2, $3, $2)', [
    key,
    windowStart,
    count,
  ]);
  return key;
}

/** 偽のハッシュの auth_tokens の行を入れ、ID を返す。 */
async function token(expiresAt: Date, usedAt: Date | null = null): Promise<string> {
  const r = await t.db.query<{ id: string }>(
    `INSERT INTO auth_tokens (token_hash, resident_id, purpose, created_at, expires_at, used_at)
     VALUES ($1, $2, 'password_reset', $3, $4, $5) RETURNING id`,
    [Buffer.concat([Buffer.from('FAKE-ygo125-'), randomBytes(20)]), residentId, new Date(expiresAt.getTime() - HOUR), expiresAt, usedAt],
  );
  return r.rows[0]!.id;
}

async function bucketKeys(): Promise<string[]> {
  const r = await t.db.query<{ key: Buffer }>('SELECT key FROM rate_limit_buckets ORDER BY key');
  return r.rows.map((x) => x.key.toString('hex')).sort();
}

async function tokenIds(): Promise<string[]> {
  const r = await t.db.query<{ id: string }>('SELECT id FROM auth_tokens');
  return r.rows.map((x) => x.id).sort();
}

async function runJ14(): Promise<{ state: string; output: Record<string, number> }> {
  const id = await enqueue(t.db, { name: 'retention.purge', date: jstDateOf(t.clock.now()) });
  expect(id).toEqual(expect.any(String));
  expect(await runner.runOnce('retention.purge')).toEqual({ id, name: 'retention.purge', ok: true });
  const r = await t.db.query<{ state: string; output: Record<string, number> }>(
    'SELECT state, output FROM pgboss.job WHERE id = $1',
    [id],
  );
  return r.rows[0]!;
}

const ZERO = {
  purged: 0,
  skipped: 0,
  rate_limit_buckets_purged: 0,
  rate_limit_buckets_skipped: 0,
  auth_tokens_purged: 0,
  auth_tokens_skipped: 0,
};

describe('TC-032 J14 が古い rate_limit_buckets と期限切れの auth_tokens を消す', () => {
  test('TC-032 境目は < で比べ（ちょうど 1 日・ちょうど期限の行は残す）、ほかの表は変わらない', async () => {
    const oldBucket = await bucket(past(-DAY - 1));
    const oldBucket2 = await bucket(past(-3 * DAY), 61);
    const edgeBucket = await bucket(past(-DAY));
    const freshBucket = await bucket(past(-HOUR));
    const expired = await token(past(-1));
    const expiredUsed = await token(past(-2 * HOUR), past(-3 * HOUR));
    const edgeToken = await token(PAST);
    const liveUsed = await token(past(HOUR), past(-MINUTE));

    const before = await countAllPublicTables(t.db);
    const row = await runJ14();
    expect(row.state).toBe('completed');
    expect(row.output).toEqual({ ...ZERO, rate_limit_buckets_purged: 2, auth_tokens_purged: 2 });

    expect(await bucketKeys()).toEqual([edgeBucket, freshBucket].map((k) => k.toString('hex')).sort());
    expect(await tokenIds()).toEqual([edgeToken, liveUsed].sort());
    const gone = [oldBucket, oldBucket2].map((k) => k.toString('hex'));
    for (const k of gone) expect(await bucketKeys()).not.toContain(k);
    expect(await tokenIds()).not.toContain(expired);
    expect(await tokenIds()).not.toContain(expiredUsed);

    // ほかの表（登録の行・erasure_log など）は 1 行も変わらない。
    const after = await countAllPublicTables(t.db);
    expect(Object.keys(after)).toEqual(Object.keys(before));
    for (const [table, n] of Object.entries(before)) {
      const drop = table === 'rate_limit_buckets' || table === 'auth_tokens' ? 2 : 0;
      expect({ table, n: after[table] }).toEqual({ table, n: n - drop });
    }
    expect(await residentAt(t.db, ADDRESS_POOL[6201]!)).toBe(residentId);
    expect(skipLines()).toEqual([]);
  });

  test('TC-032 時刻は時計から 1 回だけ読み、DB の now() を使わない（ADR-0112）', async () => {
    // 時計は DB の実時間より何年も前。DB の now() で比べると、下の「残す」行も消える。
    const keepBucket = await bucket(past(-HOUR));
    const keepToken = await token(past(HOUR));
    const dropBucket = await bucket(past(-2 * DAY));
    const dropToken = await token(past(-MINUTE));

    clockCalls.count = 0;
    const row = await runJ14();
    expect(clockCalls.count).toBe(1);
    expect(row.output).toEqual({ ...ZERO, rate_limit_buckets_purged: 1, auth_tokens_purged: 1 });
    expect(await bucketKeys()).toEqual([keepBucket.toString('hex')]);
    expect(await tokenIds()).toEqual([keepToken]);
    expect(await bucketKeys()).not.toContain(dropBucket.toString('hex'));
    expect(await tokenIds()).not.toContain(dropToken);

    // 時計を進めると、同じ行がその時刻で消える。
    t.clock.set(past(2 * HOUR + DAY));
    clockCalls.count = 0;
    expect((await runJ14()).output).toEqual({ ...ZERO, rate_limit_buckets_purged: 1, auth_tokens_purged: 1 });
    expect(clockCalls.count).toBe(1);
    expect(await bucketKeys()).toEqual([]);
    expect(await tokenIds()).toEqual([]);
  });

  test('TC-032 1 行を消せなくても止めずに残りを消し、ジョブは completed。飛ばした行は次の回に消える', async () => {
    const buckets = [await bucket(past(-3 * DAY)), await bucket(past(-2 * DAY)), await bucket(past(-DAY - HOUR))];
    const tokens = [await token(past(-3 * HOUR)), await token(past(-2 * HOUR)), await token(past(-HOUR))];
    const keepBucket = await bucket(past(-HOUR));
    const keepToken = await token(past(HOUR));
    const blockedBucket = buckets[1]!;
    const blockedToken = tokens[1]!;

    // 真ん中の行だけ消せなくする（テストだけのトリガ）。
    // 表ごとに別の関数（plpgsql は AND を短絡しないので、ほかの表の列を同じ式で読まない）。
    await t.db.query(
      `CREATE FUNCTION ygo125_block_delete() RETURNS trigger LANGUAGE plpgsql AS $$
       BEGIN
         IF OLD.id = '${blockedToken}'::uuid THEN
           RAISE EXCEPTION 'FAKE-blocked-for-test %', OLD.id;
         END IF;
         RETURN OLD;
       END $$`,
    );
    await t.db.query(
      `CREATE FUNCTION ygo125_block_delete_bucket() RETURNS trigger LANGUAGE plpgsql AS $$
       BEGIN
         IF OLD.key = decode('${blockedBucket.toString('hex')}', 'hex') THEN
           RAISE EXCEPTION 'FAKE-blocked-for-test %', encode(OLD.key, 'hex');
         END IF;
         RETURN OLD;
       END $$`,
    );
    await t.db.query(
      'CREATE TRIGGER ygo125_block BEFORE DELETE ON auth_tokens FOR EACH ROW EXECUTE FUNCTION ygo125_block_delete()',
    );
    await t.db.query(
      'CREATE TRIGGER ygo125_block BEFORE DELETE ON rate_limit_buckets FOR EACH ROW EXECUTE FUNCTION ygo125_block_delete_bucket()',
    );

    const first = await runJ14();
    expect(first.state).toBe('completed');
    expect(first.output).toEqual({
      ...ZERO,
      rate_limit_buckets_purged: 2,
      rate_limit_buckets_skipped: 1,
      auth_tokens_purged: 2,
      auth_tokens_skipped: 1,
    });
    // 飛ばした行ごとに 1 行。表の名前と例外の名前だけで、key・ID・例外のメッセージは書かない。
    expect(skipLines()).toEqual([
      'alert=retention_purge_skipped table=rate_limit_buckets error=error',
      'alert=retention_purge_skipped table=auth_tokens error=error',
    ]);
    const joined = logged.join('\n');
    expect(joined).not.toContain(blockedToken);
    expect(joined).not.toContain(blockedBucket.toString('hex'));
    expect(joined).not.toContain('FAKE-blocked-for-test');
    expect(JSON.stringify(first.output)).not.toContain(blockedToken);

    expect(await bucketKeys()).toEqual([blockedBucket, keepBucket].map((k) => k.toString('hex')).sort());
    expect(await tokenIds()).toEqual([blockedToken, keepToken].sort());

    // 消せない理由がなくなれば、次の回（同じ時刻）に消える。この回はログの行を書かない。
    await t.db.query('DROP TRIGGER ygo125_block ON auth_tokens');
    await t.db.query('DROP TRIGGER ygo125_block ON rate_limit_buckets');
    const second = await runJ14();
    expect(second.state).toBe('completed');
    expect(second.output).toEqual({ ...ZERO, rate_limit_buckets_purged: 1, auth_tokens_purged: 1 });
    expect(skipLines()).toHaveLength(2);
    expect(await bucketKeys()).toEqual([keepBucket.toString('hex')]);
    expect(await tokenIds()).toEqual([keepToken]);
  });

  test('TC-032 もう一度動かしても何も変わらない。1,000 件を超える行もすべて消える', async () => {
    // 1,000 件ずつ引くので、2,345 行と 1,234 行は 3 回と 2 回に分かれる。
    await t.db.query(
      `INSERT INTO rate_limit_buckets (key, window_start, count, updated_at)
       SELECT sha256(convert_to('FAKE-ygo125-bucket-' || g, 'UTF8')), $1::timestamptz - (g || ' minutes')::interval, 1, $1
         FROM generate_series(1, 2345) AS g`,
      [past(-DAY - MINUTE)],
    );
    await t.db.query(
      `INSERT INTO auth_tokens (token_hash, resident_id, purpose, created_at, expires_at)
       SELECT sha256(convert_to('FAKE-ygo125-token-' || g, 'UTF8')), $1, 'password_reset', $2, $2
         FROM generate_series(1, 1234) AS g`,
      [residentId, past(-MINUTE)],
    );
    const keepBucket = await bucket(past(-MINUTE));
    const keepToken = await token(past(MINUTE));

    const first = await runJ14();
    expect(first.output).toEqual({ ...ZERO, rate_limit_buckets_purged: 2345, auth_tokens_purged: 1234 });
    expect(await bucketKeys()).toEqual([keepBucket.toString('hex')]);
    expect(await tokenIds()).toEqual([keepToken]);

    const once = await countAllPublicTables(t.db);
    const second = await runJ14();
    expect(second.state).toBe('completed');
    expect(second.output).toEqual(ZERO);
    expect(await countAllPublicTables(t.db)).toEqual(once);
    expect(skipLines()).toEqual([]);
  }, 60_000);
});
