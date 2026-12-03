import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import {
  REAUTHENTICATION_REQUIRED_BODY,
  UNAUTHENTICATED_BODY,
  VALIDATION_FAILED_BODY,
} from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp, newPassword } from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';
import { postReauthentication, sessionCountOf, sessionRowOf } from './helpers/sessions.js';
import {
  type VerifiedRegistration,
  buildTestWorker,
  getMe,
  login,
  putMe,
  registerVerifyLogin,
  sessionCookieOf,
} from './helpers/verified.js';

// TC-030（FR-092）: パスワードの変更 `PUT /api/v1/me/password`（YGO-124、api.md §7 F-02、ADR-0090 の D4・D5・D7、
// ADR-0111、security.md §3.2・§3.3・§3.4）。
// - 再認証が要る（直近 10 分になければ 401 `reauthentication_required` で何も変えない）。
// - 12 文字未満・1,024 文字を超える・辞書にあるパスワードは同じ 400 `validation_failed` で何も変えない。12 文字ちょうどは通る。
// - 変えると 204。同じ住民の今のセッションのほかの行が消え（前の Cookie は 401）、今のセッションとほかの住民のセッションは残る。
//   新しいパスワードでログインでき、前のパスワードは 401。保存するのは Argon2id のハッシュ（PHC の文字列）だけ。
// 値はどれも偽物（example.com・example.invalid・実行時に作るパスワード・文書用の IP）。

const MINUTE = 60 * 1000;
const start = new Date(TEST_START).getTime();

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let poolIndex = 1300;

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

async function resident(): Promise<VerifiedRegistration & { residentId: string }> {
  const address = ADDRESS_POOL[poolIndex++]!;
  const v = await registerVerifyLogin(t, worker, mail, address);
  return { ...v, residentId: (await residentAt(t.db, address))! };
}

async function passwordHashOf(residentId: string): Promise<string> {
  const r = await t.db.query<{ password_hash: string }>('SELECT password_hash FROM credentials WHERE resident_id = $1', [
    residentId,
  ]);
  return r.rows[0]!.password_hash;
}

describe('TC-030 パスワードの変更', () => {
  test('TC-030 再認証が直近 10 分になければ 401 reauthentication_required で何も変えず、再認証のあとは 204', async () => {
    const a = await resident();
    const second = sessionCookieOf(await login(t, a.body));
    const hash = await passwordHashOf(a.residentId);
    t.clock.set(new Date(start + 10 * MINUTE));
    const res = await putMe(t, '/api/v1/me/password', { password: newPassword() }, a.cookie);
    expect(res.statusCode).toBe(401);
    expect(res.body).toBe(REAUTHENTICATION_REQUIRED_BODY);
    expect(await passwordHashOf(a.residentId)).toBe(hash);
    expect(await sessionCountOf(t.db, a.residentId)).toBe(2);
    expect((await getMe(t, second)).statusCode).toBe(200);

    expect((await postReauthentication(t, { password: a.body.password }, a.cookie)).statusCode).toBe(204);
    const password = newPassword();
    expect((await putMe(t, '/api/v1/me/password', { password }, a.cookie)).statusCode).toBe(204);
    expect((await login(t, { ...a.body, password })).statusCode).toBe(200);
  });

  test('TC-030 12 文字未満・1,024 文字を超える・辞書にあるパスワードは 400 validation_failed で何も変えず、12 文字ちょうどは 204', async () => {
    const a = await resident();
    const second = sessionCookieOf(await login(t, a.body));
    const hash = await passwordHashOf(a.residentId);
    for (const password of ['a'.repeat(11), 'あ'.repeat(11), 'a'.repeat(1025), 'EXAMPLE-LEAKED-PASSWORD-0001']) {
      const res = await putMe(t, '/api/v1/me/password', { password }, a.cookie);
      expect(res.statusCode, password.slice(0, 20)).toBe(400);
      expect(res.body).toBe(VALIDATION_FAILED_BODY);
    }
    expect(await passwordHashOf(a.residentId)).toBe(hash);
    expect(await sessionCountOf(t.db, a.residentId)).toBe(2);
    expect((await getMe(t, second)).statusCode).toBe(200);
    expect((await login(t, a.body)).statusCode).toBe(200);

    const password = 'b'.repeat(12);
    expect((await putMe(t, '/api/v1/me/password', { password }, a.cookie)).statusCode).toBe(204);
    expect((await login(t, { ...a.body, password })).statusCode).toBe(200);
  });

  test('TC-030 変えると 204 で、今のセッションのほかが消え、新しいパスワードでログインでき前のパスワードは 401', async () => {
    const a = await resident();
    const other = await resident();
    const second = sessionCookieOf(await login(t, a.body));
    const third = sessionCookieOf(await login(t, a.body));
    expect(await sessionCountOf(t.db, a.residentId)).toBe(3);
    const current = await sessionRowOf(t.db, a.cookie);

    const password = newPassword();
    const res = await putMe(t, '/api/v1/me/password', { password }, a.cookie);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBeUndefined();

    // 今のセッションだけが残る（行は消し、invalidated_at は付けない）。
    expect(await sessionCountOf(t.db, a.residentId)).toBe(1);
    expect(await sessionRowOf(t.db, a.cookie)).toEqual(current);
    expect((await getMe(t, a.cookie)).statusCode).toBe(200);
    for (const cookie of [second, third]) {
      expect(await sessionRowOf(t.db, cookie)).toBeUndefined();
      expect((await getMe(t, cookie)).statusCode).toBe(401);
    }
    // ほかの住民のセッションは残る。
    expect(await sessionCountOf(t.db, other.residentId)).toBe(1);
    expect((await getMe(t, other.cookie)).statusCode).toBe(200);

    // 保存するのは Argon2id のハッシュだけ。
    const hash = await passwordHashOf(a.residentId);
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).not.toContain(password);

    const oldLogin = await login(t, a.body);
    expect(oldLogin.statusCode).toBe(401);
    expect(oldLogin.body).toBe(UNAUTHENTICATED_BODY);
    expect((await login(t, { ...a.body, password })).statusCode).toBe(200);
    // ほかの住民のパスワードは変わらない。
    expect((await login(t, other.body)).statusCode).toBe(200);
  });
});
