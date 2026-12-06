// 年齢と誕生日が出てはいけないところを集める補助（YGO-114、TC-048・TC-064 が使う）。
// 目印の年齢 987・目印の誕生日 11-23（test-plan のとおり [assumed]）で登録した住民の一続きの流れを動かし、
// GET /me の 200 と、それ以外のすべての応答（本文とヘッダ）・モックのメールの記録・ジョブのペイロード
// （worker が動く前と後）・ログ（標準出力・標準エラー・console）を集める。
// 偽の時計の登録の日（2026-12-01）から 2027-11-23 まで年齢は上がらないので、流れの途中で目印は変わらない。
// 値はどれも偽物（example.com・example.invalid・文書用の IP・住所のプールの住所）。ネットワークは使わない。
import type { LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import type { MockMailAdapter, MailMessage } from '../../src/adapters/mail/index.js';
import type { Worker } from '../../src/worker.js';
import { type TestApp, newTestIp, postRegistration, registrationBody } from './app.js';
import { deleteCurrentSession, postReauthentication } from './sessions.js';
import {
  getMe,
  getProfile,
  linkToken,
  login,
  patchMe,
  registerVerifyLogin,
  sessionCookieOf,
  verify,
} from './verified.js';

export const AGE_MARKER = 987;
export const BIRTHDAY_MARKER = '11-23';

// 目印の前後が英数字・`_`・`-` でないときだけ当てる。UUID・トークン（base64url）の中に偶然できた 987 や、
// `2026-11-23` のような日付の一部には当たらない。
// 住所のプールには `夕暮ヶ丘三丁目 11-23`（11 番 23 号）があり、候補の一覧に無作為に出うるので、
// `丁目 ` に続く 11-23（住所）には当てない。987 は番（〜90）・号（〜120）にならないので住所には出ない。
const EDGE_BEFORE = '(?<![0-9A-Za-z_-])';
const EDGE_AFTER = '(?![0-9A-Za-z_-])';
export const AGE_MARKER_RE = new RegExp(`${EDGE_BEFORE}${AGE_MARKER}${EDGE_AFTER}`);
export const BIRTHDAY_MARKER_RE = new RegExp(
  `${EDGE_BEFORE}(?<!丁目 )${BIRTHDAY_MARKER}${EDGE_AFTER}|11月23日`,
);

export interface ExposureResult {
  /** 目印の住民の GET /me の 200（年齢と誕生日を返してよい唯一の応答）。 */
  me: LightMyRequestResponse;
  /** ほかのすべての応答（名前と応答）。 */
  responses: Array<[string, LightMyRequestResponse]>;
  /** モックのメールのアダプタの送信の記録。 */
  mails: readonly MailMessage[];
  /** J18 などのジョブのペイロード（JSON の文字列）。worker が動く前と後。 */
  jobsBefore: string[];
  jobsAfter: string[];
  /** 流れのあいだに書かれたログ。 */
  logs: string[];
}

/**
 * 応答の本文とヘッダを 1 つの文字列にする。`content-length` は本文の長さが 987 になりうるので外す
 * （目印の漏れではない数で失敗しないため）。
 */
export function responseText(res: LightMyRequestResponse): string {
  const headers = Object.fromEntries(Object.entries(res.headers).filter(([k]) => k.toLowerCase() !== 'content-length'));
  return `${res.body}\n${JSON.stringify(headers)}`;
}

export async function jobPayloads(t: TestApp): Promise<string[]> {
  const r = await t.db.query<{ data: unknown }>('SELECT data FROM pgboss.job ORDER BY created_on, id');
  const rows = r.rows.map((x) => JSON.stringify(x.data));
  const archive = await t.db.query<{ exists: boolean }>("SELECT to_regclass('pgboss.archive') IS NOT NULL AS exists");
  if (archive.rows[0]!.exists) {
    const a = await t.db.query<{ data: unknown }>('SELECT data FROM pgboss.archive');
    rows.push(...a.rows.map((x) => JSON.stringify(x.data)));
  }
  return rows;
}

type Write = typeof process.stdout.write;

/** 標準出力・標準エラー・console を包み、書かれた文字列を logs に集める。戻り値で元に戻す。 */
export function captureLogs(logs: string[]): () => void {
  const outWrite = process.stdout.write;
  const errWrite = process.stderr.write;
  const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;
  const saved = methods.map((m) => console[m]);
  const wrap = (orig: Write): Write =>
    function (this: unknown, chunk: unknown, ...rest: unknown[]) {
      logs.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8'));
      return (orig as (...a: unknown[]) => boolean).call(this, chunk, ...rest);
    } as Write;
  process.stdout.write = wrap(outWrite);
  process.stderr.write = wrap(errWrite);
  methods.forEach((m, i) => {
    const orig = saved[i]!;
    console[m] = (...args: unknown[]) => {
      logs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
      orig(...args);
    };
  });
  return () => {
    process.stdout.write = outWrite;
    process.stderr.write = errWrite;
    methods.forEach((m, i) => {
      console[m] = saved[i]!;
    });
  };
}

/**
 * 目印の住民（subjectAddress）とほかの住民（otherAddress）で一続きの流れを動かし、集めたものを返す。
 * 流れ: 候補 → 登録（201）→ 確認の前のログイン（401）→ J18 → 確認 → ログイン → GET /me → PATCH（200・400）→
 * セッションなしの GET・PATCH（401）→ 再認証 → 同じ住所の登録（409）→ ほかの住民の登録から確認まで →
 * ほかの住民と本人が見る本人のプロフィール・本人が見るほかの住民のプロフィール → 候補 → ログアウト → GET /me（401）。
 */
export async function runExposureFlow(
  t: TestApp,
  worker: Worker,
  mail: MockMailAdapter,
  subjectAddress: string,
  otherAddress: string,
): Promise<ExposureResult> {
  await t.db.query('DELETE FROM pgboss.job');
  mail.clear();
  const logs: string[] = [];
  const restore = captureLogs(logs);
  try {
    const responses: Array<[string, LightMyRequestResponse]> = [];
    const candidates = () =>
      t.app.inject({ method: 'GET', url: '/api/v1/addresses/candidates', remoteAddress: newTestIp() });
    responses.push(['candidates 200', await candidates()]);

    const body = registrationBody(subjectAddress, { age: AGE_MARKER, birthday: BIRTHDAY_MARKER });
    const registration = await postRegistration(t, body);
    expect(registration.statusCode).toBe(201);
    responses.push(['registration 201', registration]);
    const early = await login(t, body);
    expect(early.statusCode).toBe(401);
    responses.push(['login before verification 401', early]);

    const jobsBefore = await jobPayloads(t);
    expect(jobsBefore.length).toBeGreaterThanOrEqual(1);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    const sent = mail.sent.filter((m) => m.to === body.email);
    expect(sent).toHaveLength(1);

    const verification = await verify(t, linkToken(sent[0]!.text));
    expect(verification.statusCode).toBe(204);
    responses.push(['verification 204', verification]);
    const loggedIn = await login(t, body);
    expect(loggedIn.statusCode).toBe(200);
    responses.push(['login 200', loggedIn]);
    const cookie = sessionCookieOf(loggedIn);

    const me = await getMe(t, cookie);
    expect(me.statusCode).toBe(200);

    const patched = await patchMe(t, { nickname: '坂の上の住民', bio: '夕方に散歩します。' }, cookie);
    expect(patched.statusCode).toBe(200);
    responses.push(['patch 200', patched]);
    for (const payload of [{ age: AGE_MARKER }, { birthday: BIRTHDAY_MARKER }, { nickname: '名', age: AGE_MARKER }]) {
      const res = await patchMe(t, payload, cookie);
      expect(res.statusCode).toBe(400);
      responses.push([`patch 400 ${JSON.stringify(payload)}`, res]);
    }
    const meNoSession = await getMe(t);
    expect(meNoSession.statusCode).toBe(401);
    responses.push(['me 401', meNoSession]);
    const patchNoSession = await patchMe(t, { nickname: '名' });
    expect(patchNoSession.statusCode).toBe(401);
    responses.push(['patch 401', patchNoSession]);

    const reauth = await postReauthentication(t, { password: body.password }, cookie);
    expect(reauth.statusCode).toBe(204);
    responses.push(['reauthentication 204', reauth]);

    const conflict = await postRegistration(t, registrationBody(subjectAddress));
    expect(conflict.statusCode).toBe(409);
    responses.push(['registration 409', conflict]);

    const other = await registerVerifyLogin(t, worker, mail, otherAddress);
    responses.push(['other registration 201', other.registration]);
    responses.push(['other verification 204', other.verification]);
    responses.push(['other login 200', other.login]);

    const seenByOther = await getProfile(t, subjectAddress, other.cookie);
    expect(seenByOther.statusCode).toBe(200);
    responses.push(['profile seen by other 200', seenByOther]);
    const seenBySelf = await getProfile(t, subjectAddress, cookie);
    expect(seenBySelf.statusCode).toBe(200);
    responses.push(['own profile 200', seenBySelf]);
    const otherSeenBySelf = await getProfile(t, otherAddress, cookie);
    expect(otherSeenBySelf.statusCode).toBe(200);
    responses.push(['other profile seen by subject 200', otherSeenBySelf]);
    const otherMe = await getMe(t, other.cookie);
    expect(otherMe.statusCode).toBe(200);
    responses.push(['other me 200', otherMe]);
    responses.push(['candidates 200 after', await candidates()]);

    const logout = await deleteCurrentSession(t, cookie);
    expect(logout.statusCode).toBe(204);
    responses.push(['logout 204', logout]);
    const meAfterLogout = await getMe(t, cookie);
    expect(meAfterLogout.statusCode).toBe(401);
    responses.push(['me after logout 401', meAfterLogout]);

    const jobsAfter = await jobPayloads(t);
    return { me, responses, mails: mail.sent, jobsBefore, jobsAfter, logs };
  } finally {
    restore();
  }
}

/** 集めたもの（GET /me の 200 を除く）のどこにも re が当たらないことを確かめる。 */
export function expectNowhere(result: ExposureResult, re: RegExp, label: string): void {
  for (const [name, res] of result.responses) {
    expect(responseText(res), `${name} に${label}`).not.toMatch(re);
  }
  for (const m of result.mails) {
    expect(`${m.to}\n${m.subject}\n${m.text}`, `メールに${label}`).not.toMatch(re);
  }
  for (const p of [...result.jobsBefore, ...result.jobsAfter]) {
    expect(p, `ジョブのペイロードに${label}`).not.toMatch(re);
  }
  for (const line of result.logs) {
    expect(line, `ログに${label}`).not.toMatch(re);
  }
}
