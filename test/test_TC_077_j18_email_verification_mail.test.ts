import { randomUUID } from 'node:crypto';
import PgBoss from 'pg-boss';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { FAKE_KEY_PREFIX } from '../src/adapters/keys/index.js';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { tokenHash } from '../src/domain/auth/tokens.js';
import { createEnqueue, type Enqueue, type MailSendPayload } from '../src/jobs/enqueue.js';
import { M1_HANDLERS } from '../src/jobs/handlers/index.js';
import { MailKindNotImplementedError, mailSend } from '../src/jobs/handlers/mail-send.js';
import { buildWorker, type Worker } from '../src/worker.js';
import {
  TEST_START,
  type TestApp,
  buildTestApp,
  mailJobs,
  postRegistration,
  registrationBody,
  type RegistrationBody,
} from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';

// TC-077（NFR-061, FR-091、部品）: J18 `mail.send` の `email_verification`（YGO-096、async.md §4 J18・ADR-0087・ADR-0102 の D7）。
// 登録（YGO-094）が積んだ J18 を worker（YGO-084）が動かし、モックのメールのアダプタ（YGO-083）に確認のリンクのメールを
// 1 通送って mail_token_* を NULL にすること、送らない場合（送った・期限・使った・種類が違う・行がない）、送るのが失敗した
// ときの再試行と、トークンとメールアドレスがジョブとログに出ないことを確かめる。リンクのトークンで確認を済ませること
// （TC-020）と再試行が尽きたときの mail_failed（TC-028）は確かめない。
// 鍵は web と worker で同じ偽の鍵輪（EXAMPLE_KEY_DO_NOT_USE:email:1）。値は偽物（example.com・example.invalid）。

const DAY = 24 * 60 * 60 * 1000;
const start = new Date(TEST_START).getTime();
const BASE_URL = 'https://town.example.invalid';

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let boss: PgBoss;
let enqueue: Enqueue;
let logged: string[];

beforeAll(async () => {
  t = await buildTestApp();
  worker = await buildWorker({
    env: {
      APP_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL,
      LETTER_KEYRING: [FAKE_KEY_PREFIX, 'letter', '1'].join(':'),
      LETTER_KEY_CURRENT_VERSION: '1',
      EMAIL_KEYRING: [FAKE_KEY_PREFIX, 'email', '1'].join(':'),
      EMAIL_KEY_CURRENT_VERSION: '1',
      PUBLIC_BASE_URL: BASE_URL,
    },
    handlers: M1_HANDLERS,
    clock: t.clock,
    supervise: false,
  });
  mail = worker.deps.mail as MockMailAdapter;
  // start() はしない。send は渡した接続だけを使う。
  boss = new PgBoss({ connectionString: process.env.DATABASE_URL, migrate: false, supervise: false, schedule: false });
  enqueue = createEnqueue(boss);
});

afterAll(async () => {
  await worker.stop();
  await t.close();
});

