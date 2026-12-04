import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import type { Enqueue } from '../src/jobs/enqueue.js';
import {
  TEST_START,
  type TestApp,
  buildTestApp,
  countRows,
  mailJobs,
  newTestIp,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { hasAddressRow, residentAt, rowsOfResident } from './helpers/registrations.js';

// TC-027（FR-092、API）: 使用中のメールアドレスでの登録（YGO-141、api.md §7 F-02・security.md §3.1・ADR-0102 の D8・
// async.md §4 J18）。確認が済んだ住民と、確認が済まず 24 時間の中の登録のメールアドレスで登録すると、新しい登録と同じ 201 と
// 同じ本文で、行を作らず、選んだ住所は occupied: false のまま、J18 `mail.send` は持ち主への `registration_attempt_notice`
// （ペイロード {kind, resident_id}）が 1 つだけ積まれる。行のある住所と組み合わせると 409 が先で、知らせは積まない。
// 400・429 でも積まない。期限切れの登録のメールアドレスなら新しい登録になる。同じメールアドレスの同時の登録で一意の制約に
// 負けた側も 201 で、先にコミットした住民に知らせを 1 つ積む。
// 値は偽物（example.com のアドレス・偽の鍵・文書用の範囲の IP・架空の街の住所）。

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const TIMEOUT = 30_000;
const LOCK_WAIT_LIMIT_MS = 10_000;

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp();
});

afterAll(async () => {
  await t.close();
});

beforeEach(() => {
  t.clock.set(TEST_START);
});

/** 外から見える応答（状態・本文のバイト・date を除くヘッダ）。 */
function visible(res: LightMyRequestResponse): { status: number; body: string; headers: Record<string, unknown> } {
  const { date: _date, ...headers } = res.headers;
  return { status: res.statusCode, body: res.rawPayload.toString('base64'), headers };
}

/** 登録した持ち主の住民 ID とメールアドレス。verified なら確認が済んだ住民にする。 */
async function owner(app: TestApp, address: string, verified: boolean): Promise<{ residentId: string; email: string }> {
  const body = registrationBody(address);
  expect((await postRegistration(app, body)).statusCode).toBe(201);
  const residentId = (await residentAt(app.db, address))!;
  expect(residentId).toEqual(expect.any(String));
  if (verified) {
    await app.db.query('UPDATE credentials SET email_verified_at = $2 WHERE resident_id = $1', [
      residentId,
      app.clock.now(),
    ]);
  }
  return { residentId, email: body.email };
}

async function occupiedOf(app: TestApp, address: string): Promise<boolean> {
  const res = await app.app.inject({ method: 'GET', url: '/api/v1/addresses/occupancy', remoteAddress: newTestIp() });
  expect(res.statusCode).toBe(200);
  const houses = (res.json() as { houses: { address: string; occupied: boolean }[] }).houses;
  const h = houses.find((x) => x.address === address);
  expect(h).toBeDefined();
  return h!.occupied;
}

async function jobsOfKind(app: TestApp, kind: string) {
  return (await mailJobs(app.db)).filter((j) => j.data.kind === kind);
}

async function noticesFor(app: TestApp, residentId: string) {
  return (await jobsOfKind(app, 'registration_attempt_notice')).filter((j) => j.data.resident_id === residentId);
}

