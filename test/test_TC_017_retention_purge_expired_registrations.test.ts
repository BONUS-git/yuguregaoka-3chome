import PgBoss from 'pg-boss';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { FAKE_KEY_PREFIX, createWorkerKeyProvider } from '../src/adapters/keys/index.js';
import { MockMailAdapter } from '../src/adapters/mail/index.js';
import { jstDateOf } from '../src/clock.js';
import { pickCandidates } from '../src/domain/addresses/candidates.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import type { JobDeps } from '../src/job.js';
import { createEnqueue, type Enqueue } from '../src/jobs/enqueue.js';
import { M1_HANDLERS } from '../src/jobs/handlers/index.js';
import { createJobRunner, type JobQueue, type JobRunner } from '../src/jobs/runner.js';
import { TEST_START, type TestApp, buildTestApp, postRegistration, registrationBody } from './helpers/app.js';
import { countAllPublicTables, hasAddressRow, residentAt, rowsOfResident } from './helpers/registrations.js';

// TC-017（FR-010、ジョブ）: J14 `retention.purge` が、期限切れの確認が済まない登録を行ごと消し、erasure_log に書かない
// （どの表の行も増えない）。住所は addresses の行がなくなり候補に戻る。確認が済んだ登録と 24 時間の中の登録は残す
// （YGO-092、ADR-0087 の D1・D4・D6、ADR-0112）。occupancy の `occupied: false` は TC-058（YGO-117）が確かめる。
// 積む口（YGO-081）と実行の口（YGO-084）は本物、時計は偽物（YGO-080）。値は偽物（example.com・EXAMPLE の接頭辞の鍵）。

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const start = new Date(TEST_START).getTime();
const at = (ms: number): Date => new Date(start + ms);

const A = ADDRESS_POOL[6001]!; // 確認が済まない、期限を過ぎる登録
const B = ADDRESS_POOL[6002]!; // 確認が済んだ登録
const C = ADDRESS_POOL[6003]!; // 1 時間あとの、24 時間の中の登録
const D = ADDRESS_POOL[6004]!; // A より新しい、期限を過ぎる登録（YGO-142 の消せない行の後ろ）

let t: TestApp;
let boss: PgBoss;
let enqueue: Enqueue;
let runner: JobRunner;
let ids: { a: string; b: string; c: string };

beforeAll(async () => {
  t = await buildTestApp();
  boss = new PgBoss({ connectionString: process.env.DATABASE_URL, migrate: false, supervise: false, schedule: false });
  await boss.start();
  enqueue = createEnqueue(boss);
  const deps: JobDeps = {
    clock: t.clock,
    db: t.db,
    mail: new MockMailAdapter(),
    keys: createWorkerKeyProvider({ emailKeyring: `${FAKE_KEY_PREFIX}:email:1`, emailKeyCurrentVersion: 1 }),
    publicBaseUrl: 'https://town.example.invalid',
  };
  runner = createJobRunner({ queue: boss as unknown as JobQueue, handlers: M1_HANDLERS, deps });
});

afterAll(async () => {
  await boss.stop({ graceful: false });
  await t.close();
});

async function register(address: string): Promise<string> {
  const res = await postRegistration(t, registrationBody(address));
  expect(res.statusCode).toBe(201);
  return (await residentAt(t.db, address))!;
}

beforeEach(async () => {
  await t.db.query('DELETE FROM pgboss.job');
  await t.db.query('DELETE FROM sessions');
  await t.db.query('DELETE FROM auth_tokens');
  await t.db.query('DELETE FROM tenancies');
  await t.db.query('DELETE FROM addresses');
  await t.db.query('DELETE FROM credentials');
  await t.db.query('DELETE FROM residents');

  t.clock.set(TEST_START);
  // 登録はどれも確認のトークンの行を 1 つ書く（YGO-094）。期限（登録から 24 時間）を過ぎたトークンの行は J14 が消す
  // （YGO-125、TC-032）。
  const a = await register(A);
  const b = await register(B);
  await t.db.query('UPDATE credentials SET email_verified_at = $2 WHERE resident_id = $1', [b, at(10 * MINUTE)]);
  t.clock.set(at(HOUR));
  const c = await register(C);
  ids = { a, b, c };
});

