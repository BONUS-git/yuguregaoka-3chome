import { randomUUID } from 'node:crypto';
import type { LightMyRequestResponse } from 'fastify';
import PgBoss from 'pg-boss';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MailMessage, MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { tokenHash } from '../src/domain/auth/tokens.js';
import { createEnqueue, type Enqueue, type MailSendPayload } from '../src/jobs/enqueue.js';
import {
  EMAIL_CHANGE_NOTICE_SUBJECT,
  EMAIL_CHANGE_SUBJECT,
  REGISTRATION_ATTEMPT_NOTICE_SUBJECT,
  RESET_SUBJECT,
  VERIFICATION_SUBJECT,
  mailSend,
} from '../src/jobs/handlers/mail-send.js';
import { M1_QUEUES } from '../src/jobs/queues.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp, mailJobs, newEmail, postRegistration, registrationBody } from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';
import {
  type VerifiedRegistration,
  TEST_BASE_URL,
  buildTestWorker,
  postAuthRequest,
  putMe,
  registerVerifyLogin,
  verify,
} from './helpers/verified.js';

// TC-028（FR-092）: J18 `mail.send` のジョブの確かめ（YGO-123、async.md §4 J18・§7、security.md T-03・§2.5、ADR-0033・
// ADR-0080・ADR-0087・ADR-0090・ADR-0102 の D6〜D8）。6 つの契機（登録・使用中のメールアドレスでの登録・確認のメールの送り直し・
// 再設定の依頼・メールアドレスの変更の要求・変更の確認）を本物の経路で動かし、積まれた J18 を worker（偽の時計）で動かして、
// - ペイロードの形（{kind, auth_token_id} か {kind, resident_id}）と singletonKey
// - トークンとメールアドレスがジョブの data・output・archive とログに出ないこと
// - 送ったあと mail_token_*・old_email_* が NULL、2 回動かしても増えない（registration_attempt_notice は 2 通を許す）
// - 期限ちょうどのトークンには送らない（email_change_notice は期限を見ない）
// - 再試行が尽きると failed になり `alert=mail_failed` を 1 行だけ書く。値の列は残り、確認の期限は延びない
// - 積む口が失敗すれば 500 で、行もジョブも残らない
// - kind ごとの文面の分け方
// を確かめる。メールはモックのアダプタだけ（ADR-0033）。値はどれも偽物（example.com・example.invalid・文書用の IP）。

const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const start = new Date(TEST_START).getTime();
const RETRY_LIMIT = M1_QUEUES['mail.send'].retryLimit;

type Kind = MailSendPayload['kind'];
type IdKey = 'auth_token_id' | 'resident_id';

class ExampleEnqueueFailure extends Error {
  constructor() {
    super('積んだあとの失敗（テスト）');
    this.name = 'ExampleEnqueueFailure';
  }
}

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let enqueue: Enqueue;
let logged: string[];
/** true のあいだ、積む口は本物で積んだあと投げる（要求のトランザクションが巻き戻ることを確かめる）。 */
let failAfterEnqueue = false;
let poolIndex = 9500;

beforeAll(async () => {
  t = await buildTestApp({
    enqueue: (real) => async (tx, job) => {
      const id = await real(tx, job);
      if (failAfterEnqueue) throw new ExampleEnqueueFailure();
      return id;
    },
  });
  ({ worker, mail } = await buildTestWorker(t));
  // start() はしない。send は渡した接続だけを使う。
  const boss = new PgBoss({ connectionString: process.env.DATABASE_URL, migrate: false, supervise: false, schedule: false });
  enqueue = createEnqueue(boss);
});

afterAll(async () => {
  await worker.stop();
  await t.close();
});

