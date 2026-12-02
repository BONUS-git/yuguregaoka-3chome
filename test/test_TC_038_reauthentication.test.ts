import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  REAUTHENTICATION_FAILED_BODY,
  REAUTHENTICATION_REQUIRED_BODY,
  SESSION_UNAUTHENTICATED_BODY,
  VALIDATION_FAILED_BODY,
} from '../src/http/errors.js';
import { type TestApp, buildTestApp, newPassword, newTestIp } from './helpers/app.js';
import {
  type LoggedInResident,
  TEST_REAUTH_REQUIRED_URL,
  cookieHeader,
  loggedInResident,
  sessionRow,
  testOnlyRoutes,
} from './helpers/sessions.js';

// TC-038（FR-098、API）: 再認証（YGO-115、api.md §7 F-02、security.md §3.4、ADR-0090 の D5）。
// 再認証の要る本物の経路（PUT /api/v1/me/password・PUT /api/v1/me/email）は YGO-124 が作るので、
// それまではテストの中だけの経路（authenticate・既定の流量の制限・requireReauthentication をつないだもの）で確かめる。
// 時刻は偽の時計。値は偽物（example.com・実行時に作るパスワード）。

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const REAUTH_URL = '/api/v1/sessions/current/reauthentication';

let t: TestApp;
const calls = { n: 0 };

beforeAll(async () => {
  t = await buildTestApp({ routes: testOnlyRoutes(calls) });
});

afterAll(async () => {
  await t.close();
});

function protectedOp(token: string) {
  return t.app.inject({
    method: 'POST',
    url: TEST_REAUTH_REQUIRED_URL,
    headers: cookieHeader(token),
    payload: {},
    remoteAddress: newTestIp(),
  });
}

function postReauth(token: string | undefined, payload: unknown, contentType = 'application/json') {
  return t.app.inject({
    method: 'POST',
    url: REAUTH_URL,
    headers: { ...(token ? cookieHeader(token) : {}), 'content-type': contentType },
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    remoteAddress: newTestIp(),
  });
}

async function reauthAt(r: LoggedInResident): Promise<number> {
  return (await sessionRow(t.db, r.token))!.reauthenticated_at.getTime();
}

describe('TC-038 再認証', () => {
  test('TC-038 ログインから 9 分 59 秒とちょうど 10 分は通り（ADR-0112 の D3）、10 分 + 1 ms と 10 分 + 1 秒は 401 reauthentication_required で何も変えない', async () => {
    const r = await loggedInResident(t);
    const before = calls.n;

    t.clock.advance(10 * MINUTE - SECOND);
    expect((await protectedOp(r.token)).statusCode).toBe(204);
    expect(calls.n).toBe(before + 1);

    t.clock.advance(SECOND);
    expect((await protectedOp(r.token)).statusCode).toBe(204);
    expect(calls.n).toBe(before + 2);

    for (const step of [1, SECOND - 1]) {
      t.clock.advance(step);
      const rowBefore = await sessionRow(t.db, r.token);
      const res = await protectedOp(r.token);
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(REAUTHENTICATION_REQUIRED_BODY);
      expect(JSON.parse(res.body).error.code).toBe('reauthentication_required');
      expect(calls.n).toBe(before + 2);
      expect(await sessionRow(t.db, r.token)).toEqual(rowBefore);
    }
  });

  test('TC-038 違うパスワードは 401 reauthentication_failed でセッションは残り、正しいパスワードのあとは通る', async () => {
    const r = await loggedInResident(t);
    t.clock.advance(11 * MINUTE);
    const loginReauth = await reauthAt(r);

    const wrong = await postReauth(r.token, { password: newPassword() });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.body).toBe(REAUTHENTICATION_FAILED_BODY);
    expect(JSON.parse(wrong.body).error.code).toBe('reauthentication_failed');
    expect(wrong.headers['set-cookie']).toBeUndefined();
    expect(await sessionRow(t.db, r.token)).toBeDefined();
    expect(await reauthAt(r)).toBe(loginReauth);

    // 1024 字を超えるパスワードも同じ 401。
    const long = await postReauth(r.token, { password: 'a'.repeat(1025) });
    expect(long.statusCode).toBe(401);
    expect(long.body).toBe(REAUTHENTICATION_FAILED_BODY);

    const before = calls.n;
    expect((await protectedOp(r.token)).statusCode).toBe(401);
    expect(calls.n).toBe(before);

    const right = await postReauth(r.token, { password: r.password });
    expect(right.statusCode).toBe(204);
    expect(right.body).toBe('');
    expect(right.headers['cache-control']).toBe('no-store');
    expect(await reauthAt(r)).toBe(t.clock.now().getTime());

    const op = await protectedOp(r.token);
    expect(op.statusCode).toBe(204);
    expect(calls.n).toBe(before + 1);
  });

  test('TC-038 本文の形が違えば 400、Cookie がなければ本文を見ずに 401', async () => {
    const r = await loggedInResident(t);
    for (const payload of [{}, { password: 12345 }, [], 'null']) {
      const res = await postReauth(r.token, payload);
      expect(res.statusCode).toBe(400);
      expect(res.body).toBe(VALIDATION_FAILED_BODY);
    }
    const unreadable = await postReauth(r.token, '{"password":', 'application/json');
    expect(unreadable.statusCode).toBe(400);

    for (const [payload, type] of [
      [{ password: r.password }, 'application/json'],
      ['{"password":', 'application/json'],
      ['password', 'text/plain'],
    ] as const) {
      const res = await postReauth(undefined, payload, type);
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(SESSION_UNAUTHENTICATED_BODY);
    }
  });

  test('TC-038 15 分に 10 回を超えた 11 回目は正しいパスワードでも 429 で何も書かず、ほかの住民と次の窓では通る', async () => {
    // 15 分の窓（UNIX 時刻 0 から切る）の始まりの 1 分あとに合わせ、11 回をどれも同じ窓に入れる。
    const now = t.clock.now().getTime();
    t.clock.set(new Date((Math.floor(now / (15 * MINUTE)) + 1) * 15 * MINUTE + MINUTE));
    const r = await loggedInResident(t);
    const other = await loggedInResident(t);
    for (let i = 0; i < 9; i++) {
      expect((await postReauth(r.token, { password: newPassword() })).statusCode).toBe(401);
    }
    expect((await postReauth(r.token, { password: r.password })).statusCode).toBe(204);
    const reauthBefore = await reauthAt(r);

    t.clock.advance(SECOND);
    const limited = await postReauth(r.token, { password: r.password });
    expect(limited.statusCode).toBe(429);
    expect(JSON.parse(limited.body).error.code).toBe('rate_limited');
    expect(await reauthAt(r)).toBe(reauthBefore);
    // 読めない本文も数えて 429（本文を読む前に数える）。
    expect((await postReauth(r.token, '{"password":')).statusCode).toBe(429);

    expect((await postReauth(other.token, { password: other.password })).statusCode).toBe(204);

    t.clock.advance(15 * MINUTE);
    const next = await postReauth(r.token, { password: r.password });
    expect(next.statusCode).toBe(204);
    expect(await reauthAt(r)).toBe(t.clock.now().getTime());
  });
});
