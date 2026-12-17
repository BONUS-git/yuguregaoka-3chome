import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { tokenHash } from '../src/domain/auth/tokens.js';
import { REAUTHENTICATION_REQUIRED_BODY, TOKEN_INVALID_BODY, UNAUTHENTICATED_BODY } from '../src/http/errors.js';
import { EMAIL_CHANGE_NOTICE_SUBJECT, EMAIL_CHANGE_SUBJECT } from '../src/jobs/handlers/mail-send.js';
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
import { postReauthentication } from './helpers/sessions.js';
import {
  type VerifiedRegistration,
  buildTestWorker,
  getMe,
  linkToken,
  login,
  putMe,
  registerVerifyLogin,
  verify,
} from './helpers/verified.js';

// TC-029（FR-092）: メールアドレスの変更 `PUT /api/v1/me/email`（YGO-124、api.md §7 F-02、ADR-0090 の D5・D7、
// ADR-0102 の D6・D7、security.md §3.2・§3.4・§3.5、async.md §4 J18、db.md §2 auth_tokens）。
// - 再認証が要る（直近 10 分になければ 401 `reauthentication_required` で何も書かない）。
// - ほかの住民のアドレス（大文字の違いも同じ）・自分の今のアドレスでも同じ 202 と同じ本文で、トークンの行も J18 も作らない。
// - 確認の前は前のアドレス、確認の後は新しいアドレスでログインできる。新しいアドレスに確認のリンクが 1 通、確認のあと
//   前のアドレスにリンクも新しいアドレスもない知らせが 1 通届き、送ったあと mail_token_*・old_email_* は NULL。
// - 住民ごと 1 時間 3 回を超えると 429 で、行も J18 も作らない。窓が変われば戻る。
// - 前の要求のトークン・使ったトークン・24 時間を過ぎたトークンは token_invalid。要求のあとにほかの住民が同じアドレスで
//   登録していれば、確認は token_invalid で何も変わらない。同時の書き込み（別の住民の変更の確認・登録が同じアドレスを
//   書き込み中でコミット前）で UNIQUE に負けた確認も、巻き戻して token_invalid・元のアドレスのまま（YGO-182、G-125）。
//   同時にするため、勝つ側を J18 を積む口（credentials の書き込みのあと・同じトランザクションの中）で止め、負ける側が
//   一意の制約のロックを待つのを pg_stat_activity で確かめてから進める [assumed]。
// 値はどれも偽物（example.com・example.invalid・実行時に作るパスワードと鍵・文書用の IP）。

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const start = new Date(TEST_START).getTime();
const ACCEPTED = { status: 'accepted' };

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let poolIndex = 1100;

// 勝つ側を J18 を積む口で止める（TC-006 の gatedEnqueue にならう）[assumed]。holdNext(kind) で指した kind の最初の 1 回だけ
// 止め、指定がなければ素通り。reached で止まったことを知り、release で進める。
interface Hold {
  kind: string;
  reached: Promise<void>;
  release: () => void;
  armed: boolean;
  gate: Promise<void>;
  entered: () => void;
}
let hold: Hold | null = null;

function holdNext(kind: string): Hold {
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  let entered!: () => void;
  const reached = new Promise<void>((r) => {
    entered = r;
  });
  const h: Hold = { kind, reached, release, armed: true, gate, entered };
  hold = h;
  return h;
}

