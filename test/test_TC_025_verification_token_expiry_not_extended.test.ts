import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { TOKEN_INVALID_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp, mailJobs, postRegistration, registrationBody } from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';
import { buildTestWorker, linkToken, postAuthRequest, verify } from './helpers/verified.js';

// TC-025（FR-092）: 確認のトークンは登録から 24 時間で切れ、送り直しても延びない（YGO-120、ADR-0087 の D2、api.md §7 F-02）。
// 送り直しで前のトークンは消え（400 `token_invalid`）、新しいトークンで確認が済む。使った・違うトークンも 400 `token_invalid`。
// 期限を過ぎた登録への送り直しは 202 で、J18 も新しい行も作らない。
// 値はどれも偽物（example.com・example.invalid・実行時に作るパスワードと鍵・文書用の IP）。メールはモックだけ。

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const start = new Date(TEST_START).getTime();
const RESEND = '/api/v1/email-verification-requests' as const;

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

interface TokenRow {
  id: string;
  expires_at: Date;
}

async function verificationRows(residentId: string): Promise<TokenRow[]> {
  const r = await t.db.query<TokenRow>(
    `SELECT id, expires_at FROM auth_tokens WHERE resident_id = $1 AND purpose = 'email_verification' ORDER BY created_at, id`,
    [residentId],
  );
  return r.rows;
}

/** J18 を 1 つ動かし、その宛先に届いた確認のメールのリンクのトークンを返す。 */
async function sendAndReadToken(email: string): Promise<string> {
  mail.clear();
  expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
  const sent = mail.sent.filter((m) => m.to === email);
  expect(sent).toHaveLength(1);
  return linkToken(sent[0]!.text);
}

async function register(address: string): Promise<{ email: string; residentId: string }> {
  const body = registrationBody(address);
  expect((await postRegistration(t, body)).statusCode).toBe(201);
  return { email: body.email, residentId: (await residentAt(t.db, address))! };
}

function expectTokenInvalid(res: { statusCode: number; body: string }): void {
  expect(res.statusCode).toBe(400);
  expect(res.body).toBe(TOKEN_INVALID_BODY);
}

test('TC-025 送り直した行の期限は登録の行と同じ時刻で、消えたトークン・使ったトークン・違うトークンは 400 token_invalid', async () => {
  const r = await register(ADDRESS_POOL[10]!);
  const tokenA = await sendAndReadToken(r.email);
  const [registered] = await verificationRows(r.residentId);
  expect(registered!.expires_at.getTime()).toBe(start + DAY);

  t.clock.set(new Date(start + 3 * HOUR));
  expect((await postAuthRequest(t, RESEND, { email: r.email })).statusCode).toBe(202);
  const tokenB = await sendAndReadToken(r.email);
  expect(tokenB).not.toBe(tokenA);
  const rows = await verificationRows(r.residentId);
  expect(rows).toHaveLength(1);
  expect(rows[0]!.id).not.toBe(registered!.id);
  expect(rows[0]!.expires_at.getTime()).toBe(registered!.expires_at.getTime());

  expectTokenInvalid(await verify(t, tokenA));
  expectTokenInvalid(await verify(t, randomBytes(32).toString('base64url')));
  expect((await verify(t, tokenB)).statusCode).toBe(204);
  expectTokenInvalid(await verify(t, tokenB));
});

test('TC-025 送り直したトークンも登録からちょうど 24 時間で切れ、1 ms 前なら通る', async () => {
  const atLimit = await register(ADDRESS_POOL[20]!);
  const justBefore = await register(ADDRESS_POOL[21]!);
  await t.db.query('DELETE FROM pgboss.job');

  t.clock.set(new Date(start + 23 * HOUR));
  expect((await postAuthRequest(t, RESEND, { email: atLimit.email })).statusCode).toBe(202);
  const tokenAtLimit = await sendAndReadToken(atLimit.email);
  expect((await postAuthRequest(t, RESEND, { email: justBefore.email })).statusCode).toBe(202);
  const tokenJustBefore = await sendAndReadToken(justBefore.email);

  t.clock.set(new Date(start + DAY - 1));
  expect((await verify(t, tokenJustBefore)).statusCode).toBe(204);
  t.clock.set(new Date(start + DAY));
  expectTokenInvalid(await verify(t, tokenAtLimit));
});

test('TC-025 期限を過ぎた登録への送り直しは 202 で、J18 も新しい行も作らない', async () => {
  const r = await register(ADDRESS_POOL[30]!);
  const [registered] = await verificationRows(r.residentId);
  await t.db.query('DELETE FROM pgboss.job');

  t.clock.set(new Date(start + DAY));
  const res = await postAuthRequest(t, RESEND, { email: r.email });
  expect(res.statusCode).toBe(202);
  expect(res.json()).toEqual({ status: 'accepted' });
  expect(await mailJobs(t.db)).toHaveLength(0);
  expect(await verificationRows(r.residentId)).toEqual([registered]);
});