beforeEach(async () => {
  failAfterEnqueue = false;
  await clearJobs();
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

async function clearJobs(): Promise<void> {
  await t.db.query('DELETE FROM pgboss.job');
}

function nextAddress(): string {
  return ADDRESS_POOL[poolIndex++]!;
}

interface Unverified {
  email: string;
  residentId: string;
}

/** 確認が済まない登録（J18 は動かさない）。 */
async function unverified(): Promise<Unverified> {
  const address = nextAddress();
  const body = registrationBody(address);
  expect((await postRegistration(t, body)).statusCode).toBe(201);
  return { email: body.email, residentId: (await residentAt(t.db, address))! };
}

type Verified = VerifiedRegistration & { residentId: string };

/** 確認まで済ませてログインした住民。 */
async function verifiedResident(): Promise<Verified> {
  await clearJobs();
  const address = nextAddress();
  const v = await registerVerifyLogin(t, worker, mail, address);
  mail.clear();
  await clearJobs();
  return { ...v, residentId: (await residentAt(t.db, address))! };
}

/** 住民の、その purpose の行（used は使ったかどうか）の ID。ちょうど 1 行であることも確かめる。 */
async function tokenIdOf(residentId: string, purpose: string, used: boolean): Promise<string> {
  const r = await t.db.query<{ id: string }>(
    'SELECT id FROM auth_tokens WHERE resident_id = $1 AND purpose = $2 AND (used_at IS NOT NULL) = $3',
    [residentId, purpose, used],
  );
  expect(r.rows).toHaveLength(1);
  return r.rows[0]!.id;
}

interface Located {
  /** ペイロードの ID（auth_tokens.id か residents.id）。ジョブからでなく DB から引く。 */
  id: string;
  /** 送る宛先。 */
  to: string;
  /** この契機で使ったメールアドレスのすべて（出てはいけない値）。 */
  emails: string[];
  residentId: string;
}

interface Prepared {
  status: number;
  fire(): Promise<LightMyRequestResponse>;
  locate(): Promise<Located>;
}

interface Trigger {
  name: string;
  kind: Kind;
  idKey: IdKey;
  prepare(): Promise<Prepared>;
}

const REGISTRATION: Trigger = {
  name: '登録',
  kind: 'email_verification',
  idKey: 'auth_token_id',
  prepare: async () => {
    const address = nextAddress();
    const body = registrationBody(address);
    return {
      status: 201,
      fire: () => postRegistration(t, body),
      locate: async () => {
        const residentId = (await residentAt(t.db, address))!;
        const id = await tokenIdOf(residentId, 'email_verification', false);
        return { id, to: body.email, emails: [body.email], residentId };
      },
    };
  },
};

const IN_USE: Trigger = {
  name: '使用中のメールアドレスでの登録',
  kind: 'registration_attempt_notice',
  idKey: 'resident_id',
  prepare: async () => {
    const owner = await unverified();
    const body = registrationBody(nextAddress(), { email: owner.email });
    return {
      status: 201,
      fire: () => postRegistration(t, body),
      locate: async () => ({ id: owner.residentId, to: owner.email, emails: [owner.email], residentId: owner.residentId }),
    };
  },
};

const RESEND: Trigger = {
  name: '確認のメールの送り直し',
  kind: 'email_verification',
  idKey: 'auth_token_id',
  prepare: async () => {
    const u = await unverified();
    return {
      status: 202,
      fire: () => postAuthRequest(t, '/api/v1/email-verification-requests', { email: u.email }),
      locate: async () => ({
        id: await tokenIdOf(u.residentId, 'email_verification', false),
        to: u.email,
        emails: [u.email],
        residentId: u.residentId,
      }),
    };
  },
};

const RESET: Trigger = {
  name: '再設定の依頼',
  kind: 'password_reset',
  idKey: 'auth_token_id',
  prepare: async () => {
    const v = await verifiedResident();
    return {
      status: 202,
      fire: () => postAuthRequest(t, '/api/v1/password-reset-requests', { email: v.body.email }),
      locate: async () => ({
        id: await tokenIdOf(v.residentId, 'password_reset', false),
        to: v.body.email,
        emails: [v.body.email],
        residentId: v.residentId,
      }),
    };
  },
};

const CHANGE: Trigger = {
  name: 'メールアドレスの変更の要求',
  kind: 'email_change',
  idKey: 'auth_token_id',
  prepare: async () => {
    const v = await verifiedResident();
    const next = newEmail();
    return {
      status: 202,
      fire: () => putMe(t, '/api/v1/me/email', { email: next }, v.cookie),
      locate: async () => ({
        id: await tokenIdOf(v.residentId, 'email_change', false),
        to: next,
        emails: [v.body.email, next],
        residentId: v.residentId,
      }),
    };
  },
};

const NOTICE: Trigger = {
  name: 'メールアドレスの変更の確認',
  kind: 'email_change_notice',
  idKey: 'auth_token_id',
  prepare: async () => {
    const v = await verifiedResident();
    const next = newEmail();
    expect((await putMe(t, '/api/v1/me/email', { email: next }, v.cookie)).statusCode).toBe(202);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    const sent = mail.sent.filter((m) => m.to === next);
    expect(sent).toHaveLength(1);
    const token = linkOf(sent[0]!.text, '/verify-email');
    mail.clear();
    return {
      status: 204,
      fire: () => verify(t, token),
      locate: async () => ({
        id: await tokenIdOf(v.residentId, 'email_change', true),
        to: v.body.email,
        emails: [v.body.email, next],
        residentId: v.residentId,
      }),
    };
  },
};

const TRIGGERS: readonly Trigger[] = [REGISTRATION, IN_USE, RESEND, RESET, CHANGE, NOTICE];
const TOKEN_TRIGGERS: readonly Trigger[] = [REGISTRATION, RESEND, RESET, CHANGE, NOTICE];

interface Fired extends Located {
  kind: Kind;
  idKey: IdKey;
  jobId: string;
  data: Record<string, unknown>;
  singletonKey: string | null;
}

/** 契機の前の状態を作り、ジョブを空にしてから要求を送り、積まれた J18（ちょうど 1 つ）を返す。 */
async function fire(trigger: Trigger): Promise<Fired> {
  const p = await trigger.prepare();
  await clearJobs();
  mail.clear();
  expect((await p.fire()).statusCode).toBe(p.status);
  const located = await p.locate();
  const jobs = await mailJobs(t.db);
  expect(jobs).toHaveLength(1);
  const job = jobs[0]!;
  return { ...located, kind: trigger.kind, idKey: trigger.idKey, jobId: job.id, data: job.data, singletonKey: job.singleton_key };
}

/** 本文のリンクのトークン（パスごと）。 */
function linkOf(text: string, path: '/verify-email' | '/reset-password'): string {
  const m = new RegExp(`^${TEST_BASE_URL.replace(/\./g, '\\.')}${path}#token=([A-Za-z0-9_-]{43})$`, 'm').exec(text);
  expect(m).not.toBeNull();
  return m![1]!;
}

const TOKEN_IN_TEXT = /#token=([A-Za-z0-9_-]{43})/g;

type ValueRow = {
  purpose: string;
  token_hash: Buffer;
  expires_at: Date;
  mail_token_encrypted: Buffer | null;
  mail_token_key_version: number | null;
  old_email_encrypted: Buffer | null;
  old_email_key_version: number | null;
};

async function valueRow(id: string): Promise<ValueRow> {
  const r = await t.db.query<ValueRow>(
    `SELECT purpose, token_hash, expires_at, mail_token_encrypted, mail_token_key_version,
            old_email_encrypted, old_email_key_version
       FROM auth_tokens WHERE id = $1`,
    [id],
  );
  expect(r.rows).toHaveLength(1);
  return r.rows[0]!;
}

/** 送る値の 2 列（リンクのメールは mail_token_*、email_change_notice は old_email_*）。 */
function sendValue(kind: Kind, row: ValueRow): [Buffer | null, number | null] {
  return kind === 'email_change_notice'
    ? [row.old_email_encrypted, row.old_email_key_version]
    : [row.mail_token_encrypted, row.mail_token_key_version];
}

async function jobState(id: string): Promise<string> {
  const r = await t.db.query<{ state: string }>('SELECT state FROM pgboss.job WHERE id = $1', [id]);
  expect(r.rows).toHaveLength(1);
  return r.rows[0]!.state;
}

/** ジョブの data・output（archive があればそれも）とログに、どの値も出ないこと。 */
async function expectNotExposed(secrets: readonly string[]): Promise<void> {
  const jobs = await t.db.query('SELECT data, output, singleton_key FROM pgboss.job');
  let dumped = JSON.stringify(jobs.rows);
  const archive = await t.db.query<{ exists: boolean }>("SELECT to_regclass('pgboss.archive') IS NOT NULL AS exists");
  if (archive.rows[0]!.exists) {
    dumped += JSON.stringify((await t.db.query('SELECT data, output, singleton_key FROM pgboss.archive')).rows);
  }
  dumped += logged.join('\n');
  expect(secrets.length).toBeGreaterThan(0);
  for (const s of secrets) expect(dumped).not.toContain(s);
}

/** 再試行が尽きるまで動かす（start_after を DB の今より前にして、すぐ取れるようにする）。 */
async function runUntilFailed(f: Fired, expectedLine: string): Promise<void> {
  for (let attempt = 0; attempt <= RETRY_LIMIT; attempt += 1) {
    await t.db.query(`UPDATE pgboss.job SET start_after = now() - interval '1 second' WHERE id = $1`, [f.jobId]);
    expect(await worker.runOnce('mail.send')).toEqual({ id: f.jobId, name: 'mail.send', ok: false });
    const alerts = logged.filter((l) => l.includes('alert='));
    if (attempt < RETRY_LIMIT) {
      expect(await jobState(f.jobId)).toBe('retry');
      expect(alerts).toEqual([]);
    } else {
      expect(await jobState(f.jobId)).toBe('failed');
      expect(alerts).toEqual([expectedLine]);
    }
  }
  // failed のジョブはもう取られない。
  await t.db.query(`UPDATE pgboss.job SET start_after = now() - interval '1 second' WHERE id = $1`, [f.jobId]);
  expect(await worker.runOnce('mail.send')).toBeNull();
}

/** 要求の巻き戻りを比べる表の中身（行の値ごと）。 */
async function snapshot(): Promise<unknown> {
  const out: Record<string, unknown> = {};
  for (const [table, order] of [
    ['residents', 'id'],
    ['credentials', 'resident_id'],
    ['addresses', 'id'],
    ['tenancies', 'resident_id, address_id'],
    ['auth_tokens', 'id'],
  ] as const) {
    out[table] = (await t.db.query(`SELECT * FROM ${table} ORDER BY ${order}`)).rows;
  }
  return out;
}

describe('TC-028 J18 mail.send のジョブの確かめ', () => {
  test('TC-028 6 つの契機が積む J18 のペイロードは {kind, auth_token_id} か {kind, resident_id} だけで、singletonKey は mail.send:<kind>:<id>', async () => {
    for (const trigger of TRIGGERS) {
      const f = await fire(trigger);
      expect(f.data, trigger.name).toEqual({ kind: trigger.kind, [trigger.idKey]: f.id });
      expect(Object.keys(f.data).sort(), trigger.name).toEqual(['kind', trigger.idKey].sort());
      expect(f.singletonKey, trigger.name).toBe(`mail.send:${trigger.kind}:${f.id}`);
    }
  });

  test('TC-028 トークンとメールアドレスが、ジョブの data・output・archive とログに出ない（送れたときも、尽きたときも）', async () => {
    for (const trigger of TRIGGERS) {
      const f = await fire(trigger);
      expect((await worker.runOnce('mail.send'))!.ok, trigger.name).toBe(true);
      expect(mail.sent, trigger.name).toHaveLength(1);
      const tokens = [...mail.sent[0]!.text.matchAll(TOKEN_IN_TEXT)].map((m) => m[1]!);
      await expectNotExposed([...f.emails, ...tokens]);
    }

    // 例外のメッセージに宛先が入っていても、出力とログには書かない。
    const f = await fire(REGISTRATION);
    vi.spyOn(mail, 'send').mockImplementation(async (m) => {
      throw new Error(`example failure for ${m.to}`);
    });
    await runUntilFailed(f, `alert=mail_failed kind=email_verification auth_token_id=${f.id}`);
    await expectNotExposed(f.emails);
  });

  test('TC-028 送ったあと mail_token_*・old_email_* が NULL になる', async () => {
    for (const trigger of TOKEN_TRIGGERS) {
      const f = await fire(trigger);
      const before = sendValue(f.kind, await valueRow(f.id));
      expect(before[0], trigger.name).not.toBeNull();
      expect(before[1], trigger.name).toBe(1);
      expect((await worker.runOnce('mail.send'))!.ok, trigger.name).toBe(true);
      expect(mail.sent.map((m) => m.to), trigger.name).toEqual([f.to]);
      expect(sendValue(f.kind, await valueRow(f.id)), trigger.name).toEqual([null, null]);
    }
  });

  test('TC-028 同じ J18 を 2 回動かしても、リンクのメールと email_change_notice は増えず、registration_attempt_notice は 2 通を許す', async () => {
    for (const trigger of TRIGGERS) {
      const f = await fire(trigger);
      expect((await worker.runOnce('mail.send'))!.ok, trigger.name).toBe(true);
      expect(mail.sent, trigger.name).toHaveLength(1);
      const again = await enqueue(t.db, { name: 'mail.send', data: f.data as MailSendPayload });
      expect(again, trigger.name).toEqual(expect.any(String));
      expect(await worker.runOnce('mail.send'), trigger.name).toEqual({ id: again, name: 'mail.send', ok: true });
      const expected = trigger.kind === 'registration_attempt_notice' ? 2 : 1;
      expect(mail.sent, trigger.name).toHaveLength(expected);
      expect(new Set(mail.sent.map((m) => m.to)), trigger.name).toEqual(new Set([f.to]));
    }
  });

  test('TC-028 期限ちょうどのトークンには送らずに mail_token_* を NULL にし（確認と変更は 24 時間・再設定は 30 分）、1 ミリ秒前なら送る', async () => {
    const cases: [Trigger, number][] = [
      [REGISTRATION, DAY],
      [RESEND, DAY],
      [RESET, 30 * MINUTE],
      [CHANGE, DAY],
    ];
    for (const [trigger, ttl] of cases) {
      for (const offset of [0, -1]) {
        t.clock.set(TEST_START);
        const f = await fire(trigger);
        const row = await valueRow(f.id);
        // 送り直しの行の期限は登録の行と同じ（延びない）。ほかは発行から。どれも TEST_START に作った。
        expect(row.expires_at.getTime(), trigger.name).toBe(start + ttl);
        t.clock.set(new Date(row.expires_at.getTime() + offset));
        expect((await worker.runOnce('mail.send'))!.ok, trigger.name).toBe(true);
        expect(mail.sent.map((m) => m.to), `${trigger.name} ${offset}`).toEqual(offset === 0 ? [] : [f.to]);
        expect(sendValue(f.kind, await valueRow(f.id)), trigger.name).toEqual([null, null]);
      }
    }

    // 送り直しは、登録から 1 時間あとでも期限は登録から 24 時間のまま。
    t.clock.set(TEST_START);
    const u = await unverified();
    t.clock.set(new Date(start + 60 * MINUTE));
    await clearJobs();
    expect((await postAuthRequest(t, '/api/v1/email-verification-requests', { email: u.email })).statusCode).toBe(202);
    const resent = await valueRow(await tokenIdOf(u.residentId, 'email_verification', false));
    expect(resent.expires_at.getTime()).toBe(start + DAY);
  });

  test('TC-028 email_change_notice は期限を見ず、変更のトークンの期限を過ぎてから動いても前のアドレスに送る', async () => {
    const f = await fire(NOTICE);
    const row = await valueRow(f.id);
    t.clock.set(new Date(row.expires_at.getTime() + DAY));
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    expect(mail.sent.map((m) => m.to)).toEqual([f.to]);
    expect(sendValue(f.kind, await valueRow(f.id))).toEqual([null, null]);
  });

  test('TC-028 モックが失敗し続けると 6 回目に failed になり、その回にだけ alert=mail_failed を 1 行書き、値の列は残り期限は延びない', async () => {
    const cases: [Trigger, (f: Fired) => string][] = [
      [REGISTRATION, (f) => `alert=mail_failed kind=email_verification auth_token_id=${f.id}`],
      [NOTICE, (f) => `alert=mail_failed kind=email_change_notice auth_token_id=${f.id}`],
      [IN_USE, (f) => `alert=mail_failed kind=registration_attempt_notice resident_id=${f.id}`],
    ];
    expect(RETRY_LIMIT).toBe(5);
    for (const [trigger, line] of cases) {
      const f = await fire(trigger);
      const before = trigger.idKey === 'auth_token_id' ? await valueRow(f.id) : undefined;
      logged.length = 0;
      const send = vi.spyOn(mail, 'send').mockRejectedValue(new Error('example failure'));
      await runUntilFailed(f, line(f));
      expect(send, trigger.name).toHaveBeenCalledTimes(RETRY_LIMIT + 1);
      send.mockRestore();
      expect(mail.sent, trigger.name).toHaveLength(0);
      if (before !== undefined) {
        const after = await valueRow(f.id);
        expect(sendValue(f.kind, after), trigger.name).toEqual(sendValue(f.kind, before));
        expect(sendValue(f.kind, after)[0], trigger.name).not.toBeNull();
        expect(after.expires_at.getTime(), trigger.name).toBe(before.expires_at.getTime());
      }
    }
  });

  test('TC-028 決まった 5 種類のほかの kind が尽きたときは、ID を書かずに alert=mail_failed kind=unknown だけを書く', async () => {
    const id = randomUUID();
    const payload = { kind: 'example_unknown_kind', auth_token_id: id } as unknown as MailSendPayload;
    for (const retryCount of [RETRY_LIMIT - 1, RETRY_LIMIT]) {
      const meta = { id: randomUUID(), name: 'mail.send', retryCount, retryLimit: RETRY_LIMIT };
      await expect(mailSend(payload, worker.deps, meta)).rejects.toThrow();
    }
    expect(logged.filter((l) => l.includes('alert='))).toEqual(['alert=mail_failed kind=unknown']);
    expect(logged.join('\n')).not.toContain(id);
  });

  test('TC-028 積む口が積んだあとに失敗すると、6 つの契機とも 500 で、行もジョブも残らない', async () => {
    for (const trigger of TRIGGERS) {
      const p = await trigger.prepare();
      await clearJobs();
      const before = await snapshot();
      failAfterEnqueue = true;
      const res = await p.fire();
      failAfterEnqueue = false;
      expect(res.statusCode, trigger.name).toBe(500);
      expect(await snapshot(), trigger.name).toEqual(before);
      expect(await mailJobs(t.db), trigger.name).toHaveLength(0);
    }
  });

  test('TC-028 kind ごとの文面: 件名とリンクのパスが分かれ、知らせにはリンクも新しいアドレスも載らない', async () => {
    const linkCases: [Trigger, string, '/verify-email' | '/reset-password'][] = [
      [REGISTRATION, VERIFICATION_SUBJECT, '/verify-email'],
      [RESEND, VERIFICATION_SUBJECT, '/verify-email'],
      [RESET, RESET_SUBJECT, '/reset-password'],
      [CHANGE, EMAIL_CHANGE_SUBJECT, '/verify-email'],
    ];
    for (const [trigger, subject, path] of linkCases) {
      const f = await fire(trigger);
      const row = await valueRow(f.id);
      expect((await worker.runOnce('mail.send'))!.ok, trigger.name).toBe(true);
      const m = mail.sent[0]!;
      expect(m.to, trigger.name).toBe(f.to);
      expect(m.subject, trigger.name).toBe(subject);
      const token = linkOf(m.text, path);
      expect(tokenHash(token, t.resetTokenSigningKey).equals(row.token_hash), trigger.name).toBe(true);
      expect([...m.text.matchAll(TOKEN_IN_TEXT)], trigger.name).toHaveLength(1);
    }

    const n = await fire(NOTICE);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    const notice = mail.sent[0]!;
    expect(notice.to).toBe(n.to);
    expect(notice.subject).toBe(EMAIL_CHANGE_NOTICE_SUBJECT);
    expect(notice.text).not.toMatch(/https?:\/\//);
    expect(notice.text).not.toContain('token');
    for (const e of n.emails) expect(`${notice.subject}\n${notice.text}`).not.toContain(e);
  });

  test('TC-028 registration_attempt_notice の文面は、確認が済んだ住民と済まない登録で案内を分け、リンクを載せない', async () => {
    // 確認が済んだ住民（作るときにモックのメールを空にするので、先に作る）。
    const v = await verifiedResident();
    // 確認が済まない登録の持ち主への知らせ。
    const u = await fire(IN_USE);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    // 確認が済んだ住民の持ち主への知らせ。
    await clearJobs();
    expect((await postRegistration(t, registrationBody(nextAddress(), { email: v.body.email }))).statusCode).toBe(201);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);

    expect(mail.sent.map((m) => m.to)).toEqual([u.to, v.body.email]);
    const [forUnverified, forVerified] = mail.sent as [MailMessage, MailMessage];
    for (const m of [forUnverified, forVerified]) {
      expect(m.subject).toBe(REGISTRATION_ATTEMPT_NOTICE_SUBJECT);
      expect(m.text).toContain('すでに登録に使われている');
      expect(m.text).not.toMatch(/https?:\/\//);
      expect(m.text).not.toContain('token');
      expect(m.text).not.toContain(m.to);
    }
    expect(forVerified.text).toContain('パスワードの再設定を依頼');
    expect(forVerified.text).not.toContain('送り直し');
    expect(forUnverified.text).toContain('確認のメールの送り直し');
    expect(forUnverified.text).not.toContain('再設定');
  });
});
