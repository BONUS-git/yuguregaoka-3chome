import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { SESSION_REQUIRED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { type SessionRow, sessionRowOf } from './helpers/sessions.js';
import { buildTestWorker, getMe, login, registerVerifyLogin, sessionCookieOf } from './helpers/verified.js';

// TC-037（FR-098）: セッションの期限（security.md §3.3、db.md §2 sessions、ADR-0090 の D1、YGO-115）。結合のテスト。
// 時計を差し替え（YGO-080）、行は DB を直に読む。操作なしで 30 日、発行から 90 日で 401。
// expires_at = least(created_at + 90 日, last_seen_at + 30 日)。last_seen_at は前に書いてから 1 時間を過ぎた要求のときだけ書く。
// 値はどれも偽物。

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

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
  await t.db.query('DELETE FROM rate_limit_buckets');
  t.clock.set(TEST_START);
  mail.clear();
});

const T0 = new Date(TEST_START).getTime();

function at(ms: number): Date {
  return new Date(T0 + ms);
}

/** 式をテストの側で書き直したもの: least(created + 90 日, last_seen + 30 日)。 */
function expectedExpiry(row: SessionRow): number {
  return Math.min(row.created_at.getTime() + 90 * DAY, row.last_seen_at.getTime() + 30 * DAY);
}

async function row(cookie: string): Promise<SessionRow> {
  const r = await sessionRowOf(t.db, cookie);
  expect(r).toBeDefined();
  return r!;
}

async function expectOk(cookie: string): Promise<void> {
  const res = await getMe(t, cookie);
  expect(res.statusCode).toBe(200);
}

async function expect401(cookie: string): Promise<void> {
  const res = await getMe(t, cookie);
  expect(res.statusCode).toBe(401);
  expect(res.body).toBe(SESSION_REQUIRED_BODY);
}

