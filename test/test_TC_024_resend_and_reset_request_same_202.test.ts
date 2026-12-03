import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { tokenHash } from '../src/domain/auth/tokens.js';
import { RESET_SUBJECT } from '../src/jobs/handlers/mail-send.js';
import type { Worker } from '../src/worker.js';
import {
  TEST_START,
  type TestApp,
  buildTestApp,
  mailJobs,
  newEmail,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';
import { buildTestWorker, postAuthRequest, registerVerifyLogin, resetLinkToken } from './helpers/verified.js';

// TC-024（FR-092）: 確認のメールの送り直し `POST /api/v1/email-verification-requests` と再設定の依頼
// `POST /api/v1/password-reset-requests`（YGO-120、api.md §7 F-02・ADR-0080 の D4・D7・ADR-0087 の D2）。
// アドレスがない・確認済み・未確認・期限切れのどれでも同じ 202 と同じ本文で、J18 `mail.send` は送るときだけ積む。
// 再設定の依頼は 30 分の再設定のトークンを作り、J18 を worker で動かすと再設定のリンクのメールが 1 通届く。
// 値はどれも偽物（example.com・example.invalid・実行時に作るパスワードと鍵・文書用の IP）。メールはモックだけ。

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const start = new Date(TEST_START).getTime();
const RESEND = '/api/v1/email-verification-requests' as const;
const RESET = '/api/v1/password-reset-requests' as const;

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
  purpose: string;
  created_at: Date;
  expires_at: Date;
  used_at: Date | null;
  token_hash: Buffer;
  mail_token_encrypted: Buffer | null;
  mail_token_key_version: number | null;
}

async function tokensOf(residentId: string, purpose: string): Promise<TokenRow[]> {
  const r = await t.db.query<TokenRow>(
    `SELECT id, purpose, created_at, expires_at, used_at, token_hash, mail_token_encrypted, mail_token_key_version
       FROM auth_tokens WHERE resident_id = $1 AND purpose = $2 ORDER BY created_at, id`,
    [residentId, purpose],
  );
  return r.rows;
}

/** 応答の比べる部分（状態コード・本文の文字列・Cache-Control・Set-Cookie の有無）。 */
function shape(res: LightMyRequestResponse): unknown {
  return {
    status: res.statusCode,
    body: res.body,
    cacheControl: res.headers['cache-control'],
    setCookie: res.headers['set-cookie'] ?? null,
  };
}

/** 登録だけして確認しない（その登録の J18 は消す）。 */
async function registerUnverified(address: string): Promise<{ email: string; residentId: string }> {
  const body = registrationBody(address);
  expect((await postRegistration(t, body)).statusCode).toBe(201);
  await t.db.query('DELETE FROM pgboss.job');
  return { email: body.email, residentId: (await residentAt(t.db, address))! };
}

async function runAllMailJobs(): Promise<void> {
  for (;;) {
    const r = await worker.runOnce('mail.send');
    if (r === null) return;
    expect(r.ok).toBe(true);
  }
}

describe('TC-024 確認のメールの送り直し', () => {
  test('TC-024 アドレスがない・確認済み・未確認・期限切れのどれでも同じ 202 と同じ本文で、J18 は未確認のときだけ積む', async () => {
    // 期限切れ: 始まりの時刻に登録し、24 時間進める。
    const expired = await registerUnverified(ADDRESS_POOL[100]!);
    t.clock.set(new Date(start + DAY));
    const verified = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[101]!);
    await t.db.query('DELETE FROM pgboss.job');
    const unverified = await registerUnverified(ADDRESS_POOL[102]!);

    const responses = {
      missing: await postAuthRequest(t, RESEND, { email: newEmail() }),
      verified: await postAuthRequest(t, RESEND, { email: verified.body.email }),
      unverified: await postAuthRequest(t, RESEND, { email: unverified.email }),
      expired: await postAuthRequest(t, RESEND, { email: expired.email }),
    };
    const expected = {
      status: 202,
      body: JSON.stringify({ status: 'accepted' }),
      cacheControl: 'no-store',
      setCookie: null,
    };
    for (const [name, res] of Object.entries(responses)) {
      expect(shape(res), name).toEqual(expected);
    }

    const jobs = await mailJobs(t.db);
    expect(jobs).toHaveLength(1);
    const rows = await tokensOf(unverified.residentId, 'email_verification');
    expect(rows).toHaveLength(1);
    expect(jobs[0]!.data).toEqual({ kind: 'email_verification', auth_token_id: rows[0]!.id });
    const dumped = JSON.stringify(jobs);
    for (const secret of [unverified.email, verified.body.email, expired.email]) {
      expect(dumped).not.toContain(secret);
    }
    // 期限切れの登録には新しい行を作らない（登録の行だけ）。
    expect(await tokensOf(expired.residentId, 'email_verification')).toHaveLength(1);
  });
});