describe('TC-027 使用中のメールアドレスでの登録で持ち主に知らせる', () => {
  for (const c of [
    { name: '確認が済んだ住民', verified: true, advance: 0, base: 9601 },
    { name: '確認が済まず 24 時間の中（23 時間 59 分）の登録', verified: false, advance: 23 * HOUR + 59 * MINUTE, base: 9611 },
  ]) {
    test(`TC-027 ${c.name}のメールアドレスで登録すると、新しい登録と同じ 201 で行を作らず、住所は空いたまま、持ち主への知らせが 1 つだけ積まれる`, async () => {
      const o = await owner(t, ADDRESS_POOL[c.base]!, c.verified);
      t.clock.advance(c.advance);
      // 比べる相手の新しい登録（使われていないメールアドレス）。
      const fresh = await postRegistration(t, registrationBody(ADDRESS_POOL[c.base + 1]!));
      expect(fresh.statusCode).toBe(201);
      expect(fresh.json()).toEqual({ status: 'accepted' });

      const address = ADDRESS_POOL[c.base + 2]!;
      const rowsBefore = await countRows(t.db);
      const verificationsBefore = (await jobsOfKind(t, 'email_verification')).length;
      const noticesBefore = (await jobsOfKind(t, 'registration_attempt_notice')).length;

      const res = await postRegistration(t, registrationBody(address, { email: o.email }));
      expect(visible(res)).toEqual(visible(fresh));
      expect(res.headers['set-cookie']).toBeUndefined();

      expect(await countRows(t.db)).toEqual(rowsBefore);
      expect(await hasAddressRow(t.db, address)).toBe(false);
      expect(await occupiedOf(t, address)).toBe(false);

      expect((await jobsOfKind(t, 'email_verification')).length).toBe(verificationsBefore);
      const notices = await jobsOfKind(t, 'registration_attempt_notice');
      expect(notices.length).toBe(noticesBefore + 1);
      const mine = await noticesFor(t, o.residentId);
      expect(mine).toHaveLength(1);
      expect(mine[0]!.data).toEqual({ kind: 'registration_attempt_notice', resident_id: o.residentId });
      expect(mine[0]!.singleton_key).toBe(`mail.send:registration_attempt_notice:${o.residentId}`);
      // ペイロードにメールアドレスが出ない（security.md §2.5）。
      expect(JSON.stringify(mine[0]!.data)).not.toContain(o.email);
      expect(JSON.stringify(mine[0]!.data).toLowerCase()).not.toContain('@example.com');
    });
  }

  test('TC-027 行のある住所と使用中のメールアドレスを組み合わせると 409 が先に出て、知らせは積まない', async () => {
    const o = await owner(t, ADDRESS_POOL[9621]!, true);
    const rowsBefore = await countRows(t.db);
    const jobsBefore = (await mailJobs(t.db)).length;
    const res = await postRegistration(t, registrationBody(ADDRESS_POOL[9621]!, { email: o.email }));
    expect(res.statusCode).toBe(409);
    expect((res.json() as { error: { code: string } }).error.code).toBe('conflict');
    expect(await countRows(t.db)).toEqual(rowsBefore);
    expect((await mailJobs(t.db)).length).toBe(jobsBefore);
    expect(await noticesFor(t, o.residentId)).toEqual([]);
  });

  test('TC-027 使用中のメールアドレスでも 400 と 429 では知らせを積まない', async () => {
    const o = await owner(t, ADDRESS_POOL[9631]!, true);
    const jobsBefore = (await mailJobs(t.db)).length;

    const bad = await postRegistration(t, registrationBody(ADDRESS_POOL[9632]!, { email: o.email, birthday: '02-30' }));
    expect(bad.statusCode).toBe(400);
    expect((bad.json() as { error: { code: string } }).error.code).toBe('validation_failed');

    // 同じ IP の 1 時間 3 回の上限を新しい登録で使い切ってから、使用中のメールアドレスで送る。
    const ip = newTestIp();
    for (let i = 0; i < 3; i++) {
      expect((await postRegistration(t, registrationBody(ADDRESS_POOL[9633 + i]!), ip)).statusCode).toBe(201);
    }
    const jobsAfterFresh = (await mailJobs(t.db)).length;
    expect(jobsAfterFresh).toBe(jobsBefore + 3);
    const limited = await postRegistration(t, registrationBody(ADDRESS_POOL[9637]!, { email: o.email }), ip);
    expect(limited.statusCode).toBe(429);
    expect((limited.json() as { error: { code: string } }).error.code).toBe('rate_limited');
    expect(await hasAddressRow(t.db, ADDRESS_POOL[9637]!)).toBe(false);

    expect((await mailJobs(t.db)).length).toBe(jobsAfterFresh);
    expect(await noticesFor(t, o.residentId)).toEqual([]);
  });

  test('TC-027 期限切れ（24 時間 1 分）の登録のメールアドレスなら新しい登録になり、古い住民への知らせは積まない', async () => {
    const o = await owner(t, ADDRESS_POOL[9641]!, false);
    t.clock.advance(24 * HOUR + MINUTE);
    const verificationsBefore = (await jobsOfKind(t, 'email_verification')).length;
    const address = ADDRESS_POOL[9642]!;

    const res = await postRegistration(t, registrationBody(address, { email: o.email }));
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ status: 'accepted' });

    const fresh = await residentAt(t.db, address);
    expect(fresh).toEqual(expect.any(String));
    expect(fresh).not.toBe(o.residentId);
    expect(await occupiedOf(t, address)).toBe(true);
    expect((await jobsOfKind(t, 'email_verification')).length).toBe(verificationsBefore + 1);
    expect(await noticesFor(t, o.residentId)).toEqual([]);
    expect(await noticesFor(t, fresh!)).toEqual([]);
    expect(await rowsOfResident(t.db, o.residentId)).toEqual({
      residents: 0,
      credentials: 0,
      tenancies: 0,
      addresses: 0,
      auth_tokens: 0,
    });
  });
});