describe('TC-037 セッションの期限と last_seen_at', () => {
  test('TC-037 ログインの直後は expires_at = created + 30 日で、式に合う', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[711]!);
    const r = await row(a.cookie);
    expect(r.created_at.getTime()).toBe(T0);
    expect(r.last_seen_at.getTime()).toBe(T0);
    expect(r.reauthenticated_at.getTime()).toBe(T0);
    expect(r.expires_at.getTime()).toBe(T0 + 30 * DAY);
    expect(r.expires_at.getTime()).toBe(expectedExpiry(r));
  });

  test('TC-037 last_seen_at は前に書いてから 1 時間を過ぎた要求のときだけ書き、expires_at を同じに書き直す', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[712]!);
    for (const ms of [1 * MIN, 59 * MIN, 60 * MIN]) {
      t.clock.set(at(ms));
      await expectOk(a.cookie);
      const r = await row(a.cookie);
      expect(r.last_seen_at.getTime(), `${ms / MIN} 分`).toBe(T0);
      expect(r.expires_at.getTime()).toBe(T0 + 30 * DAY);
    }
    t.clock.set(at(61 * MIN));
    await expectOk(a.cookie);
    let r = await row(a.cookie);
    expect(r.last_seen_at.getTime()).toBe(T0 + 61 * MIN);
    expect(r.expires_at.getTime()).toBe(T0 + 61 * MIN + 30 * DAY);
    expect(r.expires_at.getTime()).toBe(expectedExpiry(r));

    // 書いた時刻から数え直す: 次は 61 分 + 1 時間を過ぎてから。
    t.clock.set(at(121 * MIN));
    await expectOk(a.cookie);
    expect((await row(a.cookie)).last_seen_at.getTime()).toBe(T0 + 61 * MIN);
    t.clock.set(at(121 * MIN + 1));
    await expectOk(a.cookie);
    r = await row(a.cookie);
    expect(r.last_seen_at.getTime()).toBe(T0 + 121 * MIN + 1);
    expect(r.expires_at.getTime()).toBe(expectedExpiry(r));
  });

  test('TC-037 同時の要求でも last_seen_at は 1 度だけ同じ時刻に書かれ、どれも通る', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[713]!);
    t.clock.set(at(3 * HOUR));
    const res = await Promise.all(Array.from({ length: 5 }, () => getMe(t, a.cookie)));
    for (const x of res) expect(x.statusCode).toBe(200);
    const r = await row(a.cookie);
    expect(r.last_seen_at.getTime()).toBe(T0 + 3 * HOUR);
    expect(r.expires_at.getTime()).toBe(expectedExpiry(r));
  });

  test('TC-037 操作なしで 30 日: 最後に書いてから 30 日の直前は通り、ちょうど 30 日で 401', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[714]!);
    const b = sessionCookieOf(await login(t, a.body)); // 同じ時刻に作った 2 つ目のセッション

    // ログインのまま操作なし。b は 30 日の 1 ミリ秒前に通り、a はちょうど 30 日で 401。
    t.clock.set(at(30 * DAY - 1));
    await expectOk(b);
    t.clock.set(at(30 * DAY));
    await expect401(a.cookie);
    expect((await row(a.cookie)).expires_at.getTime()).toBe(T0 + 30 * DAY);

    // b は 30 日の直前に last_seen_at を書いたので、ちょうど 30 日でも通る。
    const rb = await row(b);
    expect(rb.last_seen_at.getTime()).toBe(T0 + 30 * DAY - 1);
    expect(rb.expires_at.getTime()).toBe(expectedExpiry(rb));
    await expectOk(b);
  });

  test('TC-037 書いた last_seen_at からちょうど 30 日で 401（expires_at の値で切る）', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[715]!);
    const b = sessionCookieOf(await login(t, a.body));
    t.clock.set(at(2 * HOUR));
    await expectOk(a.cookie);
    await expectOk(b);
    const ra = await row(a.cookie);
    expect(ra.last_seen_at.getTime()).toBe(T0 + 2 * HOUR);
    expect(ra.expires_at.getTime()).toBe(T0 + 2 * HOUR + 30 * DAY);
    // b は a と同じ時刻に書いたので expires_at も同じ。a を境の直前に使うと last_seen_at を書き直して
    // 期限が延びるため、境の直前は b で 200 を確かめ、境ちょうどは a で 401 を確かめる。
    expect((await row(b)).expires_at.getTime()).toBe(ra.expires_at.getTime());

    t.clock.set(at(2 * HOUR + 30 * DAY - 1));
    await expectOk(b);
    t.clock.set(at(2 * HOUR + 30 * DAY));
    await expect401(a.cookie);
    // 切れた a の行は書き直さない（401 は expires_at の値で切った結果）。
    expect((await row(a.cookie)).expires_at.getTime()).toBe(T0 + 2 * HOUR + 30 * DAY);
  });

  test('TC-037 発行から 90 日: 操作を続けても、90 日の直前は通り、ちょうど 90 日で 401', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[716]!);
    for (const d of [20, 40, 60, 80]) {
      t.clock.set(at(d * DAY));
      await expectOk(a.cookie);
      const r = await row(a.cookie);
      expect(r.last_seen_at.getTime()).toBe(T0 + d * DAY);
      expect(r.expires_at.getTime()).toBe(expectedExpiry(r));
    }
    // 80 日に書いたので、expires_at は 80 + 30 日ではなく発行から 90 日。
    expect((await row(a.cookie)).expires_at.getTime()).toBe(T0 + 90 * DAY);

    t.clock.set(at(90 * DAY - 1));
    await expectOk(a.cookie);
    const r = await row(a.cookie);
    expect(r.last_seen_at.getTime()).toBe(T0 + 90 * DAY - 1);
    expect(r.expires_at.getTime()).toBe(T0 + 90 * DAY);
    expect(r.expires_at.getTime()).toBe(expectedExpiry(r));

    t.clock.set(at(90 * DAY));
    await expect401(a.cookie);
    // 切れたセッションの要求では行を書き直さない。
    const after = await row(a.cookie);
    expect(after.last_seen_at.getTime()).toBe(T0 + 90 * DAY - 1);
    expect(after.expires_at.getTime()).toBe(T0 + 90 * DAY);
  });
});
