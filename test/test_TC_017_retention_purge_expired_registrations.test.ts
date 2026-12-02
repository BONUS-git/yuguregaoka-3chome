import PgBoss from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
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
  await t.db.query('DELETE FROM auth_tokens');
  await t.db.query('DELETE FROM tenancies');
  await t.db.query('DELETE FROM addresses');
  await t.db.query('DELETE FROM credentials');
  await t.db.query('DELETE FROM residents');

  t.clock.set(TEST_START);
  // 登録はどれも確認のトークンの行を 1 つ書く（YGO-094）。期限切れのトークンの行の掃除は YGO-125（gaps.md G-091）。
  const a = await register(A);
  const b = await register(B);
  await t.db.query('UPDATE credentials SET email_verified_at = $2 WHERE resident_id = $1', [b, at(10 * MINUTE)]);
  t.clock.set(at(HOUR));
  const c = await register(C);
  ids = { a, b, c };
});

async function runJ14(): Promise<void> {
  const id = await enqueue(t.db, { name: 'retention.purge', date: jstDateOf(t.clock.now()) });
  expect(id).toEqual(expect.any(String));
  expect(await runner.runOnce('retention.purge')).toEqual({ id, name: 'retention.purge', ok: true });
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
    // B と C の登録の行は残る。B と C の確認のトークンはこの時点で期限を過ぎており、async.md §4 の J14 は
    // `expires_at < now()` の auth_tokens を消すので、その行数はここでは確かめない（掃除は YGO-125、gaps.md G-091）。
    expect(await rowsOfResident(t.db, ids.b)).toEqual({ ...ALL_FIVE, auth_tokens: expect.any(Number) });
    expect(await rowsOfResident(t.db, ids.c)).toEqual({ ...ALL_FIVE, auth_tokens: expect.any(Number) });

    const shrunk = { residents: 1, credentials: 1, tenancies: 1, addresses: 1 };
    for (const [table, n] of Object.entries(before)) {
      if (table === 'auth_tokens') {
        // A のトークンは必ず消え、どの行も増えない（B・C の期限切れのトークンが消えるかは YGO-125）。
        expect(after[table]).toBeLessThanOrEqual(n - 1);
        continue;
      }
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
