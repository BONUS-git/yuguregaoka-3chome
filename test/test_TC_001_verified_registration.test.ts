import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { SESSION_REQUIRED_BODY, UNAUTHENTICATED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';
import { buildTestWorker, getMe, registerVerifyLogin } from './helpers/verified.js';

// TC-001（FR-001）: 確認まで済ませた登録（YGO-098）。登録（YGO-094）→ J18 を worker で動かす（YGO-096）→
// モックのメールのリンクのトークンで確認（YGO-097）→ ログイン（YGO-095）→ GET /api/v1/me。
// 4 表（residents・credentials・addresses（active）・tenancies（is_current））が 1 行ずつでき、
// /me の住所とプロフィールが選んだ住所と合う。値はどれも偽物。ネットワークは使わない（メールはモックだけ）。

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;

beforeAll(async () => {
  t = await buildTestApp();
  ({ worker, mail } = await buildTestWorker(t));
});

afterAll(async () => {
  await worker.stop();
  await t.close();
});

beforeEach(async () => {
  await t.db.query('DELETE FROM pgboss.job');
  t.clock.set(TEST_START);
  mail.clear();
});

interface FourTables {
  residents: number;
  credentials: number;
  verified: number;
  addresses: number;
  activeAddresses: number;
  tenancies: number;
  currentTenancies: number;
}

async function fourTables(residentId: string, address: string): Promise<FourTables> {
  const r = await t.db.query<FourTables>(
    `SELECT
       (SELECT count(*)::int FROM residents WHERE id = $1) AS "residents",
       (SELECT count(*)::int FROM credentials WHERE resident_id = $1) AS "credentials",
       (SELECT count(*)::int FROM credentials WHERE resident_id = $1 AND email_verified_at IS NOT NULL) AS "verified",
       (SELECT count(*)::int FROM addresses WHERE address_text = $2) AS "addresses",
       (SELECT count(*)::int FROM addresses WHERE address_text = $2 AND status = 'active') AS "activeAddresses",
       (SELECT count(*)::int FROM tenancies WHERE resident_id = $1) AS "tenancies",
       (SELECT count(*)::int FROM tenancies tn JOIN addresses a ON a.id = tn.address_id
         WHERE tn.resident_id = $1 AND tn.is_current AND a.address_text = $2) AS "currentTenancies"`,
    [residentId, address],
  );
  return r.rows[0]!;
}

describe('TC-001 確認まで済ませた登録（登録 → 確認 → ログイン → GET /api/v1/me）', () => {
  test('TC-001 4 表が 1 行ずつでき、GET /me の住所とプロフィールが選んだ住所と合う', async () => {
    const address = ADDRESS_POOL[101]!;
    const v = await registerVerifyLogin(t, worker, mail, address);
    const residentId = (await residentAt(t.db, address))!;
    expect(residentId).toEqual(expect.any(String));

    expect(await fourTables(residentId, address)).toEqual({
      residents: 1,
      credentials: 1,
      verified: 1,
      addresses: 1,
      activeAddresses: 1,
      tenancies: 1,
      currentTenancies: 1,
    });

    const me = await getMe(t, v.cookie);
    expect(me.statusCode).toBe(200);
    expect(me.headers['cache-control']).toBe('no-store');
    // age・birthday（YGO-114）は TC-048・TC-064 が確かめる。ここでは住所とプロフィールの項目だけを見る。
    expect(me.json()).toMatchObject({ address, nickname: null, bio: null });
  });

  test('TC-001 2 人の住民が、それぞれ自分の選んだ住所を GET /me で受け取る', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[102]!);
    const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[103]!);
    expect((await getMe(t, a.cookie)).json()).toMatchObject({ address: ADDRESS_POOL[102]! });
    expect((await getMe(t, b.cookie)).json()).toMatchObject({ address: ADDRESS_POOL[103]! });
  });

  test('TC-001 確認の前のログインは 401、セッションのない GET /me は 401', async () => {
    const v = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[104]!);
    expect(v.loginBeforeVerification.statusCode).toBe(401);
    expect(v.loginBeforeVerification.body).toBe(UNAUTHENTICATED_BODY);

    const fake = `__Host-session=${'A'.repeat(43)}`;
    for (const cookie of [undefined, fake, '__Host-session=short', 'other=1']) {
      const res = await getMe(t, cookie);
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(SESSION_REQUIRED_BODY);
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  test('TC-001 期限の切れたセッションと取り消したセッションの GET /me は 401', async () => {
    const v = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[105]!);
    expect((await getMe(t, v.cookie)).statusCode).toBe(200);

    await t.db.query('UPDATE sessions SET expires_at = $1', [t.clock.now()]);
    expect((await getMe(t, v.cookie)).body).toBe(SESSION_REQUIRED_BODY);

    await t.db.query('UPDATE sessions SET expires_at = $1, invalidated_at = $2', [
      new Date(t.clock.now().getTime() + 60_000),
      t.clock.now(),
    ]);
    expect((await getMe(t, v.cookie)).body).toBe(SESSION_REQUIRED_BODY);
  });
});
