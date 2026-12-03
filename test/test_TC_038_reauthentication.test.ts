import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { REAUTHENTICATION_FAILED_BODY, REAUTHENTICATION_REQUIRED_BODY } from '../src/http/errors.js';
import { RATE_LIMITED_MESSAGE } from '../src/rate-limit/limiter.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp, newPassword } from './helpers/app.js';
import { postReauthentication, putProbe, reauthProbe, sessionRowOf } from './helpers/sessions.js';
import { buildTestWorker, getMe, registerVerifyLogin } from './helpers/verified.js';

// TC-038（FR-098）: 再認証（ADR-0090 の D5、security.md §3.4・§3.5、api.md §7 F-02、YGO-115）。
// 再認証の確かめは、再認証の要る M1 の経路（PUT /api/v1/me/email・PUT /api/v1/me/password、TC-029・TC-030・TC-084）と同じ順
// （認証 → `PUT /api/v1/me/email` の流量の制限 → 再認証の確かめ → 処理）のテストだけの経路で、処理に届いた回数まで確かめる。
// 10 分を過ぎた（ちょうど 10 分を含む）操作は 401 `reauthentication_required` で処理に届かない。違うパスワードは
// 401 `reauthentication_failed` でセッションは残る。正しいパスワードのあとは通る。住民ごとに 15 分 10 回を超えると 429。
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

function at(ms: number): Date {
  return new Date(T0 + ms);
}

async function reauthAt(cookie: string): Promise<number> {
  const r = await sessionRowOf(t.db, cookie);
  expect(r).toBeDefined();
  return r!.reauthenticated_at.getTime();
}

describe('TC-038 再認証', () => {
  test('TC-038 10 分以内は通り、ちょうど 10 分で 401 `reauthentication_required` で何も変えない。正しいパスワードのあとは通る', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[721]!);
    t.clock.set(at(10 * MIN - 1));
    expect((await putProbe(t, a.cookie)).statusCode).toBe(204);
    expect(probe.hits.count).toBe(1);

    t.clock.set(at(10 * MIN));
    const stale = await putProbe(t, a.cookie);
    expect(stale.statusCode).toBe(401);
    expect(stale.body).toBe(REAUTHENTICATION_REQUIRED_BODY);
    expect(stale.headers['cache-control']).toBe('no-store');
    expect(probe.hits.count).toBe(1);
    expect(await reauthAt(a.cookie)).toBe(T0);

    const ok = await postReauthentication(t, { password: a.body.password }, a.cookie);
    expect(ok.statusCode).toBe(204);
    expect(ok.body).toBe('');
    expect(ok.headers['set-cookie']).toBeUndefined();
    expect(await reauthAt(a.cookie)).toBe(T0 + 10 * MIN);
    expect((await putProbe(t, a.cookie)).statusCode).toBe(204);
    expect(probe.hits.count).toBe(2);
  });

  test('TC-038 違うパスワードは 401 `reauthentication_failed` で、セッションは残り、再認証の時刻は変わらない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[722]!);
    t.clock.set(at(30 * MIN));
    for (const password of [newPassword(), '', `${a.body.password}x`, 'あ'.repeat(1025)]) {
      const res = await postReauthentication(t, { password }, a.cookie);
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(REAUTHENTICATION_FAILED_BODY);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    const r = await sessionRowOf(t.db, a.cookie);
    expect(r).toBeDefined();
    expect(r!.invalidated_at).toBeNull();
    expect(r!.reauthenticated_at.getTime()).toBe(T0);
    expect((await getMe(t, a.cookie)).statusCode).toBe(200);
    expect((await putProbe(t, a.cookie)).body).toBe(REAUTHENTICATION_REQUIRED_BODY);
    expect(probe.hits.count).toBe(0);
  });

  test('TC-038 住民ごとに 15 分 10 回を超えると 429（Retry-After なし）。ほかの住民は別に数え、窓が変われば戻る', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[723]!);
    const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[724]!);
    t.clock.set(at(11 * MIN));
    // 成功も失敗も数える。
    for (let i = 1; i <= 10; i++) {
      const res = await postReauthentication(t, { password: i % 2 === 0 ? a.body.password : newPassword() }, a.cookie);
      expect(res.statusCode, `${i} 回目`).toBe(i % 2 === 0 ? 204 : 401);
    }
    t.clock.set(at(12 * MIN));
    const limited = await postReauthentication(t, { password: a.body.password }, a.cookie);
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
    expect(limited.headers['retry-after']).toBeUndefined();
    expect(limited.body).not.toMatch(/remaining|reset|retry|残り/i);
    // 429 では再認証の時刻を書かない（最後に通った 11 分のまま）。
    expect(await reauthAt(a.cookie)).toBe(T0 + 11 * MIN);

    // ほかの住民は別に数える。
    expect((await postReauthentication(t, { password: b.body.password }, b.cookie)).statusCode).toBe(204);

    // 15 分の窓が変われば戻る。
    t.clock.set(at(15 * MIN));
    expect((await postReauthentication(t, { password: a.body.password }, a.cookie)).statusCode).toBe(204);
    expect(await reauthAt(a.cookie)).toBe(T0 + 15 * MIN);
  });
});
