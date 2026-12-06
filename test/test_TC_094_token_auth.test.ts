import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { sessionTokenHash } from '../src/domain/auth/sessions.js';
import {
  REAUTHENTICATION_REQUIRED_BODY,
  SESSION_REQUIRED_BODY,
  UNAUTHENTICATED_BODY,
  VALIDATION_FAILED_BODY,
} from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp, newPassword, postRegistration, registrationBody } from './helpers/app.js';
import {
  TEST_HOST,
  TEST_ORIGIN,
  authed,
  issuedToken,
  postSessionToken,
  sessionRowOf,
  sessionRowOfToken,
} from './helpers/sessions.js';
import {
  type VerifiedRegistration,
  buildTestWorker,
  login,
  postAuthRequest,
  postPasswordReset,
  registerVerifyLogin,
  resetLinkToken,
} from './helpers/verified.js';

// TC-094（FR-130, NFR-013、API）: トークンで認証が通る・断る条件（ADR-0116 の D1・D8〜D10、YGO-157）。
// - 発行（POST /api/v1/session-tokens）は 200 `{"token":"<値>"}`・no-store・Set-Cookie なし。失敗はログインと同じ。
// - `Authorization: Bearer <値>` で、Cookie なしに認証の要る経路が同じ住民として通る。状態を変える要求も、`Origin` なしか
//   要求の `Host` と同じ起点で通り、独自ヘッダは要らない。
// - 期限（操作なし 30 日・発行から 90 日）・取り消し・ログアウト・パスワードの再設定と変更で無効にしたセッションのトークンと、
//   壊れた・知らないトークン・`Bearer <値>` の形でない `Authorization` は、どれも同じ本文の 401 `unauthenticated`。
// - 再認証の要る操作は、そのトークンのセッションで直近 10 分以内に再認証したときだけ受ける。
// - DB にトークンの値そのものがない。退去での無効化は M6。
// 値はどれも偽物（example.com・town.example.invalid・文書用の IP・住所のプールの住所）。

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const T0 = new Date(TEST_START).getTime();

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

let nextAddress = 1500;

/** 確認まで済ませた住民（Cookie のセッション 1 つ）と、同じ住民のトークン。 */
async function residentWithToken(): Promise<VerifiedRegistration & { token: string; residentId: string }> {
  const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[nextAddress++]!);
  const token = issuedToken(await postSessionToken(t, { email: a.body.email, password: a.body.password }));
  const row = await sessionRowOfToken(t.db, token);
  return { ...a, token, residentId: row!.resident_id };
}

const getMe = (token: string, extra: Partial<Parameters<typeof authed>[1]> = {}) =>
  authed(t, { method: 'GET', url: '/api/v1/me', token, ...extra });

async function expectRejected(token: string, label: string): Promise<void> {
  const res = await getMe(token);
  expect(res.statusCode, label).toBe(401);
  expect(res.body, label).toBe(SESSION_REQUIRED_BODY);
}

async function sessionsTotal(): Promise<number> {
  const r = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM sessions');
  return r.rows[0]!.n;
}

async function passwordHashOf(residentId: string): Promise<string> {
  const r = await t.db.query<{ password_hash: string }>('SELECT password_hash FROM credentials WHERE resident_id = $1', [
    residentId,
  ]);
  return r.rows[0]!.password_hash;
}

