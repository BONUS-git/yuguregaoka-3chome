// M1 の経路を 1 人の住民で順に呼ぶ補助（YGO-112、TC-034・TC-035 が使う）。
// - appRouteKeys: アプリにある経路を `<METHOD> <path>` の一覧にする（流れがすべての経路を呼んだかを確かめる）。
// - runM1Flow: M1 の経路のすべてを決まった順に呼び、段ごとの名前・経路・応答を返す。各段で状態コードを確かめる。
// - shapeOf・jsonKeys: 応答の形（状態コード・頭の一部・JSON の項目のパス）と、JSON の項目の名前。
// 値はどれも偽物（example.com・example.invalid・文書用の IP・住所のプールの住所）。ネットワークは使わない。
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import type { MockMailAdapter } from '../../src/adapters/mail/index.js';
import { TOWN_BASE_PATH } from '../../src/routes/map-base.js';
import type { Worker } from '../../src/worker.js';
import { type RegistrationBody, type TestApp, newEmail, newPassword, newTestIp, postRegistration, registrationBody } from './app.js';
import { deleteCurrentSession, deleteSession, getSessions, postReauthentication, postSessionToken } from './sessions.js';
import {
  getMe,
  getProfile,
  linkToken,
  login,
  patchMe,
  postAuthRequest,
  postPasswordReset,
  putMe,
  resetLinkToken,
  sessionCookieOf,
  verify,
} from './verified.js';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** printRoutes({ commonPrefix: false }) の木からパスを組み直し（TC-043 と同じ）、メソッドは hasRoute で決める [assumed]。HEAD は除く。 */
export function appRouteKeys(app: FastifyInstance): string[] {
  const stack: string[] = [];
  const paths = new Set<string>();
  for (const line of app.printRoutes({ commonPrefix: false }).split('\n')) {
    const m = /^((?:[│ ] {3})*)(?:├── |└── )(.*)$/.exec(line);
    if (!m) continue;
    const depth = m[1]!.length / 4;
    let key = m[2]!.replace(/ \(.*$/, '');
    if (key === '(empty root node)') key = '';
    stack.length = depth;
    stack.push(key);
    paths.add(stack.join(''));
  }
  const keys: string[] = [];
  for (const url of paths) {
    for (const method of METHODS) {
      if (app.hasRoute({ method, url })) keys.push(`${method} ${url}`);
    }
  }
  return keys.sort();
}

export interface FlowStep {
  name: string;
  /** 呼んだ経路（appRouteKeys と同じ形）。 */
  route: string;
  res: LightMyRequestResponse;
}

export interface M1FlowOptions {
  address: string;
  age: number;
  birthday: string;
  /** すでに確認まで済んだ隣の住民の住所（プロフィールを見る相手）。 */
  neighbor: string;
}

export interface M1FlowResult {
  body: RegistrationBody;
  steps: FlowStep[];
}

/** worker でメールのジョブをすべて動かす。 */
async function drainMail(worker: Worker): Promise<void> {
  for (;;) {
    const r = await worker.runOnce('mail.send');
    if (r === null) return;
    expect(r.ok).toBe(true);
  }
}

/**
 * 1 人の住民で M1 の経路のすべてを決まった順に呼ぶ。どの年齢でも同じ順・同じ要求の形にする。
 * 順: 地図の土台・候補・入居の一覧 → 登録 → 確認の前のログイン → 確認 → 同じ住所の登録（409）→ 確認のメールの送り直し →
 * ログイン 2 回 → GET・PATCH /me（200・400・401）→ プロフィール 2 件 → 再認証 → セッションの一覧・取り消し →
 * メールアドレスとパスワードの変更 → 再設定の依頼と完了 → 古いセッションの 401 → ログイン → ログアウト → 401 → トークンの発行。
 */
export async function runM1Flow(
  t: TestApp,
  worker: Worker,
  mail: MockMailAdapter,
  opts: M1FlowOptions,
): Promise<M1FlowResult> {
  const steps: FlowStep[] = [];
  const step = (name: string, route: string, res: LightMyRequestResponse, status: number): LightMyRequestResponse => {
    expect(res.statusCode, name).toBe(status);
    steps.push({ name, route, res });
    return res;
  };
  await drainMail(worker);
  mail.clear();

  // 1. 地図と住所（認証なし）。
  step('map base', `GET ${TOWN_BASE_PATH}`, await t.app.inject({ method: 'GET', url: TOWN_BASE_PATH, remoteAddress: newTestIp() }), 200);
  step(
    'candidates',
    'GET /api/v1/addresses/candidates',
    await t.app.inject({ method: 'GET', url: '/api/v1/addresses/candidates', remoteAddress: newTestIp() }),
    200,
  );
  step(
    'occupancy',
    'GET /api/v1/addresses/occupancy',
    await t.app.inject({ method: 'GET', url: '/api/v1/addresses/occupancy', remoteAddress: newTestIp() }),
    200,
  );

  // 2. 登録 → 確認の前のログイン → 確認 → 同じ住所の別の年齢の登録。
  const body = registrationBody(opts.address, { age: opts.age, birthday: opts.birthday });
  step('registration', 'POST /api/v1/registrations', await postRegistration(t, body), 201);
  step('login before verification', 'POST /api/v1/sessions', await login(t, body), 401);
  await drainMail(worker);
  const verifyMail = mail.sent.filter((m) => m.to === body.email);
  expect(verifyMail).toHaveLength(1);
  step('verification', 'POST /api/v1/email-verifications', await verify(t, linkToken(verifyMail[0]!.text)), 204);
  step(
    'registration same address',
    'POST /api/v1/registrations',
    await postRegistration(t, registrationBody(opts.address, { age: opts.age === 40 ? 0 : 40 })),
    409,
  );

  // 3. 確認のメールの送り直しの依頼（確認済みでも同じ 202）。
  step(
    'verification resend request',
    'POST /api/v1/email-verification-requests',
    await postAuthRequest(t, '/api/v1/email-verification-requests', { email: body.email }),
    202,
  );

  // 4. ログイン 2 回（2 つのセッション）。
  const main = step('login', 'POST /api/v1/sessions', await login(t, body), 200);
  const cookie = sessionCookieOf(main);
  const second = step('login second', 'POST /api/v1/sessions', await login(t, body), 200);
  const secondCookie = sessionCookieOf(second);

  // 5. 本人のプロフィール。
  step('me', 'GET /api/v1/me', await getMe(t, cookie), 200);
  step('patch me', 'PATCH /api/v1/me', await patchMe(t, { nickname: '坂の上の住民', bio: '夕方に散歩します。' }, cookie), 200);
  step('patch me age', 'PATCH /api/v1/me', await patchMe(t, { age: 1 }, cookie), 400);
  step('me without session', 'GET /api/v1/me', await getMe(t), 401);

  // 6. 自分と隣の住民のプロフィール。
  step('own profile', 'GET /api/v1/profiles/:address', await getProfile(t, opts.address, cookie), 200);
  step('neighbor profile', 'GET /api/v1/profiles/:address', await getProfile(t, opts.neighbor, cookie), 200);

  // 7. 再認証 → セッションの一覧 → もう 1 つのセッションの取り消し。
  step(
    'reauthentication',
    'POST /api/v1/sessions/current/reauthentication',
    await postReauthentication(t, { password: body.password }, cookie),
    204,
  );
  const list = step('sessions', 'GET /api/v1/sessions', await getSessions(t, cookie), 200);
  const others = (list.json() as { sessions: Array<{ id: string; current: boolean }> }).sessions.filter((s) => !s.current);
  expect(others).toHaveLength(1);
  step('revoke session', 'DELETE /api/v1/sessions/:id', await deleteSession(t, others[0]!.id, cookie), 204);
  step('revoked session me', 'GET /api/v1/me', await getMe(t, secondCookie), 401);

  // 8. メールアドレスとパスワードの変更（再認証の 10 分のうち）。
  step('change email', 'PUT /api/v1/me/email', await putMe(t, '/api/v1/me/email', { email: newEmail() }, cookie), 202);
  step('change password', 'PUT /api/v1/me/password', await putMe(t, '/api/v1/me/password', { password: newPassword() }, cookie), 204);

  // 9. 再設定の依頼 → メール → 完了 → 古いセッションは 401。
  await drainMail(worker);
  mail.clear();
  step(
    'password reset request',
    'POST /api/v1/password-reset-requests',
    await postAuthRequest(t, '/api/v1/password-reset-requests', { email: body.email }),
    202,
  );
  await drainMail(worker);
  const resetMail = mail.sent.filter((m) => m.to === body.email);
  expect(resetMail).toHaveLength(1);
  const resetPassword = newPassword();
  step(
    'password reset',
    'POST /api/v1/password-resets',
    await postPasswordReset(t, { token: resetLinkToken(resetMail[0]!.text), password: resetPassword }),
    204,
  );
  step('old session me', 'GET /api/v1/me', await getMe(t, cookie), 401);

  // 10. 新しいパスワードでログイン → ログアウト → 401。
  const relogin = step('login after reset', 'POST /api/v1/sessions', await login(t, { ...body, password: resetPassword }), 200);
  const lastCookie = sessionCookieOf(relogin);
  step('logout', 'DELETE /api/v1/sessions/current', await deleteCurrentSession(t, lastCookie), 204);
  step('me after logout', 'GET /api/v1/me', await getMe(t, lastCookie), 401);

  // 11. トークンの発行（YGO-157。取り消しの段のセッションの数を変えないよう最後に置く）。
  step(
    'session token',
    'POST /api/v1/session-tokens',
    await postSessionToken(t, { email: body.email, password: resetPassword }),
    200,
  );

  return { body, steps };
}

/** JSON の値の項目のパス（入れ子は `a.b`、配列は `a[].b`）。値は見ない。 */
function keyPaths(value: unknown, prefix: string, out: Set<string>): void {
  if (Array.isArray(value)) {
    for (const v of value) keyPaths(v, `${prefix}[]`, out);
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const p = prefix === '' ? k : `${prefix}.${k}`;
      out.add(p);
      keyPaths(v, p, out);
    }
  }
}