describe('TC-024 パスワードの再設定の依頼', () => {
  test('TC-024 アドレスがない・未確認・確認済みのどれでも同じ 202 と同じ本文で、J18 は確認済みのときだけ積み、期限は 30 分', async () => {
    const verified = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[200]!);
    await t.db.query('DELETE FROM pgboss.job');
    const unverified = await registerUnverified(ADDRESS_POOL[201]!);
    const verifiedId = (await residentAt(t.db, ADDRESS_POOL[200]!))!;
    t.clock.set(new Date(start + HOUR));

    const responses = {
      missing: await postAuthRequest(t, RESET, { email: newEmail() }),
      unverified: await postAuthRequest(t, RESET, { email: unverified.email }),
      verified: await postAuthRequest(t, RESET, { email: verified.body.email }),
    };
    const first = shape(responses.missing);
    expect(first).toEqual({
      status: 202,
      body: JSON.stringify({ status: 'accepted' }),
      cacheControl: 'no-store',
      setCookie: null,
    });
    for (const [name, res] of Object.entries(responses)) {
      expect(shape(res), name).toEqual(first);
    }

    const jobs = await mailJobs(t.db);
    expect(jobs).toHaveLength(1);
    const rows = await tokensOf(verifiedId, 'password_reset');
    expect(rows).toHaveLength(1);
    expect(jobs[0]!.data).toEqual({ kind: 'password_reset', auth_token_id: rows[0]!.id });
    expect(JSON.stringify(jobs)).not.toContain(verified.body.email);
    expect(rows[0]!.created_at.getTime()).toBe(start + HOUR);
    expect(rows[0]!.expires_at.getTime()).toBe(start + HOUR + 30 * 60 * 1000);
    expect(await tokensOf(unverified.residentId, 'password_reset')).toHaveLength(0);
  });

  test('TC-024 2 回依頼すると前の使っていない行は消えて 1 行だけ残り、J18 を動かすとモックに再設定のリンクのメールが 1 通だけ届く', async () => {
    const address = ADDRESS_POOL[300]!;
    const verified = await registerVerifyLogin(t, worker, mail, address);
    const residentId = (await residentAt(t.db, address))!;
    await t.db.query('DELETE FROM pgboss.job');
    mail.clear();

    expect((await postAuthRequest(t, RESET, { email: verified.body.email })).statusCode).toBe(202);
    const before = await tokensOf(residentId, 'password_reset');
    expect(before).toHaveLength(1);
    t.clock.set(new Date(start + 60 * 1000));
    expect((await postAuthRequest(t, RESET, { email: verified.body.email.toUpperCase() })).statusCode).toBe(202);
    const after = await tokensOf(residentId, 'password_reset');
    expect(after).toHaveLength(1);
    expect(after[0]!.id).not.toBe(before[0]!.id);
    expect(await mailJobs(t.db)).toHaveLength(2);

    // 1 つめの J18 の行は消えているので送らず、2 つめだけが送る。
    await runAllMailJobs();
    expect(mail.sent).toHaveLength(1);
    const sent = mail.sent[0]!;
    expect(sent.to).toBe(verified.body.email);
    expect(sent.subject).toBe(RESET_SUBJECT);
    const token = resetLinkToken(sent.text);
    expect(tokenHash(token, t.resetTokenSigningKey).equals(after[0]!.token_hash)).toBe(true);
    expect(sent.text).not.toContain(address);
    expect(sent.text).toContain('（JST）');

    const sentRow = (await tokensOf(residentId, 'password_reset'))[0]!;
    expect(sentRow.mail_token_encrypted).toBeNull();
    expect(sentRow.mail_token_key_version).toBeNull();
    expect(sentRow.used_at).toBeNull();
  });
});