/** 住民 b の UPDATE credentials が一意の制約のロックを待つ接続が n 件になるまで待つ。 */
async function waitForUniqueWait(n: number): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const r = await t.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE 'UPDATE credentials%'`,
    );
    if (r.rows[0]!.n >= n) return;
    if (Date.now() > deadline) throw new Error(`UPDATE credentials のロックを待つ接続が ${n} 件にならない`);
    await new Promise((r2) => setTimeout(r2, 10));
  }
}

beforeAll(async () => {
  t = await buildTestApp({
    enqueue:
      (real) =>
      async (tx, job) => {
        const h = hold;
        if (h?.armed && job.name === 'mail.send' && job.data.kind === h.kind) {
          h.armed = false;
          h.entered();
          await h.gate;
        }
        return real(tx, job);
      },
  });
  ({ worker, mail } = await buildTestWorker(t));
});

afterEach(() => {
  hold?.release();
  hold = null;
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

type Resident = VerifiedRegistration & { address: string; residentId: string };

async function resident(): Promise<Resident> {
  const address = ADDRESS_POOL[poolIndex++]!;
  const v = await registerVerifyLogin(t, worker, mail, address);
  mail.clear();
  // 登録の J18（送り終えた行）を消し、このテストの要求が積んだジョブだけを数える。
  await t.db.query('DELETE FROM pgboss.job');
  return { ...v, address, residentId: (await residentAt(t.db, address))! };
}

async function noticeJobs(): Promise<unknown[]> {
  return (await mailJobs(t.db)).filter((j) => j.data.kind === 'email_change_notice').map((j) => j.data);
}

interface ChangeRow {
  id: string;
  token_hash: Buffer;
  expires_at: Date;
  used_at: Date | null;
  new_email_encrypted: Buffer | null;
  mail_token_encrypted: Buffer | null;
  old_email_encrypted: Buffer | null;
  old_email_key_version: number | null;
}

async function changeRows(residentId: string): Promise<ChangeRow[]> {
  const r = await t.db.query<ChangeRow>(
    `SELECT id, token_hash, expires_at, used_at, new_email_encrypted, mail_token_encrypted,
            old_email_encrypted, old_email_key_version
       FROM auth_tokens WHERE resident_id = $1 AND purpose = 'email_change' ORDER BY created_at, id`,
    [residentId],
  );
  return r.rows;
}

async function credentialsOf(residentId: string): Promise<Record<string, unknown>> {
  const r = await t.db.query(
    `SELECT email_encrypted, email_key_version, email_hmac, email_hmac_key_version, email_verified_at, password_hash
       FROM credentials WHERE resident_id = $1`,
    [residentId],
  );
  return r.rows[0]!;
}

/** 変更を要求し、J18 を動かして新しいアドレスに届いた確認のリンクのトークンを返す。 */
async function requestChange(a: Resident, email: string): Promise<string> {
  const res = await putMe(t, '/api/v1/me/email', { email }, a.cookie);
  expect(res.statusCode).toBe(202);
  expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
  const sent = mail.sent.filter((m) => m.to === email);
  expect(sent).toHaveLength(1);
  mail.clear();
  return linkToken(sent[0]!.text);
}

describe('TC-029 メールアドレスの変更', () => {
  test('TC-029 再認証が直近 10 分になければ 401 reauthentication_required で何も書かず、再認証のあとは 202', async () => {
    const a = await resident();
    const before = await credentialsOf(a.residentId);
    t.clock.set(new Date(start + 10 * MINUTE));
    const res = await putMe(t, '/api/v1/me/email', { email: newEmail() }, a.cookie);
    expect(res.statusCode).toBe(401);
    expect(res.body).toBe(REAUTHENTICATION_REQUIRED_BODY);
    expect(await changeRows(a.residentId)).toHaveLength(0);
    expect(await mailJobs(t.db)).toHaveLength(0);
    expect(await credentialsOf(a.residentId)).toEqual(before);

    expect((await postReauthentication(t, { password: a.body.password }, a.cookie)).statusCode).toBe(204);
    const ok = await putMe(t, '/api/v1/me/email', { email: newEmail() }, a.cookie);
    expect(ok.statusCode).toBe(202);
    expect(await changeRows(a.residentId)).toHaveLength(1);
  });

  test('TC-029 確認の前は前のアドレス、確認の後は新しいアドレスでログインでき、前のアドレスにリンクのない知らせが 1 通届く', async () => {
    const a = await resident();
    const oldEmail = a.body.email;
    const next = newEmail();
    const before = await credentialsOf(a.residentId);

    const res = await putMe(t, '/api/v1/me/email', { email: next }, a.cookie);
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual(ACCEPTED);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBeUndefined();

    // トークンの行と J18（中身は ID だけ）。新しいアドレスは暗号文だけで、平文は DB とジョブに出ない。
    const [row] = await changeRows(a.residentId);
    expect(row).toBeDefined();
    expect(row!.expires_at.getTime()).toBe(start + 24 * HOUR);
    expect(row!.new_email_encrypted!.toString('latin1')).not.toContain(next);
    const jobs = await mailJobs(t.db);
    expect(jobs.map((j) => j.data)).toEqual([{ kind: 'email_change', auth_token_id: row!.id }]);
    expect(JSON.stringify(jobs)).not.toContain(next);

    // 確認の前: 今のアドレスのまま。
    expect(await credentialsOf(a.residentId)).toEqual(before);
    expect((await login(t, a.body)).statusCode).toBe(200);
    const early = await login(t, { ...a.body, email: next });
    expect(early.statusCode).toBe(401);
    expect(early.body).toBe(UNAUTHENTICATED_BODY);

    // J18: 新しいアドレスにだけ確認のリンクが 1 通。送ったあと mail_token_* は NULL。
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    expect(mail.sent).toHaveLength(1);
    const linkMail = mail.sent[0]!;
    expect(linkMail.to).toBe(next);
    expect(linkMail.subject).toBe(EMAIL_CHANGE_SUBJECT);
    expect(linkMail.text).toContain('2026-12-02 09:00（JST）');
    expect(linkMail.text).not.toContain(a.address);
    const token = linkToken(linkMail.text);
    expect(tokenHash(token, t.resetTokenSigningKey).equals(row!.token_hash)).toBe(true);
    expect((await changeRows(a.residentId))[0]!.mail_token_encrypted).toBeNull();
    mail.clear();

    // 確認: 204。同じトランザクションで前のアドレスの暗号文を書き、J18 email_change_notice を積む。
    t.clock.set(new Date(start + 2 * HOUR));
    const v = await verify(t, token);
    expect(v.statusCode).toBe(204);
    const used = (await changeRows(a.residentId))[0]!;
    expect(used.used_at!.getTime()).toBe(start + 2 * HOUR);
    expect(used.old_email_encrypted).not.toBeNull();
    expect(used.old_email_encrypted!.toString('latin1')).not.toContain(oldEmail);
    expect(await noticeJobs()).toEqual([{ kind: 'email_change_notice', auth_token_id: row!.id }]);
    const after = await credentialsOf(a.residentId);
    expect(after.email_hmac).not.toEqual(before.email_hmac);
    expect(after.email_verified_at).toEqual(before.email_verified_at);
    expect(after.password_hash).toEqual(before.password_hash);

    // 確認の後: 新しいアドレスでログインでき、前のアドレスは 401。今のセッションは残る [assumed]。
    const oldLogin = await login(t, a.body);
    expect(oldLogin.statusCode).toBe(401);
    expect(oldLogin.body).toBe(UNAUTHENTICATED_BODY);
    expect((await login(t, { ...a.body, email: next })).statusCode).toBe(200);
    expect((await getMe(t, a.cookie)).statusCode).toBe(200);

    // 前のアドレスへの知らせが 1 通。リンク・トークン・新しいアドレス・住所を載せない。送ったあと old_email_* は NULL。
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    expect(mail.sent).toHaveLength(1);
    const notice = mail.sent[0]!;
    expect(notice.to).toBe(oldEmail);
    expect(notice.subject).toBe(EMAIL_CHANGE_NOTICE_SUBJECT);
    expect(notice.text).toContain('2026-12-01 11:00（JST）');
    for (const s of ['http', 'token', '#', next, a.address]) {
      expect(notice.text).not.toContain(s);
    }
    const cleared = (await changeRows(a.residentId))[0]!;
    expect(cleared.old_email_encrypted).toBeNull();
    expect(cleared.old_email_key_version).toBeNull();

    // もう一度動かしても届かない。使ったトークンは token_invalid。
    expect(await worker.runOnce('mail.send')).toBeNull();
    expect(mail.sent).toHaveLength(1);
    const again = await verify(t, token);
    expect(again.statusCode).toBe(400);
    expect(again.body).toBe(TOKEN_INVALID_BODY);
  });

  test('TC-029 ほかの住民のアドレス（大文字の違いも）・自分の今のアドレスでも同じ 202 で、トークンの行も J18 も作らない', async () => {
    const a = await resident();
    const b = await resident();
    const before = await credentialsOf(a.residentId);
    for (const email of [b.body.email, b.body.email.toUpperCase(), a.body.email]) {
      const res = await putMe(t, '/api/v1/me/email', { email }, a.cookie);
      expect(res.statusCode).toBe(202);
      expect(res.json()).toEqual(ACCEPTED);
      expect(res.headers['cache-control']).toBe('no-store');
    }
    expect(await changeRows(a.residentId)).toHaveLength(0);
    expect(await mailJobs(t.db)).toHaveLength(0);
    expect(await worker.runOnce('mail.send')).toBeNull();
    expect(mail.sent).toHaveLength(0);
    expect(await credentialsOf(a.residentId)).toEqual(before);
    expect((await login(t, a.body)).statusCode).toBe(200);
    expect((await login(t, b.body)).statusCode).toBe(200);
  });

  test('TC-029 住民ごと 1 時間 3 回を超えると 429 で、行も J18 も作らない。窓が変われば戻る', async () => {
    const a = await resident();
    for (let i = 1; i <= 3; i++) {
      expect((await putMe(t, '/api/v1/me/email', { email: newEmail() }, a.cookie)).statusCode, `${i} 回目`).toBe(202);
    }
    // 前の使っていない行は消え、使えるのは最後の 1 つだけ。J18 は 3 つ。
    const rows = await changeRows(a.residentId);
    expect(rows).toHaveLength(1);
    expect(await mailJobs(t.db)).toHaveLength(3);

    const limited = await putMe(t, '/api/v1/me/email', { email: newEmail() }, a.cookie);
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('rate_limited');
    expect(await changeRows(a.residentId)).toEqual(rows);
    expect(await mailJobs(t.db)).toHaveLength(3);

    // 窓が変われば戻る（再認証もやり直す）。
    t.clock.set(new Date(start + HOUR));
    expect((await postReauthentication(t, { password: a.body.password }, a.cookie)).statusCode).toBe(204);
    expect((await putMe(t, '/api/v1/me/email', { email: newEmail() }, a.cookie)).statusCode).toBe(202);
  });

  test('TC-029 前の要求のトークンと 24 時間を過ぎたトークンは token_invalid で、アドレスは変わらない', async () => {
    const a = await resident();
    const first = newEmail();
    const firstToken = await requestChange(a, first);
    const second = newEmail();
    const secondToken = await requestChange(a, second);
    const before = await credentialsOf(a.residentId);

    const stale = await verify(t, firstToken);
    expect(stale.statusCode).toBe(400);
    expect(stale.body).toBe(TOKEN_INVALID_BODY);
    t.clock.set(new Date(start + 24 * HOUR));
    const expired = await verify(t, secondToken);
    expect(expired.statusCode).toBe(400);
    expect(expired.body).toBe(TOKEN_INVALID_BODY);
    expect(await credentialsOf(a.residentId)).toEqual(before);
    expect(await noticeJobs()).toHaveLength(0);

    // 24 時間の 1 秒前なら通る。
    t.clock.set(TEST_START);
    const third = newEmail();
    const thirdToken = await requestChange(a, third);
    t.clock.set(new Date(start + 24 * HOUR - 1000));
    expect((await verify(t, thirdToken)).statusCode).toBe(204);
    expect((await login(t, { ...a.body, email: third })).statusCode).toBe(200);
  });

  test('TC-029 要求のあとにほかの人が同じアドレスで登録していれば、確認は token_invalid で何も変わらず、知らせも積まない', async () => {
    const a = await resident();
    const target = newEmail();
    const token = await requestChange(a, target);
    const body = registrationBody(ADDRESS_POOL[poolIndex++]!, { email: target });
    expect((await postRegistration(t, body)).statusCode).toBe(201);
    await t.db.query('DELETE FROM pgboss.job');
    const before = await credentialsOf(a.residentId);

    const res = await verify(t, token);
    expect(res.statusCode).toBe(400);
    expect(res.body).toBe(TOKEN_INVALID_BODY);
    expect(await credentialsOf(a.residentId)).toEqual(before);
    const [row] = await changeRows(a.residentId);
    expect(row!.used_at).toBeNull();
    expect(row!.old_email_encrypted).toBeNull();
    expect(await noticeJobs()).toHaveLength(0);
    expect((await login(t, a.body)).statusCode).toBe(200);
  });

  /** b の確認が UNIQUE に負けたあとの確かめ（何も変わらず、b は前のアドレスだけでログインできる）。 */
  async function expectLoserUntouched(b: Resident, target: string, before: Record<string, unknown>, res: { statusCode: number; body: string }) {
    expect(res.statusCode).toBe(400);
    expect(res.body).toBe(TOKEN_INVALID_BODY);
    expect(await credentialsOf(b.residentId)).toEqual(before);
    const [row] = await changeRows(b.residentId);
    expect(row!.used_at).toBeNull();
    expect(row!.old_email_encrypted).toBeNull();
    expect((await login(t, b.body)).statusCode).toBe(200);
    const early = await login(t, { ...b.body, email: target });
    expect(early.statusCode).toBe(401);
    expect(early.body).toBe(UNAUTHENTICATED_BODY);
  }

  test('TC-029 確認の前に別の住民の変更の確認が同じアドレスを書き換え中なら、UNIQUE に負けた確認は token_invalid で元のアドレスのまま', async () => {
    const a = await resident();
    const b = await resident();
    const target = newEmail();
    const tokenA = await requestChange(a, target);
    const tokenB = await requestChange(b, target);
    await t.db.query('DELETE FROM pgboss.job');
    const beforeB = await credentialsOf(b.residentId);

    // a の確認は UPDATE credentials のあと、知らせを積むところで止める（コミット前）。
    const h = holdNext('email_change_notice');
    const pa = verify(t, tokenA);
    await h.reached;
    const pb = verify(t, tokenB);
    await waitForUniqueWait(1);
    h.release();
    const [ra, rb] = await Promise.all([pa, pb]);

    expect(ra.statusCode).toBe(204);
    await expectLoserUntouched(b, target, beforeB, rb);
    const [rowA] = await changeRows(a.residentId);
    expect(await noticeJobs()).toEqual([{ kind: 'email_change_notice', auth_token_id: rowA!.id }]);
    expect((await login(t, { ...a.body, email: target })).statusCode).toBe(200);
  });

  test('TC-029 確認の前に同じアドレスの登録が書き込み中なら、UNIQUE に負けた確認は token_invalid で元のアドレスのまま', async () => {
    const b = await resident();
    const target = newEmail();
    const tokenB = await requestChange(b, target);
    await t.db.query('DELETE FROM pgboss.job');
    const beforeB = await credentialsOf(b.residentId);

    // 登録は credentials の INSERT のあと、確認のメールを積むところで止める（コミット前）。
    const h = holdNext('email_verification');
    const pr = postRegistration(t, registrationBody(ADDRESS_POOL[poolIndex++]!, { email: target }));
    await h.reached;
    const pb = verify(t, tokenB);
    await waitForUniqueWait(1);
    h.release();
    const [rr, rb] = await Promise.all([pr, pb]);

    expect(rr.statusCode).toBe(201);
    await expectLoserUntouched(b, target, beforeB, rb);
    expect(await noticeJobs()).toHaveLength(0);
  });
});