describe('TC-094 トークンの認証', () => {
  test('TC-094 発行: 200 `{"token"}`・no-store・Set-Cookie なし。行は値の SHA-256 で、時刻はどれも今', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[nextAddress++]!);
    t.clock.set(new Date(T0 + 7 * MIN));
    const cookieRowBefore = await sessionRowOf(t.db, a.cookie);
    // 要求に Cookie があっても読まず、そのセッションに触れない（D8 [assumed]）。
    const res = await postSessionToken(t, { email: a.body.email, password: a.body.password }, undefined, { cookie: a.cookie });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(Object.keys(res.json())).toEqual(['token']);
    const token = issuedToken(res);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const row = (await sessionRowOfToken(t.db, token))!;
    expect(row).toBeDefined();
    expect(row.token_hash.equals(sessionTokenHash(token))).toBe(true);
    expect(row.resident_id).toBe(cookieRowBefore!.resident_id);
    expect(row.id).not.toBe(cookieRowBefore!.id);
    for (const at of [row.created_at, row.last_seen_at, row.reauthenticated_at]) expect(at.getTime()).toBe(T0 + 7 * MIN);
    expect(row.expires_at.getTime()).toBe(T0 + 7 * MIN + 30 * DAY);
    expect(row.invalidated_at).toBeNull();
    const last = await t.db.query<{ last_login_at: Date }>('SELECT last_login_at FROM residents WHERE id = $1', [row.resident_id]);
    expect(last.rows[0]!.last_login_at.getTime()).toBe(T0 + 7 * MIN);
    expect(await sessionRowOf(t.db, a.cookie)).toEqual(cookieRowBefore);
  });

  test('TC-094 発行の失敗はログインと同じ（パスワードが違う・確認が済んでいないは同じ 401、形の違いは 400）で、行を作らない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[nextAddress++]!);
    const unverified = registrationBody(ADDRESS_POOL[nextAddress++]!);
    expect((await postRegistration(t, unverified)).statusCode).toBe(201);
    const before = await sessionsTotal();
    const cases = [
      { email: a.body.email, password: newPassword() },
      { email: unverified.email, password: unverified.password },
      { email: 'nobody@example.com', password: newPassword() },
    ];
    for (const payload of cases) {
      const viaToken = await postSessionToken(t, payload);
      const viaLogin = await login(t, { ...a.body, ...payload });
      expect(viaToken.statusCode).toBe(401);
      expect(viaToken.body).toBe(UNAUTHENTICATED_BODY);
      expect(viaToken.body).toBe(viaLogin.body);
      expect(viaToken.headers['set-cookie']).toBeUndefined();
    }
    for (const payload of ['{not json', '[]', {}, { email: a.body.email }, { email: ' ', password: 'x' }]) {
      const res = await postSessionToken(t, payload);
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
      if (typeof payload !== 'string') expect(res.body).toBe(VALIDATION_FAILED_BODY);
    }
    expect(await sessionsTotal()).toBe(before);
  });

  test('TC-094 Bearer で認証の要る経路が Cookie と同じ住民として通り、状態を変える要求も Origin なし・同じ起点で通る（独自ヘッダなし）', async () => {
    const a = await residentWithToken();
    const byCookie = await authed(t, { method: 'GET', url: '/api/v1/me', cookie: a.cookie });
    const byToken = await getMe(a.token);
    expect(byToken.statusCode).toBe(200);
    expect(byToken.json()).toEqual(byCookie.json());
    // スキームの名前は大文字と小文字を問わない。
    expect((await getMe(a.token, { authorization: `bearer ${a.token}` })).statusCode).toBe(200);
    expect((await getMe(a.token, { origin: TEST_ORIGIN })).statusCode).toBe(200);

    const variants: Array<{ origin?: string; host?: string; nickname: string }> = [
      { nickname: '坂の上の住民' },
      { origin: TEST_ORIGIN, nickname: '坂の下の住民' },
      { origin: `${TEST_ORIGIN}:443`, nickname: '川べりの住民' },
      { origin: TEST_ORIGIN, host: `${TEST_HOST}:443`, nickname: '丘の上の住民' },
    ];
    for (const v of variants) {
      const res = await authed(t, {
        method: 'PATCH',
        url: '/api/v1/me',
        token: a.token,
        payload: { nickname: v.nickname },
        ...(v.origin === undefined ? {} : { origin: v.origin }),
        ...(v.host === undefined ? {} : { host: v.host }),
      });
      expect(res.statusCode, JSON.stringify(v)).toBe(200);
      expect((res.json() as { nickname: string }).nickname).toBe(v.nickname);
    }
    // 一覧には Cookie とトークンの 2 つのセッションがあり、今のセッションはトークンのもの。
    const list = await authed(t, { method: 'GET', url: '/api/v1/sessions', token: a.token });
    expect(list.statusCode).toBe(200);
    const sessions = (list.json() as { sessions: Array<{ id: string; current: boolean }> }).sessions;
    expect(sessions).toHaveLength(2);
    const current = sessions.filter((s) => s.current);
    expect(current.map((s) => s.id)).toEqual([(await sessionRowOfToken(t.db, a.token))!.id]);
  });

  test('TC-094 ログアウトと今のセッションの取り消し: トークンの要求は 204 で Set-Cookie なし、Cookie の要求は今のとおり Cookie を消す', async () => {
    const a = await residentWithToken();
    const logout = await authed(t, { method: 'DELETE', url: '/api/v1/sessions/current', token: a.token });
    expect(logout.statusCode).toBe(204);
    expect(logout.headers['set-cookie']).toBeUndefined();
    expect(await sessionRowOfToken(t.db, a.token)).toBeUndefined();
    await expectRejected(a.token, 'ログアウトしたトークン');
    expect((await authed(t, { method: 'GET', url: '/api/v1/me', cookie: a.cookie })).statusCode).toBe(200);

    const second = issuedToken(await postSessionToken(t, { email: a.body.email, password: a.body.password }));
    const id = (await sessionRowOfToken(t.db, second))!.id;
    const revoke = await authed(t, { method: 'DELETE', url: `/api/v1/sessions/${id}`, token: second });
    expect(revoke.statusCode).toBe(204);
    expect(revoke.headers['set-cookie']).toBeUndefined();
    await expectRejected(second, '自分で取り消したトークン');

    const cookieLogout = await authed(t, { method: 'DELETE', url: '/api/v1/sessions/current', cookie: a.cookie });
    expect(cookieLogout.statusCode).toBe(204);
    expect(String(cookieLogout.headers['set-cookie'])).toMatch(/^__Host-session=; Path=\/; Max-Age=0;/);
  });

  test('TC-094 期限: 操作なし 30 日・発行から 90 日を過ぎたトークンは 401', async () => {
    const idle = await residentWithToken();
    const absolute = await residentWithToken();
    t.clock.set(new Date(T0 + 30 * DAY - MIN));
    expect((await getMe(absolute.token)).statusCode).toBe(200);
    t.clock.set(new Date(T0 + 30 * DAY));
    await expectRejected(idle.token, '操作なし 30 日');
    // 使い続けても、発行から 90 日で切れる。
    for (const d of [59, 88]) {
      t.clock.set(new Date(T0 + d * DAY));
      expect((await getMe(absolute.token)).statusCode, `${d} 日目`).toBe(200);
    }
    t.clock.set(new Date(T0 + 90 * DAY - MIN));
    expect((await getMe(absolute.token)).statusCode).toBe(200);
    t.clock.set(new Date(T0 + 90 * DAY));
    await expectRejected(absolute.token, '発行から 90 日');
  });

  test('TC-094 一覧からの取り消し・パスワードの変更（Cookie 側とトークン側）・再設定の完了で、トークンは 401', async () => {
    // 一覧から Cookie のセッションで取り消す。
    const a = await residentWithToken();
    const id = (await sessionRowOfToken(t.db, a.token))!.id;
    expect((await authed(t, { method: 'DELETE', url: `/api/v1/sessions/${id}`, cookie: a.cookie })).statusCode).toBe(204);
    await expectRejected(a.token, '一覧から取り消したトークン');

    // Cookie のセッションでパスワードを変えると、トークンのセッションは消える。
    const b = await residentWithToken();
    const byCookie = await authed(t, {
      method: 'PUT',
      url: '/api/v1/me/password',
      cookie: b.cookie,
      payload: { password: newPassword() },
    });
    expect(byCookie.statusCode).toBe(204);
    await expectRejected(b.token, 'Cookie 側のパスワードの変更');
    expect((await authed(t, { method: 'GET', url: '/api/v1/me', cookie: b.cookie })).statusCode).toBe(200);

    // トークンのセッションでパスワードを変えると、Cookie のセッションは消え、トークンは残る。
    const c = await residentWithToken();
    const byToken = await authed(t, {
      method: 'PUT',
      url: '/api/v1/me/password',
      token: c.token,
      payload: { password: newPassword() },
    });
    expect(byToken.statusCode).toBe(204);
    expect((await getMe(c.token)).statusCode).toBe(200);
    expect((await authed(t, { method: 'GET', url: '/api/v1/me', cookie: c.cookie })).statusCode).toBe(401);

    // 再設定の完了で、その住民のすべてのセッションが消える。
    const d = await residentWithToken();
    expect((await postAuthRequest(t, '/api/v1/password-reset-requests', { email: d.body.email })).statusCode).toBe(202);
    for (;;) {
      const r = await worker.runOnce('mail.send');
      if (r === null) break;
      expect(r.ok).toBe(true);
    }
    const resetMail = mail.sent.filter((m) => m.to === d.body.email && m.text.includes('reset-password'));
    expect(resetMail).toHaveLength(1);
    const reset = await postPasswordReset(t, { token: resetLinkToken(resetMail[0]!.text), password: newPassword() });
    expect(reset.statusCode).toBe(204);
    await expectRejected(d.token, '再設定の完了');
  });

  test('TC-094 壊れた・知らないトークン、`Bearer <値>` の形でない Authorization は、どれも同じ本文の 401', async () => {
    const a = await residentWithToken();
    const malformed = [
      '',
      'Bearer',
      'Bearer ',
      `Bearer ${a.token.slice(0, 42)}`,
      `Bearer ${a.token}A`,
      `Bearer  ${a.token}`,
      `Bearer\t${a.token}`,
      `Basic ${a.token}`,
      `Token ${a.token}`,
      a.token,
      `Bearer ${a.token.slice(0, 42)}=`,
      `Bearer ${a.token.slice(0, 42)}+`,
      `Bearer ${'A'.repeat(43)}`,
    ];
    for (const authorization of malformed) {
      for (const method of ['GET', 'PATCH'] as const) {
        const res = await authed(t, {
          method,
          url: '/api/v1/me',
          authorization,
          ...(method === 'PATCH' ? { payload: { nickname: '名' } } : {}),
        });
        expect(res.statusCode, `${method} ${JSON.stringify(authorization)}`).toBe(401);
        expect(res.body).toBe(SESSION_REQUIRED_BODY);
      }
    }
    // 正しいトークンは通ったまま。
    expect((await getMe(a.token)).statusCode).toBe(200);
  });

  test('TC-094 再認証: 発行の直後は通り、10 分を過ぎると 401 `reauthentication_required` で何も変えない。トークンで再認証すれば通る', async () => {
    const a = await residentWithToken();
    const hash = await passwordHashOf(a.residentId);
    t.clock.set(new Date(T0 + 10 * MIN));
    for (const payload of [{ password: newPassword() }, { password: 1 }]) {
      const res = await authed(t, { method: 'PUT', url: '/api/v1/me/password', token: a.token, payload });
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(REAUTHENTICATION_REQUIRED_BODY);
    }
    expect(await passwordHashOf(a.residentId)).toBe(hash);
    expect((await authed(t, { method: 'GET', url: '/api/v1/me', cookie: a.cookie })).statusCode).toBe(200);

    const reauth = await authed(t, {
      method: 'POST',
      url: '/api/v1/sessions/current/reauthentication',
      token: a.token,
      payload: { password: a.body.password },
    });
    expect(reauth.statusCode).toBe(204);
    expect((await sessionRowOfToken(t.db, a.token))!.reauthenticated_at.getTime()).toBe(T0 + 10 * MIN);
    // Cookie のセッションの再認証の時刻は変わらない。
    expect((await sessionRowOf(t.db, a.cookie))!.reauthenticated_at.getTime()).toBe(T0);
    const changed = await authed(t, { method: 'PUT', url: '/api/v1/me/password', token: a.token, payload: { password: newPassword() } });
    expect(changed.statusCode).toBe(204);
    expect(await passwordHashOf(a.residentId)).not.toBe(hash);

    // 発行の直後（9 分）は再認証なしで通る。
    const b = await residentWithToken();
    t.clock.set(new Date(T0 + 19 * MIN));
    const fresh = issuedToken(await postSessionToken(t, { email: b.body.email, password: b.body.password }));
    t.clock.set(new Date(T0 + 28 * MIN));
    expect(
      (await authed(t, { method: 'PUT', url: '/api/v1/me/password', token: fresh, payload: { password: newPassword() } }))
        .statusCode,
    ).toBe(204);
  });

  test('TC-094 DB のどの表・列にもトークンの値そのものがない', async () => {
    const a = await residentWithToken();
    expect((await getMe(a.token)).statusCode).toBe(200);
    const cols = await t.db.query<{ table_schema: string; table_name: string; column_name: string; data_type: string }>(
      `SELECT c.table_schema, c.table_name, c.column_name, c.data_type
         FROM information_schema.columns c
         JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
        WHERE c.table_schema NOT IN ('pg_catalog', 'information_schema') AND tb.table_type = 'BASE TABLE'
          AND c.data_type IN ('text', 'character varying', 'character', 'json', 'jsonb', 'bytea')`,
    );
    expect(cols.rows.map((c) => `${c.table_name}.${c.column_name}`)).toContain('sessions.token_hash');
    const needle = Buffer.from(a.token, 'utf8');
    for (const c of cols.rows) {
      // bytea はそのまま、文字の列は UTF-8 のバイト列にして、トークンのバイト列を探す。
      const col = c.data_type === 'bytea' ? `"${c.column_name}"` : `convert_to("${c.column_name}"::text, 'UTF8')`;
      const q = `SELECT count(*)::int AS n FROM "${c.table_schema}"."${c.table_name}" WHERE position($1::bytea IN ${col}) > 0`;
      const r = await t.db.query<{ n: number }>(q, [needle]);
      expect(r.rows[0]!.n, `${c.table_schema}.${c.table_name}.${c.column_name}`).toBe(0);
    }
  });
});
