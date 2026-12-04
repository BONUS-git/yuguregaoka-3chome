import { randomUUID } from 'node:crypto';
import PgBoss from 'pg-boss';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { FAKE_KEY_PREFIX } from '../src/adapters/keys/index.js';
import type { MailMessage, MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { createEnqueue, type Enqueue } from '../src/jobs/enqueue.js';
import { M1_HANDLERS } from '../src/jobs/handlers/index.js';
import { REGISTRATION_ATTEMPT_NOTICE_SUBJECT } from '../src/jobs/handlers/mail-send.js';
import { buildWorker, type Worker } from '../src/worker.js';
import {
  TEST_START,
  type TestApp,
  buildTestApp,
  newTestIp,
  postRegistration,
  registrationBody,
  type RegistrationBody,
} from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';

// TC-083（FR-092、部品）: J18 `mail.send` の `registration_attempt_notice`（YGO-122、async.md §4 J18・ADR-0102 の D8）。
// ペイロード {kind, resident_id} の J18 を worker（YGO-084）で動かし、モックのメールのアダプタ（ADR-0033）に、送るときの
// credentials.email_verified_at で 2 つに分けた決まった文面を 1 通送ることを確かめる。リンク・住所・ニックネーム・年齢・誕生日・
// IP を載せないこと、退去した住民と行のない住民には送らないこと、アダプタの失敗で再試行になること、ジョブとログに
// メールアドレスが出ないことも確かめる。登録の経路が J18 を積むこと（TC-027）は確かめない（YGO-141）。
// 鍵は web と worker で同じ偽の鍵輪（EXAMPLE_KEY_DO_NOT_USE:email:1）。値は偽物（example.com・文書用の範囲の IP）。

const start = new Date(TEST_START).getTime();
const BASE_URL = 'https://town.example.invalid';
const FAKE_NICKNAME = 'ゆうぐれ見本ニック';

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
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
  const boss = new PgBoss({ connectionString: process.env.DATABASE_URL, migrate: false, supervise: false, schedule: false });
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

interface Owner {
  body: RegistrationBody;
  residentId: string;
  ip: string;
}

/** 登録して（確認のメールの J18 は消し）、持ち主を返す。verified なら確認が済んだ住民にする。 */
async function owner(address: string, verified: boolean): Promise<Owner> {
  const body = registrationBody(address);
  const ip = newTestIp();
  expect((await postRegistration(t, body, ip)).statusCode).toBe(201);
  const residentId = (await residentAt(t.db, address))!;
  expect(residentId).toEqual(expect.any(String));
  await t.db.query('UPDATE residents SET nickname = $2 WHERE id = $1', [residentId, FAKE_NICKNAME]);
  if (verified) await setVerified(residentId);
  // 登録が積んだ確認のメール（email_verification）は、このテストでは動かさない。
  await t.db.query('DELETE FROM pgboss.job');
  return { body, residentId, ip };
}

async function setVerified(residentId: string): Promise<void> {
  await t.db.query('UPDATE credentials SET email_verified_at = $2 WHERE resident_id = $1', [residentId, new Date(start)]);
}

async function enqueueNotice(residentId: string): Promise<string> {
  const id = await enqueue(t.db, { name: 'mail.send', data: { kind: 'registration_attempt_notice', resident_id: residentId } });
  expect(id).toEqual(expect.any(String));
  return id!;
}

async function jobRow(id: string): Promise<{ state: string; data: unknown; output: unknown }> {
  const r = await t.db.query<{ state: string; data: unknown; output: unknown }>(
    'SELECT state, data, output FROM pgboss.job WHERE id = $1',
    [id],
  );
  expect(r.rows).toHaveLength(1);
  return r.rows[0]!;
}

function expectNoPersonalData(m: MailMessage, o: Owner): void {
  const all = `${m.subject}\n${m.text}`;
  // リンクを載せない（URL も #token= も）。
  expect(all).not.toMatch(/https?:\/\//);
  expect(all).not.toContain(BASE_URL);
  expect(all).not.toContain('token');
  // 住所・ニックネーム・年齢・誕生日・IP・ID を載せない。
  expect(all).not.toContain(o.body.address);
  expect(all).not.toContain(FAKE_NICKNAME);
  expect(all).not.toMatch(/30 ?歳/);
  expect(all).not.toContain(o.body.birthday);
  expect(all).not.toMatch(/4 ?月 ?1 ?日/);
  expect(all).not.toContain(o.ip);
  expect(all).not.toContain('2001:db8');
  expect(all).not.toContain(o.residentId);
  // 本文にメールアドレスも書かない（宛先だけ）。
  expect(all).not.toContain(o.body.email);
}

describe('TC-083 J18 使用中のメールアドレスでの登録の知らせ（registration_attempt_notice）', () => {
  test('TC-083 確認が済んだ住民には、再設定の案内のある決まった文面が 1 通届き、ジョブは completed', async () => {
    const o = await owner(ADDRESS_POOL[9301]!, true);
    const id = await enqueueNotice(o.residentId);
    expect(await worker.runOnce('mail.send')).toEqual({ id, name: 'mail.send', ok: true });

    expect(mail.sent).toHaveLength(1);
    const m = mail.sent[0]!;
    expect(m.to).toBe(o.body.email);
    expect(m.subject).toBe(REGISTRATION_ATTEMPT_NOTICE_SUBJECT);
    expect(m.text).toContain('すでに登録に使われている');
    expect(m.text).toContain('心当たりがなければ、何もしなくてかまいません');
    expect(m.text).toContain('パスワードの再設定');
    expect(m.text).not.toContain('24 時間');
    expect(m.text).not.toContain('送り直し');
    expect((await jobRow(id)).state).toBe('completed');
  });

  test('TC-083 確認が済まない登録には、送り直しと 24 時間で消えることの案内があり、再設定の案内がない文面が届く', async () => {
    const o = await owner(ADDRESS_POOL[9302]!, false);
    const id = await enqueueNotice(o.residentId);
    expect(await worker.runOnce('mail.send')).toEqual({ id, name: 'mail.send', ok: true });

    expect(mail.sent).toHaveLength(1);
    const m = mail.sent[0]!;
    expect(m.to).toBe(o.body.email);
    expect(m.subject).toBe(REGISTRATION_ATTEMPT_NOTICE_SUBJECT);
    expect(m.text).toContain('すでに登録に使われている');
    expect(m.text).toContain('心当たりがなければ、何もしなくてかまいません');
    expect(m.text).toContain('前に届いた確認のメール');
    expect(m.text).toContain('確認のメールの送り直し');
    expect(m.text).toContain('24 時間');
    expect(m.text).not.toContain('再設定');
    // この知らせで確認のメールは送り直さない（届くのは 1 通だけ）。
    expect(mail.sent.filter((x) => x.subject !== REGISTRATION_ATTEMPT_NOTICE_SUBJECT)).toHaveLength(0);
  });

  test('TC-083 文面は積んだときではなく送るときの email_verified_at で分ける', async () => {
    const o = await owner(ADDRESS_POOL[9303]!, false);
    await enqueueNotice(o.residentId);
    // 積んだあと、送る前に確認が済んだ。
    await setVerified(o.residentId);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.text).toContain('パスワードの再設定');
    expect(mail.sent[0]!.text).not.toContain('24 時間');
  });

  test('TC-083 どちらの文面にも、リンク・住所・ニックネーム・年齢・誕生日・IP・メールアドレスが出ない', async () => {
    const verified = await owner(ADDRESS_POOL[9304]!, true);
    const unverified = await owner(ADDRESS_POOL[9305]!, false);
    for (const o of [verified, unverified]) {
      await enqueueNotice(o.residentId);
      expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    }
    expect(mail.sent).toHaveLength(2);
    expectNoPersonalData(mail.sent[0]!, verified);
    expectNoPersonalData(mail.sent[1]!, unverified);
  });

  test('TC-083 credentials の行がない住民と、退去を受け付けた住民には、送らずに成功で終わる', async () => {
    const missing = await enqueueNotice(randomUUID());
    expect(await worker.runOnce('mail.send')).toEqual({ id: missing, name: 'mail.send', ok: true });
    expect((await jobRow(missing)).state).toBe('completed');

    const o = await owner(ADDRESS_POOL[9306]!, true);
    await t.db.query('UPDATE residents SET deleted_at = $2 WHERE id = $1', [o.residentId, new Date(start)]);
    const gone = await enqueueNotice(o.residentId);
    expect(await worker.runOnce('mail.send')).toEqual({ id: gone, name: 'mail.send', ok: true });
    expect((await jobRow(gone)).state).toBe('completed');

    expect(mail.sent).toHaveLength(0);
  });

  test('TC-083 アダプタが失敗すると J18 は retry になり、出力は例外の名前だけ', async () => {
    const o = await owner(ADDRESS_POOL[9307]!, true);
    const id = await enqueueNotice(o.residentId);
    class ExampleMailFailure extends Error {
      constructor() {
        super('example failure');
        this.name = 'ExampleMailFailure';
      }
    }
    vi.spyOn(mail, 'send').mockRejectedValueOnce(new ExampleMailFailure());
    expect(await worker.runOnce('mail.send')).toEqual({ id, name: 'mail.send', ok: false });
    const job = await jobRow(id);
    expect(job.state).toBe('retry');
    expect(job.output).toEqual({ error: 'ExampleMailFailure' });
    expect(mail.sent).toHaveLength(0);
  });

  test('TC-083 ジョブの data はちょうど {kind, resident_id} で、ジョブの記録とログにメールアドレスが出ない', async () => {
    const ok = await owner(ADDRESS_POOL[9308]!, true);
    const okId = await enqueueNotice(ok.residentId);
    expect((await jobRow(okId)).data).toEqual({ kind: 'registration_attempt_notice', resident_id: ok.residentId });
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);

    const failing = await owner(ADDRESS_POOL[9309]!, false);
    // owner() が前のジョブも消すので、失敗のジョブだけが残る。
    const failId = await enqueueNotice(failing.residentId);
    expect((await jobRow(failId)).data).toEqual({ kind: 'registration_attempt_notice', resident_id: failing.residentId });
    vi.spyOn(mail, 'send').mockRejectedValueOnce(new Error('example failure'));
    expect((await worker.runOnce('mail.send'))!.ok).toBe(false);

    const all = await t.db.query<{ data: unknown; output: unknown }>(`SELECT data, output FROM pgboss.job WHERE name = 'mail.send'`);
    const dumped = JSON.stringify(all.rows) + logged.join('\n');
    for (const secret of [ok.body.email, failing.body.email]) {
      expect(dumped).not.toContain(secret);
    }
  });
});