async function runJ14(): Promise<string> {
  const id = await enqueue(t.db, { name: 'retention.purge', date: jstDateOf(t.clock.now()) });
  expect(id).toEqual(expect.any(String));
  expect(await runner.runOnce('retention.purge')).toEqual({ id, name: 'retention.purge', ok: true });
  return id!;
}

async function jobRow(id: string): Promise<{ state: string; output: unknown }> {
  const r = await t.db.query<{ state: string; output: unknown }>('SELECT state, output FROM pgboss.job WHERE id = $1', [
    id,
  ]);
  return r.rows[0]!;
}

const ALL_FIVE = { residents: 1, credentials: 1, tenancies: 1, addresses: 1 };

describe('TC-017 J14 が期限切れの確認が済まない登録を消す', () => {
  test('TC-017 23 時間 59 分では J14 が何も消さない', async () => {
    t.clock.set(at(DAY - MINUTE));
    const before = await countAllPublicTables(t.db);
    await runJ14();
    expect(await countAllPublicTables(t.db)).toEqual(before);
    expect(await rowsOfResident(t.db, ids.a)).toEqual({ ...ALL_FIVE, auth_tokens: 1 });
  });

  test('TC-017 24 時間 1 分では期限切れの登録の行だけを消し、どの表も増えず（erasure_log に書かない）、住所が候補に戻る', async () => {
    t.clock.set(at(DAY + MINUTE));
    const before = await countAllPublicTables(t.db);
    // 前のテストの登録の数えのうち、時計の時刻の 1 日より前の窓の行は J14 が消す（ADR-0102 の D4）。
    // 時刻は時計から渡し、DB の now() は使わない（ADR-0112）。
    const cutoff = new Date(t.clock.now().getTime() - DAY);
    const oldBuckets = (
      await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM rate_limit_buckets WHERE window_start < $1', [
        cutoff,
      ])
    ).rows[0]!.n;
    await runJ14();
    const after = await countAllPublicTables(t.db);

    expect(await rowsOfResident(t.db, ids.a)).toEqual({
      residents: 0,
      credentials: 0,
      tenancies: 0,
      addresses: 0,
      auth_tokens: 0,
    });
    expect(await hasAddressRow(t.db, A)).toBe(false);
    // B と C の登録の行は残る。確認のトークンの期限は登録から 24 時間（ADR-0087 の D1）で、J14 は
    // `expires_at < 時計の時刻` の auth_tokens を消す（ADR-0102 の D6）。TEST_START に登録した B のトークンは
    // 期限を過ぎて消え（確認が済んだ登録のものも消える）、1 時間あとに登録した C のトークンは期限の中なので残る。
    expect(await rowsOfResident(t.db, ids.b)).toEqual({ ...ALL_FIVE, auth_tokens: 0 });
    expect(await rowsOfResident(t.db, ids.c)).toEqual({ ...ALL_FIVE, auth_tokens: 1 });

    // auth_tokens は A（登録ごと）と B（期限切れ）の 2 行が減る。rate_limit_buckets は古い窓の行だけが減る。
    const shrunk = {
      residents: 1,
      credentials: 1,
      tenancies: 1,
      addresses: 1,
      auth_tokens: 2,
      rate_limit_buckets: oldBuckets,
    };
    for (const [table, n] of Object.entries(before)) {
      const drop = shrunk[table as keyof typeof shrunk] ?? 0;
      expect({ table, n: after[table] }).toEqual({ table, n: n - drop });
    }
    expect(Object.keys(after)).toEqual(Object.keys(before));

    const candidates = await pickCandidates(t.db, ADDRESS_POOL.length);
    expect(candidates).toContain(A);
    expect(candidates).not.toContain(B);
    expect(candidates).not.toContain(C);
  });

  test('TC-017 J14 をもう一度動かしても何も変わらない', async () => {
    t.clock.set(at(DAY + MINUTE));
    await runJ14();
    const once = await countAllPublicTables(t.db);
    await runJ14();
    expect(await countAllPublicTables(t.db)).toEqual(once);
    expect(await residentAt(t.db, B)).toBe(ids.b);
    expect(await residentAt(t.db, C)).toBe(ids.c);
  });
});

