import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { SESSION_UNAUTHENTICATED_BODY } from '../src/http/errors.js';
import { type TestApp, buildTestApp, newTestIp } from './helpers/app.js';
import {
  TEST_AUTHENTICATED_URL,
  cookieHeader,
  loggedInResident,
  loginAgain,
  sessionRow,
  testOnlyRoutes,
} from './helpers/sessions.js';

// TC-037（FR-098、結合）: 時計を差し替えて、セッションの期限を確かめる（YGO-115、security.md §3.3、ADR-0090 の D1）。
// 操作なしで 30 日、発行から 90 日で 401。expires_at = least(created_at + 90 日, last_seen_at + 30 日)。
// last_seen_at は前の書き込みから 1 時間を超えたときだけ書く。時刻は偽の時計（YGO-080）。値は偽物。

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp({ routes: testOnlyRoutes({ n: 0 }) });
});

afterAll(async () => {
  await t.close();
});

function get(token: string) {
  return t.app.inject({ method: 'GET', url: TEST_AUTHENTICATED_URL, headers: cookieHeader(token), remoteAddress: newTestIp() });
}

async function expectFormula(token: string): Promise<void> {
  const row = await sessionRow(t.db, token);
  expect(row).toBeDefined();
  expect(row!.expires_at.getTime()).toBe(
    Math.min(row!.created_at.getTime() + 90 * DAY, row!.last_seen_at.getTime() + 30 * DAY),
  );
}

function expect401(res: Awaited<ReturnType<typeof get>>): void {
  expect(res.statusCode).toBe(401);
  expect(res.body).toBe(SESSION_UNAUTHENTICATED_BODY);
}

describe('TC-037 セッションの期限', () => {
  test('TC-037 操作なしで 30 日 − 1 秒とちょうど 30 日は通り（ADR-0112 の D3）、30 日 + 1 ms で 401', async () => {
    const r = await loggedInResident(t);
    const edge = await loginAgain(t, r);
    const idle = await loginAgain(t, r);
    const active = r.token;
    await expectFormula(edge);
    await expectFormula(idle);

    t.clock.advance(30 * DAY - SECOND);
    expect((await get(active)).statusCode).toBe(200);
    await expectFormula(active);

    t.clock.advance(SECOND);
    // ちょうど expires_at の時刻はまだ有効。
    expect((await get(edge)).statusCode).toBe(200);
    await expectFormula(edge);

    t.clock.advance(1);
    expect401(await get(idle));
    // 30 日 − 1 秒に操作したセッションと、ちょうど 30 日に操作したセッションは、そこから 30 日まで延びている。
    expect((await get(active)).statusCode).toBe(200);
    await expectFormula(active);
    expect((await get(edge)).statusCode).toBe(200);
  });

  test('TC-037 29 日ごとに操作しても、発行から 90 日 + 1 ms で 401（ちょうど 90 日までは通る）', async () => {
    const r = await loggedInResident(t);
    const created = (await sessionRow(t.db, r.token))!.created_at.getTime();
    for (let i = 1; i <= 3; i++) {
      t.clock.advance(29 * DAY);
      expect((await get(r.token)).statusCode).toBe(200);
      await expectFormula(r.token);
      const row = (await sessionRow(t.db, r.token))!;
      expect(row.last_seen_at.getTime()).toBe(created + i * 29 * DAY);
    }
    expect((await sessionRow(t.db, r.token))!.expires_at.getTime()).toBe(created + 90 * DAY);

    t.clock.advance(3 * DAY - SECOND);
    expect((await get(r.token)).statusCode).toBe(200);
    await expectFormula(r.token);

    t.clock.advance(SECOND);
    // ちょうど 90 日はまだ有効（ADR-0112 の D3）。expires_at は created + 90 日のまま。
    expect((await get(r.token)).statusCode).toBe(200);
    expect((await sessionRow(t.db, r.token))!.expires_at.getTime()).toBe(created + 90 * DAY);

    t.clock.advance(1);
    expect401(await get(r.token));
  });

  test('TC-037 last_seen_at は 30 分・ちょうど 1 時間では書かず、1 時間 + 1 ms で書く', async () => {
    const r = await loggedInResident(t);
    const before = (await sessionRow(t.db, r.token))!;
    const loginAt = before.last_seen_at.getTime();

    t.clock.advance(30 * MINUTE);
    expect((await get(r.token)).statusCode).toBe(200);
    let row = (await sessionRow(t.db, r.token))!;
    expect(row.last_seen_at.getTime()).toBe(loginAt);
    expect(row.expires_at.getTime()).toBe(before.expires_at.getTime());

    t.clock.advance(30 * MINUTE);
    expect((await get(r.token)).statusCode).toBe(200);
    row = (await sessionRow(t.db, r.token))!;
    expect(row.last_seen_at.getTime()).toBe(loginAt);
    expect(row.expires_at.getTime()).toBe(before.expires_at.getTime());

    t.clock.advance(1);
    expect((await get(r.token)).statusCode).toBe(200);
    row = (await sessionRow(t.db, r.token))!;
    expect(row.last_seen_at.getTime()).toBe(loginAt + HOUR + 1);
    expect(row.expires_at.getTime()).toBe(loginAt + HOUR + 1 + 30 * DAY);
    await expectFormula(r.token);
    // 再認証の時刻と作った時刻は、操作で変わらない。
    expect(row.created_at.getTime()).toBe(before.created_at.getTime());
    expect(row.reauthenticated_at.getTime()).toBe(before.reauthenticated_at.getTime());
  });
});