function jsonOf(res: LightMyRequestResponse): unknown {
  const type = String(res.headers['content-type'] ?? '');
  if (!type.includes('json') || res.body === '') return undefined;
  return res.json();
}

/** 応答の形: 状態コード・Content-Type・Cache-Control・Set-Cookie の有無と、JSON の項目のパスの集合（値は比べない）。 */
export function shapeOf(res: LightMyRequestResponse): {
  status: number;
  contentType: string | undefined;
  cacheControl: string | undefined;
  setCookie: boolean;
  keys: string[];
} {
  const paths = new Set<string>();
  keyPaths(jsonOf(res), '', paths);
  const ct = res.headers['content-type'];
  const cc = res.headers['cache-control'];
  return {
    status: res.statusCode,
    contentType: ct === undefined ? undefined : String(ct),
    cacheControl: cc === undefined ? undefined : String(cc),
    setCookie: res.headers['set-cookie'] !== undefined,
    keys: [...paths].sort(),
  };
}

/** 本文の JSON のすべての項目の名前（入れ子・配列の中も）。 */
export function jsonKeys(res: LightMyRequestResponse): string[] {
  const paths = new Set<string>();
  keyPaths(jsonOf(res), '', paths);
  return [...new Set([...paths].map((p) => p.split('.').pop()!.replace(/\[\]$/, '')))].sort();
}