/** 最初の呼び出しだけを止める積む口。reached で止まったことを知り、release で進める。 */
function gatedEnqueue() {
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  let entered!: () => void;
  const reached = new Promise<void>((r) => {
    entered = r;
  });
  let calls = 0;
  const wrap =
    (real: Enqueue): Enqueue =>
    async (tx, job) => {
      calls += 1;
      if (calls === 1) {
        entered();
        await gate;
      }
      return real(tx, job);
    };
  return { wrap, release, reached };
}

/** credentials の INSERT が一意の索引のロックを待っている接続が 1 件になるまで待つ。 */
async function waitForCredentialsLockWait(app: TestApp): Promise<void> {
  const deadline = Date.now() + LOCK_WAIT_LIMIT_MS;
  for (;;) {
    const r = await app.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'
         AND query LIKE 'INSERT INTO credentials%'`,
    );
    if (r.rows[0]!.n >= 1) return;
    if (Date.now() > deadline) throw new Error('credentials の INSERT のロックを待つ接続がない');
    await new Promise((r2) => setTimeout(r2, 10));
  }
}

describe('TC-027 同じメールアドレスの同時の登録', () => {
  test(
    'TC-027 一意の制約に負けた側も新しい登録と同じ 201 で、住所を押さえず、先にコミットした住民に知らせが 1 つだけ積まれる',
    async () => {
      const gated = gatedEnqueue();
      const own = await buildTestApp({ enqueue: gated.wrap });
      try {
        const addressA = ADDRESS_POOL[9651]!;
        const addressB = ADDRESS_POOL[9652]!;
        const a = registrationBody(addressA);
        const b = registrationBody(addressB, { email: a.email });
        const rowsBefore = await countRows(own.db);
        const verificationsBefore = (await jobsOfKind(own, 'email_verification')).length;
        const noticesBefore = (await jobsOfKind(own, 'registration_attempt_notice')).length;

        // A を確認のメールを積む口（credentials の INSERT のあと・COMMIT の前）で止める。
        const pa = postRegistration(own, a);
        await gated.reached;
        // B は使用中の確かめを通り（A はまだ見えない）、credentials の INSERT で A の一意の索引のロックを待つ。
        const pb = postRegistration(own, b);
        await waitForCredentialsLockWait(own);
        gated.release();
        const [ra, rb] = await Promise.all([pa, pb]);

        expect(ra.statusCode).toBe(201);
        expect(visible(rb)).toEqual(visible(ra));
        expect(rb.headers['set-cookie']).toBeUndefined();

        const winner = (await residentAt(own.db, addressA))!;
        expect(winner).toEqual(expect.any(String));
        expect(await hasAddressRow(own.db, addressB)).toBe(false);
        expect(await occupiedOf(own, addressB)).toBe(false);
        const after = await countRows(own.db);
        expect(after).toEqual(Object.fromEntries(Object.entries(rowsBefore).map(([k, v]) => [k, v + 1])));

        expect(await jobsOfKind(own, 'email_verification')).toHaveLength(verificationsBefore + 1);
        expect(await jobsOfKind(own, 'registration_attempt_notice')).toHaveLength(noticesBefore + 1);
        const notices = await noticesFor(own, winner);
        expect(notices).toHaveLength(1);
        expect(notices[0]!.data).toEqual({ kind: 'registration_attempt_notice', resident_id: winner });
        expect(notices[0]!.singleton_key).toBe(`mail.send:registration_attempt_notice:${winner}`);
      } finally {
        await own.close();
      }
    },
    TIMEOUT,
  );
});
