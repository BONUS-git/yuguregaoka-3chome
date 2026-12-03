import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { REAUTHENTICATION_REQUIRED_BODY, SESSION_REQUIRED_BODY, VALIDATION_FAILED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { deleteCurrentSession, postReauthentication, putProbe, reauthProbe, sessionRowOf } from './helpers/sessions.js';
import { buildTestWorker, patchMe, registerVerifyLogin } from './helpers/verified.js';

// TC-079（FR-098）: 再認証とログアウトの経路の守り（security.md §3.4・§3.5、ADR-0090 の D5、api.md §7 F-02、YGO-115）。
// - 再認証: 認証が先（Cookie がない・壊れた・切れたは本文によらず 401 `unauthenticated` で、流量の制限に数えない）。
//   流量の制限は本文の確かめより先（400 になる要求・読めない本文も数え、11 回目は正しい本文でも 429）。
// - 再認証の確かめの順: 認証 → 流量の制限 → 再認証（Cookie がなければ `reauthentication_required` でなく 401 `unauthenticated`、
//   再認証が古いままでも流量の制限を超えれば 429）。
// - ログアウト: Cookie がない・壊れたは 401 で行を消さない。既定の規則（住民ごと 300 回／5 分）を超えれば 429 で行は残る。
// 値はどれも偽物。

const MIN = 60 * 1000;

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
const probe = reauthProbe();

beforeAll(async () => {
  t = await buildTestApp({ extraRoutes: probe.extraRoutes });
  ({ worker, mail } = await buildTestWorker(t));
});

afterAll(async () => {
  await worker.stop();
  await t.close();
});

beforeEach(async () => {
  await t.db.query('DELETE FROM pgboss.job');
  await t.db.query('DELETE FROM rate_limit_buckets');
  t.clock.set(TEST_START);
  mail.clear();
  probe.hits.count = 0;
});

const T0 = new Date(TEST_START).getTime();
const FAKE_COOKIE = `__Host-session=${'A'.repeat(43)}`;
const BAD_COOKIES = [undefined, FAKE_COOKIE, '__Host-session=short'];

async function bucketCount(): Promise<number> {
  const r = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM rate_limit_buckets');
  return r.rows[0]!.n;
}

describe('TC-079 再認証とログアウトの経路の守り', () => {
  test('TC-079 再認証: Cookie がない・壊れたは本文によらず 401 `unauthenticated` で、流量の制限に数えない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[741]!);
    await t.db.query('DELETE FROM rate_limit_buckets');
    for (const cookie of BAD_COOKIES) {
      for (const payload of [{ password: a.body.password }, '{not json', {}]) {
        const res = await postReauthentication(t, payload, cookie);
        expect(res.statusCode).toBe(401);
        expect(res.body).toBe(SESSION_REQUIRED_BODY);
      }
    }
    expect(await bucketCount()).toBe(0);
    // 切れたセッション（発行から 90 日）も同じ 401 で数えない。
    t.clock.set(new Date(T0 + 90 * 24 * 60 * MIN));
    const expired = await postReauthentication(t, { password: a.body.password }, a.cookie);
    expect(expired.statusCode).toBe(401);
    expect(expired.body).toBe(SESSION_REQUIRED_BODY);
    expect(await bucketCount()).toBe(0);
    expect((await sessionRowOf(t.db, a.cookie))!.reauthenticated_at.getTime()).toBe(T0);
  });

  test('TC-079 再認証: 400 になる要求も数え、11 回目は正しい本文でも 429（流量の制限が本文の確かめより先）', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[742]!);
    t.clock.set(new Date(T0 + 11 * MIN));
    const bad: unknown[] = ['{not json', 'null', '[]', '"pw"', '42', {}, { password: 1 }, { password: null }, { pass: 'x' }, { password: ['x'] }];
    expect(bad).toHaveLength(10);
    for (const payload of bad) {
      const res = await postReauthentication(t, payload, a.cookie);
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
      expect(res.body).toBe(VALIDATION_FAILED_BODY);
    }
    const limited = await postReauthentication(t, { password: a.body.password }, a.cookie);
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('rate_limited');
    expect((await sessionRowOf(t.db, a.cookie))!.reauthenticated_at.getTime()).toBe(T0);
  });

  test('TC-079 再認証の確かめ: Cookie がなければ 401 `unauthenticated`、再認証が古いままでも 4 回目は 429（流量の制限が先）', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[743]!);
    t.clock.set(new Date(T0 + 20 * MIN));
    for (const cookie of BAD_COOKIES) {
      const res = await putProbe(t, cookie);
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(SESSION_REQUIRED_BODY);
    }
    // `PUT /api/v1/me/email` の規則は住民ごと 3 回／1 時間。
    for (let i = 1; i <= 3; i++) {
      const res = await putProbe(t, a.cookie);
      expect(res.statusCode, `${i} 回目`).toBe(401);
      expect(res.body).toBe(REAUTHENTICATION_REQUIRED_BODY);
    }
    const limited = await putProbe(t, a.cookie);
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('rate_limited');
    expect(probe.hits.count).toBe(0);
  });

  test('TC-079 ログアウト: Cookie がない・壊れたは 401 で行を消さない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[744]!);
    await t.db.query('DELETE FROM rate_limit_buckets');
    for (const cookie of BAD_COOKIES) {
      const res = await deleteCurrentSession(t, cookie);
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(SESSION_REQUIRED_BODY);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(await bucketCount()).toBe(0);
    expect(await sessionRowOf(t.db, a.cookie)).toBeDefined();
  });

  test('TC-079 ログアウト: 既定の規則（住民ごと 300 回／5 分）を使い切ったあとは 429 で、行は残る', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[745]!);
    // 既定の規則は表にない経路をすべて合わせて数える。PATCH /api/v1/me の 400 で 300 回使う。
    for (let i = 1; i <= 300; i++) {
      expect((await patchMe(t, {}, a.cookie)).statusCode, `${i} 回目`).toBe(400);
    }
    const limited = await deleteCurrentSession(t, a.cookie);
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('rate_limited');
    expect(limited.headers['set-cookie']).toBeUndefined();
    expect(await sessionRowOf(t.db, a.cookie)).toBeDefined();

    // 窓が変われば消せる。
    t.clock.set(new Date(T0 + 5 * MIN));
    expect((await deleteCurrentSession(t, a.cookie)).statusCode).toBe(204);
    expect(await sessionRowOf(t.db, a.cookie)).toBeUndefined();
  });
});