beforeEach(async () => {
  await t.db.query('DELETE FROM pgboss.job');
  t.clock.set(TEST_START);
  mail.clear();
  logged = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

type TokenRow = {
  id: string;
  token_hash: Buffer;
  expires_at: Date;
  mail_token_encrypted: Buffer | null;
  mail_token_key_version: number | null;
};

interface Registered {
  body: RegistrationBody;
  residentId: string;
  token: TokenRow;
  jobId: string;
}

async function register(address: string): Promise<Registered> {
  const body = registrationBody(address);
  expect((await postRegistration(t, body)).statusCode).toBe(201);
  const residentId = (await residentAt(t.db, address))!;
  const token = await tokenRow(residentId);
  const jobs = (await mailJobs(t.db)).filter((j) => j.data.auth_token_id === token.id);
  expect(jobs).toHaveLength(1);
  return { body, residentId, token, jobId: jobs[0]!.id };
}

async function tokenRow(residentId: string): Promise<TokenRow> {
  const r = await t.db.query<TokenRow>(
    'SELECT id, token_hash, expires_at, mail_token_encrypted, mail_token_key_version FROM auth_tokens WHERE resident_id = $1',
    [residentId],
  );
  expect(r.rows).toHaveLength(1);
  return r.rows[0]!;
}

async function jobRow(id: string): Promise<{ state: string; data: unknown; output: unknown }> {
  const r = await t.db.query<{ state: string; data: unknown; output: unknown }>(
    'SELECT state, data, output FROM pgboss.job WHERE id = $1',
    [id],
  );
  expect(r.rows).toHaveLength(1);
  return r.rows[0]!;
}

function linkToken(text: string): string {
  const m = /^https:\/\/town\.example\.invalid\/verify-email#token=([A-Za-z0-9_-]{43})$/m.exec(text);
  expect(m).not.toBeNull();
  return m![1]!;
}

function expectCleared(row: TokenRow): void {
  expect(row.mail_token_encrypted).toBeNull();
  expect(row.mail_token_key_version).toBeNull();
}

describe('TC-077 J18 確認のメール（email_verification）', () => {
  test('TC-077 登録が積んだ J18 で、登録のアドレスに確認のリンクのメールが 1 通届き、送ったあと mail_token_* が NULL', async () => {
    const r = await register(ADDRESS_POOL[9001]!);
    expect(await worker.runOnce('mail.send')).toEqual({ id: r.jobId, name: 'mail.send', ok: true });

    expect(mail.sent).toHaveLength(1);
    const m = mail.sent[0]!;
    expect(m.to).toBe(r.body.email);
    expect(m.subject).toBe('夕暮ヶ丘三丁目 メールアドレスの確認');
    const token = linkToken(m.text);
    expect(tokenHash(token, t.resetTokenSigningKey).equals(r.token.token_hash)).toBe(true);
    // 期限は登録から 24 時間（ADR-0087 の D1）を JST で。
    expect(r.token.expires_at.getTime()).toBe(start + DAY);
    expect(m.text).toContain('2026-12-02 09:00（JST）');
    // 住所・年齢・誕生日を載せない。
    expect(m.text).not.toContain(r.body.address);
    expect(m.text).not.toContain(r.body.birthday);
    expect(m.text).not.toMatch(/30 ?歳/);

    expectCleared(await tokenRow(r.residentId));
    expect((await jobRow(r.jobId)).state).toBe('completed');
  });

  test('TC-077 同じ行の J18 をもう一度動かしてもメールは増えない', async () => {
    const r = await register(ADDRESS_POOL[9002]!);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    expect(mail.sent).toHaveLength(1);
    const again = await enqueue(t.db, { name: 'mail.send', data: { kind: 'email_verification', auth_token_id: r.token.id } });
    expect(again).toEqual(expect.any(String));
    expect(await worker.runOnce('mail.send')).toEqual({ id: again, name: 'mail.send', ok: true });
    expect(mail.sent).toHaveLength(1);
  });

  test('TC-077 登録からちょうど 24 時間で動くと送らずに mail_token_* を NULL にし、24 時間の 1 ミリ秒前なら送る', async () => {
    const late = await register(ADDRESS_POOL[9003]!);
    t.clock.set(new Date(start + DAY));
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    expect(mail.sent).toHaveLength(0);
    expectCleared(await tokenRow(late.residentId));

    t.clock.set(TEST_START);
    const justInTime = await register(ADDRESS_POOL[9004]!);
    t.clock.set(new Date(start + DAY - 1));
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.to).toBe(justInTime.body.email);
    expectCleared(await tokenRow(justInTime.residentId));
  });

  test('TC-077 使ったトークンと、purpose が kind と違う行には送らず、mail_token_* を NULL にする', async () => {
    const used = await register(ADDRESS_POOL[9005]!);
    await t.db.query('UPDATE auth_tokens SET used_at = $2 WHERE id = $1', [used.token.id, new Date(start)]);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    expectCleared(await tokenRow(used.residentId));

    const other = await register(ADDRESS_POOL[9006]!);
    await t.db.query(`UPDATE auth_tokens SET purpose = 'password_reset' WHERE id = $1`, [other.token.id]);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    expectCleared(await tokenRow(other.residentId));

    expect(mail.sent).toHaveLength(0);
  });

  test('TC-077 auth_tokens にない ID の J18 は、送らずに成功で終わる', async () => {
    const id = await enqueue(t.db, { name: 'mail.send', data: { kind: 'email_verification', auth_token_id: randomUUID() } });
    expect(await worker.runOnce('mail.send')).toEqual({ id, name: 'mail.send', ok: true });
    expect(mail.sent).toHaveLength(0);
  });

  test('TC-077 アダプタが失敗すると J18 は retry になり、出力は例外の名前だけで、mail_token_* は残る', async () => {
    const r = await register(ADDRESS_POOL[9007]!);
    class ExampleMailFailure extends Error {
      constructor() {
        super('example failure');
        this.name = 'ExampleMailFailure';
      }
    }
    vi.spyOn(mail, 'send').mockRejectedValueOnce(new ExampleMailFailure());
    expect(await worker.runOnce('mail.send')).toEqual({ id: r.jobId, name: 'mail.send', ok: false });
    const job = await jobRow(r.jobId);
    expect(job.state).toBe('retry');
    expect(job.output).toEqual({ error: 'ExampleMailFailure' });
    const row = await tokenRow(r.residentId);
    expect(row.mail_token_encrypted).not.toBeNull();
    expect(row.mail_token_key_version).toBe(1);
    expect(mail.sent).toHaveLength(0);
  });

  test('TC-077 ジョブの data・output とログに、トークンとメールアドレスが出ない', async () => {
    const ok = await register(ADDRESS_POOL[9008]!);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    const token = linkToken(mail.sent[0]!.text);

    const failing = await register(ADDRESS_POOL[9009]!);
    vi.spyOn(mail, 'send').mockRejectedValueOnce(new Error('example failure'));
    expect((await worker.runOnce('mail.send'))!.ok).toBe(false);

    const all = await t.db.query<{ data: unknown; output: unknown }>(`SELECT data, output FROM pgboss.job WHERE name = 'mail.send'`);
    const dumped = JSON.stringify(all.rows) + logged.join('\n');
    for (const secret of [token, ok.body.email, failing.body.email]) {
      expect(dumped).not.toContain(secret);
    }
  });

  test('TC-077 決まった 5 種類のほかの kind は MailKindNotImplementedError で失敗し、送らず mail_token_* も変えない', async () => {
    const r = await register(ADDRESS_POOL[9010]!);
    // 積む口は決まった 5 種類のほかの kind を断る（TC-071）ので、ハンドラを直接呼ぶ。
    const meta = { id: randomUUID(), name: 'mail.send', retryCount: 0, retryLimit: 5 };
    const unknownWithToken = { kind: 'example_unknown_kind', auth_token_id: r.token.id } as unknown as MailSendPayload;
    const unknownWithResident = { kind: 'example_unknown_kind', resident_id: r.residentId } as unknown as MailSendPayload;
    for (const payload of [unknownWithToken, unknownWithResident]) {
      const err = await mailSend(payload, worker.deps, meta).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(MailKindNotImplementedError);
    }
    expect(mail.sent).toHaveLength(0);
    expect((await tokenRow(r.residentId)).mail_token_encrypted).not.toBeNull();
  });
});
