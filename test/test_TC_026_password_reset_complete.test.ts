import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { TOKEN_INVALID_BODY, UNAUTHENTICATED_BODY, VALIDATION_FAILED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import {
  TEST_START,
  type TestApp,
  buildTestApp,
  newPassword,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';
import {
  type VerifiedRegistration,
  buildTestWorker,
  getMe,
  linkToken,
  login,
  postAuthRequest,
  postPasswordReset,
  registerVerifyLogin,
  resetLinkToken,
  sessionCookieOf,
} from './helpers/verified.js';

// TC-026（FR-092）: パスワードの再設定の完了（YGO-121、api.md §7 F-02、ADR-0080 の D2・D7、ADR-0090 の D4、security.md §3.2・§3.3）。
// - 再設定のトークンは発行から 30 分で切れ（ちょうど 30 分は切れている）、1 回だけ使える。違う・切れた・使ったトークンは
//   どれも 400 `token_invalid` で、何も変わらない。
// - 完了で 204。その住民の sessions の行がすべて消え、前の Cookie は 401。ほかの住民のセッションは残る。
//   新しいパスワードでログインでき、前のパスワードは 401。
// - 規則に合わない新しいパスワードは 400 `validation_failed` で、トークンは使われず、セッションも消えない。
// - 同じトークンを同時に 2 回送っても 204 は片方だけ。退去を受け付けた住民のトークンは `token_invalid`。
// 値はどれも偽物（example.com・example.invalid・実行時に作るパスワードと鍵・文書用の IP）。

const MINUTE = 60 * 1000;
const start = new Date(TEST_START).getTime();

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let poolIndex = 500;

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

async function resident(): Promise<VerifiedRegistration & { address: string; residentId: string }> {
  const address = ADDRESS_POOL[poolIndex++]!;
  const v = await registerVerifyLogin(t, worker, mail, address);
  mail.clear();
  return { ...v, address, residentId: (await residentAt(t.db, address))! };
}

/** 再設定の依頼 → J18 を worker で動かす → メールのリンクのトークン。発行の時刻は今の偽の時計。 */
async function issueResetToken(email: string): Promise<string> {
  expect((await postAuthRequest(t, '/api/v1/password-reset-requests', { email })).statusCode).toBe(202);
  expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
  const sent = mail.sent.filter((m) => m.to === email);
  expect(sent).toHaveLength(1);
  mail.clear();
  return resetLinkToken(sent[0]!.text);
}

async function sessionCount(residentId: string): Promise<number> {
  const r = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM sessions WHERE resident_id = $1', [residentId]);
  return r.rows[0]!.n;
}

async function snapshot(residentId: string): Promise<{ hash: string; sessions: number; usedTokens: number }> {
  const c = await t.db.query<{ password_hash: string }>('SELECT password_hash FROM credentials WHERE resident_id = $1', [
    residentId,
  ]);
  const u = await t.db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM auth_tokens
      WHERE resident_id = $1 AND purpose = 'password_reset' AND used_at IS NOT NULL`,
    [residentId],
  );
  return { hash: c.rows[0]!.password_hash, sessions: await sessionCount(residentId), usedTokens: u.rows[0]!.n };
}

function expectTokenInvalid(res: { statusCode: number; body: string }): void {
  expect(res.statusCode).toBe(400);
  expect(res.body).toBe(TOKEN_INVALID_BODY);
}

describe('TC-026 再設定の完了', () => {
  test('TC-026 正しいトークンで 204、その住民の全セッションが消え、新しいパスワードでログインでき、前のパスワードは 401', async () => {
    const a = await resident();
    const other = await resident();
    // 同じ住民の 2 つ目のセッション。
    const second = await login(t, a.body);
    expect(second.statusCode).toBe(200);
    const secondCookie = sessionCookieOf(second);
    expect(await sessionCount(a.residentId)).toBe(2);

    const token = await issueResetToken(a.body.email);
    const password = newPassword();
    const res = await postPasswordReset(t, { token, password });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBeUndefined();

    expect(await sessionCount(a.residentId)).toBe(0);
    for (const cookie of [a.cookie, secondCookie]) {
      const me = await getMe(t, cookie);
      expect(me.statusCode).toBe(401);
    }
    expect((await getMe(t, other.cookie)).statusCode).toBe(200);
    expect(await sessionCount(other.residentId)).toBe(1);

    const oldLogin = await login(t, a.body);
    expect(oldLogin.statusCode).toBe(401);
    expect(oldLogin.body).toBe(UNAUTHENTICATED_BODY);
    const newLogin = await login(t, { ...a.body, password });
    expect(newLogin.statusCode).toBe(200);
    expect((await getMe(t, sessionCookieOf(newLogin))).statusCode).toBe(200);
  });

  test('TC-026 30 分の境目: ちょうど 30 分は token_invalid で何も変わらず、30 分の 1 秒前なら 204', async () => {
    const a = await resident();
    const b = await resident();
    t.clock.set(TEST_START);
    const token = await issueResetToken(a.body.email);
    const tokenB = await issueResetToken(b.body.email);
    const before = await snapshot(a.residentId);
    t.clock.set(new Date(start + 30 * MINUTE));
    expectTokenInvalid(await postPasswordReset(t, { token, password: newPassword() }));
    expect(await snapshot(a.residentId)).toEqual(before);

    t.clock.set(new Date(start + 30 * MINUTE - 1000));
    const password = newPassword();
    expect((await postPasswordReset(t, { token: tokenB, password })).statusCode).toBe(204);
    expect((await login(t, { ...b.body, password })).statusCode).toBe(200);
  });

  test('TC-026 使ったトークンの 2 回目は token_invalid で、1 回目のあとのセッションとパスワードは変わらない', async () => {
    const a = await resident();
    const token = await issueResetToken(a.body.email);
    const password = newPassword();
    expect((await postPasswordReset(t, { token, password })).statusCode).toBe(204);
    const after = await login(t, { ...a.body, password });
    expect(after.statusCode).toBe(200);
    const before = await snapshot(a.residentId);

    expectTokenInvalid(await postPasswordReset(t, { token, password: newPassword() }));
    expect(await snapshot(a.residentId)).toEqual(before);
    expect((await getMe(t, sessionCookieOf(after))).statusCode).toBe(200);
    expect((await login(t, { ...a.body, password })).statusCode).toBe(200);
  });

  test('TC-026 違うトークン・確認のトークン・空・257 文字は token_invalid で何も変わらない', async () => {
    const a = await resident();
    await issueResetToken(a.body.email);
    const before = await snapshot(a.residentId);
    // まだ使っていない確認のトークン（purpose が違うので再設定には使えない）。
    const unverified = registrationBody(ADDRESS_POOL[poolIndex++]!);
    expect((await postRegistration(t, unverified)).statusCode).toBe(201);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    const sent = mail.sent.filter((m) => m.to === unverified.email);
    expect(sent).toHaveLength(1);
    const verificationToken = linkToken(sent[0]!.text);

    const tokens = ['A'.repeat(43), verificationToken, '', 'a'.repeat(257)];
    for (const token of tokens) {
      expectTokenInvalid(await postPasswordReset(t, { token, password: newPassword() }));
    }
    expect(await snapshot(a.residentId)).toEqual(before);
  });

  test('TC-026 規則に合わない値は 400 validation_failed で、トークンは使われずセッションも消えない。そのあと同じトークンで 204', async () => {
    const a = await resident();
    const token = await issueResetToken(a.body.email);
    const before = await snapshot(a.residentId);
    for (const password of ['a'.repeat(11), 'a'.repeat(1025), 'EXAMPLE-LEAKED-PASSWORD-0001']) {
      const res = await postPasswordReset(t, { token, password });
      expect(res.statusCode).toBe(400);
      expect(res.body).toBe(VALIDATION_FAILED_BODY);
    }
    expect(await snapshot(a.residentId)).toEqual(before);
    expect((await getMe(t, a.cookie)).statusCode).toBe(200);

    const password = 'b'.repeat(12);
    expect((await postPasswordReset(t, { token, password })).statusCode).toBe(204);
    expect((await login(t, { ...a.body, password })).statusCode).toBe(200);
  });

  test('TC-026 同じトークンを同時に 2 回送ると、204 は片方だけ', async () => {
    const a = await resident();
    const token = await issueResetToken(a.body.email);
    const [p1, p2] = [newPassword(), newPassword()];
    const results = await Promise.all([postPasswordReset(t, { token, password: p1 }), postPasswordReset(t, { token, password: p2 })]);
    const statuses = results.map((r) => r.statusCode).sort();
    expect(statuses).toEqual([204, 400]);
    const winner = results[0]!.statusCode === 204 ? p1 : p2;
    const loser = winner === p1 ? p2 : p1;
    expect((await login(t, { ...a.body, password: winner })).statusCode).toBe(200);
    expect((await login(t, { ...a.body, password: loser })).statusCode).toBe(401);
    expect((await snapshot(a.residentId)).usedTokens).toBe(1);
  });

  test('TC-026 退去を受け付けた住民のトークンは token_invalid で、トークンは使われない', async () => {
    const a = await resident();
    const token = await issueResetToken(a.body.email);
    await t.db.query('UPDATE residents SET deleted_at = $2 WHERE id = $1', [a.residentId, t.clock.now()]);
    const before = await snapshot(a.residentId);
    expectTokenInvalid(await postPasswordReset(t, { token, password: newPassword() }));
    expect(await snapshot(a.residentId)).toEqual(before);
  });
});