describe('TC-017 J14 は消せない登録を飛ばし、残りを消して成功で終わる（YGO-142）', () => {
  // A を指す sessions の行を直に入れる。この外部キーは CASCADE でなく、J14 は sessions を消さないので、
  // A の residents の削除が外部キー違反になる（消せない行）。トークンの値は偽物。
  async function blockA(): Promise<string> {
    t.clock.set(at(2 * MINUTE));
    const d = await register(D); // A より新しいので、古い順に引くと A が先頭に来る
    await t.db.query(
      `INSERT INTO sessions (token_hash, resident_id, created_at, last_seen_at, expires_at, reauthenticated_at)
       VALUES ($1, $2, now(), now(), now() + interval '30 days', now())`,
      [Buffer.from('FAKE-session-token-hash-ygo142'), ids.a],
    );
    return d;
  }

  const NONE = { residents: 0, credentials: 0, tenancies: 0, addresses: 0, auth_tokens: 0 };

  let logged: string[];
  beforeEach(() => {
    logged = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const skipLines = (): string[] => logged.filter((l) => l.includes('alert=retention_purge_skipped'));

  test('TC-017 消せない行が 1 件あっても、ほかの期限切れの登録が消え、ジョブは成功で終わる', async () => {
    const d = await blockA();
    t.clock.set(at(DAY + 3 * MINUTE));
    const jobId = await runJ14();

    // 飛ばした登録ごとに 1 行。resident_id と例外の名前だけで、住所と例外のメッセージ（制約の名前など）は書かない。
    expect(skipLines()).toEqual([`alert=retention_purge_skipped resident_id=${ids.a} error=error`]);
    expect(skipLines().join('\n')).not.toContain(A);
    expect(skipLines().join('\n')).not.toContain(d);

    const row = await jobRow(jobId);
    expect(row.state).toBe('completed');
    // 登録の数（purged・skipped）を確かめる。rate_limit_buckets と auth_tokens の数は TC-032（YGO-125）が確かめる。
    expect(row.output).toEqual(expect.objectContaining({ purged: 1, skipped: 1 }));
    // 出力は数だけで、飛ばした登録の ID と住所は入らない（security.md §2.5）。
    expect(JSON.stringify(row.output)).not.toContain(ids.a);
    expect(JSON.stringify(row.output)).not.toContain(A);

    expect(await rowsOfResident(t.db, d)).toEqual(NONE);
    expect(await hasAddressRow(t.db, D)).toBe(false);
    // 飛ばした A の登録の行は残る。A の確認のトークンは期限を過ぎているので、J14 の auth_tokens の掃除が消す（YGO-125）。
    expect(await rowsOfResident(t.db, ids.a)).toEqual({ ...ALL_FIVE, auth_tokens: 0 });
    expect(await residentAt(t.db, B)).toBe(ids.b);
    expect(await residentAt(t.db, C)).toBe(ids.c);

    const candidates = await pickCandidates(t.db, ADDRESS_POOL.length);
    expect(candidates).toContain(D);
    expect(candidates).not.toContain(A);
  });

  test('TC-017 飛ばした登録は次の回の J14 で消える', async () => {
    await blockA();
    t.clock.set(at(DAY + 3 * MINUTE));
    expect((await jobRow(await runJ14())).output).toEqual(expect.objectContaining({ purged: 1, skipped: 1 }));

    await t.db.query('DELETE FROM sessions WHERE resident_id = $1', [ids.a]);
    // 次の日の回。C（A の 1 時間あとの登録）もこの時刻で期限を過ぎるので、A と C の 2 件を消す。
    t.clock.set(at(2 * DAY));
    const row = await jobRow(await runJ14());
    expect(row.state).toBe('completed');
    expect(row.output).toEqual(expect.objectContaining({ purged: 2, skipped: 0 }));
    expect(skipLines()).toHaveLength(1); // 前の回の 1 行だけで、この回は書かない
    expect(await rowsOfResident(t.db, ids.a)).toEqual(NONE);
    expect(await pickCandidates(t.db, ADDRESS_POOL.length)).toContain(A);
    expect(await residentAt(t.db, B)).toBe(ids.b);
  });
});
