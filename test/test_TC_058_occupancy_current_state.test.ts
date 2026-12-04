import PgBoss from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { FAKE_KEY_PREFIX, createWorkerKeyProvider } from '../src/adapters/keys/index.js';
import { MockMailAdapter } from '../src/adapters/mail/index.js';
import { jstDateOf } from '../src/clock.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import type { JobDeps } from '../src/job.js';
import { createEnqueue, type Enqueue } from '../src/jobs/enqueue.js';
import { M1_HANDLERS } from '../src/jobs/handlers/index.js';
import { createJobRunner, type JobQueue, type JobRunner } from '../src/jobs/runner.js';
import { TEST_START, type TestApp, buildTestApp, newTestIp, postRegistration, registrationBody } from './helpers/app.js';

// TC-058（FR-115、API、YGO-117）: 入居の一覧は要求を受けたときの状態を返す（ADR-0084 の D14、api.md §7 F-19）。
// 登録の直後は true、J14 `retention.purge` が期限切れの確認が済まない登録を消したあとは false（YGO-092、TC-017）。
// 状態が DB で変われば、すぐ次の要求で変わる（キャッシュしない）。積む口と実行の口は本物（TC-017 と同じ）、時計は偽物。
// 値は偽物（example.com・EXAMPLE の接頭辞の鍵・example.invalid）。要求は呼ぶたびに別の IP。

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const start = new Date(TEST_START).getTime();
const at = (ms: number): Date => new Date(start + ms);

const A = ADDRESS_POOL[7001]!;

let t: TestApp;
let boss: PgBoss;
let enqueue: Enqueue;
let runner: JobRunner;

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

beforeEach(async () => {
  await t.db.query('DELETE FROM pgboss.job');
  await t.db.query('DELETE FROM sessions');
  await t.db.query('DELETE FROM auth_tokens');
  await t.db.query('DELETE FROM tenancies');
  await t.db.query('DELETE FROM addresses');
  await t.db.query('DELETE FROM credentials');
  await t.db.query('DELETE FROM residents');
  t.clock.set(TEST_START);
});

async function occupiedOf(address: string): Promise<boolean> {
  const res = await t.app.inject({ method: 'GET', url: '/api/v1/addresses/occupancy', remoteAddress: newTestIp() });
  expect(res.statusCode).toBe(200);
  const houses = (res.json() as { houses: { address: string; occupied: boolean }[] }).houses;
  const h = houses.find((x) => x.address === address);
  expect(h).toBeDefined();
  return h!.occupied;
}

async function runJ14(): Promise<void> {
  // 同じ JST の日付で 2 回動かすので、前の回のジョブの行を消して singletonKey に当てない。
  await t.db.query('DELETE FROM pgboss.job');
  const id = await enqueue(t.db, { name: 'retention.purge', date: jstDateOf(t.clock.now()) });
  expect(id).toEqual(expect.any(String));
  expect(await runner.runOnce('retention.purge')).toEqual({ id, name: 'retention.purge', ok: true });
}

async function register(address: string): Promise<void> {
  expect((await postRegistration(t, registrationBody(address))).statusCode).toBe(201);
}

describe('TC-058 入居の一覧は要求のときの状態を返す', () => {
  test('TC-058 登録の直後は true、24 時間ちょうどの J14 のあとも true、24 時間と 1 ms の J14 のあとは false', async () => {
    expect(await occupiedOf(A)).toBe(false);
    await register(A);
    expect(await occupiedOf(A)).toBe(true);

    t.clock.set(at(DAY));
    await runJ14();
    expect(await occupiedOf(A)).toBe(true);

    t.clock.set(at(DAY + 1));
    await runJ14();
    expect(await occupiedOf(A)).toBe(false);
  });

  test('TC-058 DB の状態が変わったすぐあとの要求で変わる（キャッシュしない）', async () => {
    await register(A);
    expect(await occupiedOf(A)).toBe(true);
    await t.db.query(`UPDATE addresses SET status = 'vacant_deleted', vacated_at = $2 WHERE address_text = $1`, [
      A,
      t.clock.now(),
    ]);
    expect(await occupiedOf(A)).toBe(false);
    await t.db.query(`UPDATE addresses SET status = 'active', vacated_at = NULL WHERE address_text = $1`, [A]);
    expect(await occupiedOf(A)).toBe(true);
  });
});
