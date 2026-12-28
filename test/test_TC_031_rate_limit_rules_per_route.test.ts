import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { RATE_LIMITED_MESSAGE } from '../src/rate-limit/limiter.js';
import type { Worker } from '../src/worker.js';
import {
  TEST_START,
  type TestApp,
  buildTestApp,
  newEmail,
  newPassword,
  newTestIp,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { browserHeaders } from './helpers/csrf.js';
import { buildTestWorker, registerVerifyLogin, sessionCookieOf } from './helpers/verified.js';

// TC-031（FR-092、API）: security.md §3.5 の M1 の経路の流量の制限の規則のそれぞれで、上限の回は通り、上限＋1 回目が 429
// （YGO-125、ADR-0088）。上限の値は §3.5 の表の数をここに書き写して確かめる（rules.ts の値を読まない）。
// あわせて §3.5 と environment.md §8 の守りを確かめる:
// - 400・401・404・409 の要求も数え、本文を読む前に数える（YGO-139。上限＋1 回目は壊れた本文でも 400 でなく 429）。
// - 認証の要る経路で認証が通らない要求は数えない。表にない経路は既定の行（住民ごと 300 回／5 分）で合わせて数える。
// - メールアドレスの大文字・小文字、同じ IPv6 の /64、IPv4 射影の IPv6 と IPv4 は同じに数える。
// - rate_limit_buckets.key は 32 バイトの HMAC で、主体の平文を持たない。窓が変われば通る。
// - HMAC の鍵（RATE_LIMIT_HMAC_KEY）を入れ替えると、数えが始め直しになる（environment.md §8）。
// TEST_START（JST 9:00 = UTC 0:00）は 5 分・10 分・15 分・1 時間・1 日のどの窓の始まりにもそろっている。
// 値はどれも偽物（example.com・文書用の IP（2001:db8::/32・192.0.2.0/24）・偽の鍵の接頭辞）。

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const start = new Date(TEST_START).getTime();
const at = (ms: number): Date => new Date(start + ms);

const BROKEN_JSON = '{"broken":';

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let addressIndex = 6100;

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
  await t.db.query('DELETE FROM rate_limit_buckets');
  t.clock.set(TEST_START);
  mail.clear();
});

function nextAddress(): string {
  addressIndex += 1;
  return ADDRESS_POOL[addressIndex]!;
}

interface SendOptions {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  payload?: unknown;
  cookie?: string;
  ip?: string;
  app?: TestApp;
}

/** 要求を送る。payload が文字列ならそのまま送る（Content-Type は application/json）。ip を省くと毎回別の /64。 */
function send(o: SendOptions): Promise<LightMyRequestResponse> {
  const headers: Record<string, string> = {};
  // Cookie だけの書き込みは Origin と独自ヘッダがそろって通る（ADR-0123）。
  if (o.cookie !== undefined) Object.assign(headers, o.method === 'GET' ? { cookie: o.cookie } : browserHeaders(o.cookie));
  let payload: string | undefined;
  if (o.payload !== undefined) {
    headers['content-type'] = 'application/json';
    payload = typeof o.payload === 'string' ? o.payload : JSON.stringify(o.payload);
  }
  return (o.app ?? t).app.inject({
    method: o.method,
    url: o.url,
    headers,
    ...(payload === undefined ? {} : { payload }),
    remoteAddress: o.ip ?? newTestIp(),
  });
}

function expectRateLimited(res: LightMyRequestResponse, label: string): void {
  expect(res.statusCode, label).toBe(429);
  expect(res.json(), label).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
  expect(res.headers['retry-after'], label).toBeUndefined();
}

/** 1〜limit 回目は 429 でない（期待の状態があれば、その状態）。返すのは最後の応答。 */
async function sendUpTo(
  limit: number,
  make: (i: number) => Promise<LightMyRequestResponse>,
  expected?: (i: number) => number,
): Promise<void> {
  for (let i = 1; i <= limit; i++) {
    const res = await make(i);
    if (expected) expect(res.statusCode, `${i} 回目`).toBe(expected(i));
    else expect(res.statusCode, `${i} 回目`).not.toBe(429);
  }
}

async function bucketRows(): Promise<{ key: Buffer; window_start: Date; count: number }[]> {
  const r = await t.db.query<{ key: Buffer; window_start: Date; count: number }>(
    'SELECT key, window_start, count FROM rate_limit_buckets ORDER BY key, window_start',
  );
  return r.rows;
}

describe('TC-031 認証なしの経路の規則（IP・メールアドレス）', () => {
  test(
    'TC-031 POST /registrations は IP ごとに 3 回／1 時間・10 回／1 日。409・400 も数え、4 回目は壊れた本文でも 429',
    async () => {
      const ip = '2001:db8:31:1::1';
      const taken = nextAddress();
      // 1 回目 201、2 回目は同じ住所で 409、3 回目は壊れた本文で 400。どれも数える。
      expect((await postRegistration(t, registrationBody(taken), ip)).statusCode).toBe(201);
      expect((await postRegistration(t, registrationBody(taken), ip)).statusCode).toBe(409);
      expect((await send({ method: 'POST', url: '/api/v1/registrations', payload: BROKEN_JSON, ip })).statusCode).toBe(
        400,
      );
      expectRateLimited(
        await send({ method: 'POST', url: '/api/v1/registrations', payload: BROKEN_JSON, ip }),
        '4 回目（壊れた本文）',
      );
      // 429 にした要求も本来の処理をしない（空いた住所の正しい本文でも 429 で、行を書かない）。
      const free = nextAddress();
      expectRateLimited(await postRegistration(t, registrationBody(free), ip), '5 回目（正しい本文）');
      expect((await t.db.query('SELECT 1 FROM addresses WHERE address_text = $1', [free])).rows).toHaveLength(0);

      // 1 日の規則: 1 時間ごとの窓で 3 回ずつ数え、1 日の 10 回目まで通り、11 回目が 429（1 時間の規則は 1 回目）。
      // 1 時間目の 5 回で 1 日の数えは 5。2 時間目に 3 回で 8、3 時間目に 2 回で 10、3 回目で 11。
      t.clock.set(at(HOUR));
      await sendUpTo(3, () => send({ method: 'POST', url: '/api/v1/registrations', payload: BROKEN_JSON, ip }), () => 400);
      t.clock.set(at(2 * HOUR));
      await sendUpTo(2, () => send({ method: 'POST', url: '/api/v1/registrations', payload: BROKEN_JSON, ip }), () => 400);
      expectRateLimited(
        await send({ method: 'POST', url: '/api/v1/registrations', payload: BROKEN_JSON, ip }),
        '1 日の 11 回目',
      );
      // 次の日（UTC 0 時の区切り）は通る。
      t.clock.set(at(24 * HOUR));
      expect((await send({ method: 'POST', url: '/api/v1/registrations', payload: BROKEN_JSON, ip })).statusCode).toBe(
        400,
      );
    },
    120_000,
  );

  test(
    'TC-031 POST /sessions はメールアドレスごとに 10 回／15 分（大文字・小文字を同じに数える）、IP ごとに 50 回／15 分',
    async () => {
      // メールアドレス: 毎回別の IP で、大文字・小文字を混ぜた同じアドレス。
      const email = newEmail();
      const variant = (i: number): string => (i % 2 === 0 ? email.toUpperCase() : email);
      await sendUpTo(
        10,
        (i) => send({ method: 'POST', url: '/api/v1/sessions', payload: { email: variant(i), password: newPassword() } }),
        () => 401,
      );
      expectRateLimited(
        await send({ method: 'POST', url: '/api/v1/sessions', payload: { email, password: newPassword() } }),
        'メールアドレスの 11 回目',
      );
      // ほかのアドレスは別に数える。
      expect(
        (await send({ method: 'POST', url: '/api/v1/sessions', payload: { email: newEmail(), password: newPassword() } }))
          .statusCode,
      ).toBe(401);
      // 15 分の窓が変われば通る。
      t.clock.set(at(15 * MINUTE));
      expect(
        (await send({ method: 'POST', url: '/api/v1/sessions', payload: { email, password: newPassword() } })).statusCode,
      ).toBe(401);

      // IP: 同じ /64 の中の別のアドレスから、毎回別のメールアドレス。壊れた本文も数える。
      t.clock.set(TEST_START);
      const sameSlash64 = (i: number): string => `2001:db8:31:2::${(i % 7) + 1}`;
      await sendUpTo(
        50,
        (i) =>
          i % 5 === 0
            ? send({ method: 'POST', url: '/api/v1/sessions', payload: BROKEN_JSON, ip: sameSlash64(i) })
            : send({
                method: 'POST',
                url: '/api/v1/sessions',
                payload: { email: newEmail(), password: newPassword() },
                ip: sameSlash64(i),
              }),
        (i) => (i % 5 === 0 ? 400 : 401),
      );
      expectRateLimited(
        await send({ method: 'POST', url: '/api/v1/sessions', payload: BROKEN_JSON, ip: '2001:db8:31:2:ffff::9' }),
        'IP の 51 回目（同じ /64・壊れた本文）',
      );
      // 違う /64 は別に数える。
      expect(
        (await send({ method: 'POST', url: '/api/v1/sessions', payload: BROKEN_JSON, ip: '2001:db8:31:3::1' })).statusCode,
      ).toBe(400);
    },
    120_000,
  );

  test('TC-031 POST /email-verifications は IP ごとに 20 回／1 時間（IPv4 射影と IPv4 を同じに数える）', async () => {
    const v4 = '192.0.2.31';
    const mapped = `::ffff:${v4}`;
    await sendUpTo(
      20,
      (i) =>
        send({
          method: 'POST',
          url: '/api/v1/email-verifications',
          payload: i % 4 === 0 ? BROKEN_JSON : { token: 'A'.repeat(43) },
          ip: i % 2 === 0 ? mapped : v4,
        }),
      () => 400,
    );
    expectRateLimited(
      await send({ method: 'POST', url: '/api/v1/email-verifications', payload: BROKEN_JSON, ip: mapped }),
      '21 回目',
    );
    t.clock.set(at(HOUR));
    expect(
      (await send({ method: 'POST', url: '/api/v1/email-verifications', payload: { token: 'A'.repeat(43) }, ip: v4 }))
        .statusCode,
    ).toBe(400);
  });

  for (const path of ['/api/v1/email-verification-requests', '/api/v1/password-reset-requests'] as const) {
    test(`TC-031 POST ${path.slice('/api/v1'.length)} はメールアドレスごとに 3 回／1 時間、IP ごとに 10 回／1 時間`, async () => {
      // メールアドレス（大文字・小文字を混ぜる）。毎回別の IP。
      const email = newEmail();
      await sendUpTo(3, (i) => send({ method: 'POST', url: path, payload: { email: i === 2 ? email.toUpperCase() : email } }), () => 202);
      expectRateLimited(await send({ method: 'POST', url: path, payload: { email } }), 'メールアドレスの 4 回目');
      expect((await send({ method: 'POST', url: path, payload: { email: newEmail() } })).statusCode).toBe(202);

      // IP: 毎回別のアドレスと、壊れた本文。
      const ip = '2001:db8:31:4::1';
      await sendUpTo(
        10,
        (i) => send({ method: 'POST', url: path, payload: i % 3 === 0 ? BROKEN_JSON : { email: newEmail() }, ip }),
        (i) => (i % 3 === 0 ? 400 : 202),
      );
      expectRateLimited(await send({ method: 'POST', url: path, payload: BROKEN_JSON, ip }), 'IP の 11 回目（壊れた本文）');
      t.clock.set(at(HOUR));
      expect((await send({ method: 'POST', url: path, payload: { email: newEmail() }, ip })).statusCode).toBe(202);
    });
  }

  test('TC-031 POST /password-resets は IP ごとに 20 回／1 時間', async () => {
    const ip = '2001:db8:31:5::1';
    await sendUpTo(
      20,
      (i) =>
        send({
          method: 'POST',
          url: '/api/v1/password-resets',
          payload: i % 4 === 0 ? BROKEN_JSON : { token: 'A'.repeat(43), password: newPassword() },
          ip,
        }),
      () => 400,
    );
    expectRateLimited(
      await send({ method: 'POST', url: '/api/v1/password-resets', payload: BROKEN_JSON, ip }),
      '21 回目（壊れた本文）',
    );
  });

  test('TC-031 GET /addresses/occupancy と /addresses/candidates は IP ごとに合わせて 60 回／10 分', async () => {
    const ip = '2001:db8:31:6::1';
    await sendUpTo(
      60,
      (i) => send({ method: 'GET', url: i % 2 === 0 ? '/api/v1/addresses/occupancy' : '/api/v1/addresses/candidates', ip }),
      () => 200,
    );
    expectRateLimited(await send({ method: 'GET', url: '/api/v1/addresses/occupancy', ip }), '61 回目（入居の一覧）');
    expectRateLimited(await send({ method: 'GET', url: '/api/v1/addresses/candidates', ip }), '62 回目（候補）');
    t.clock.set(at(10 * MINUTE));
    expect((await send({ method: 'GET', url: '/api/v1/addresses/candidates', ip })).statusCode).toBe(200);
  });
});

describe('TC-031 認証の要る経路の規則（住民）', () => {
  test('TC-031 POST /sessions/current/reauthentication は住民ごとに 10 回／15 分（400 も 401 も数える）', async () => {
    const a = await registerVerifyLogin(t, worker, mail, nextAddress());
    const url = '/api/v1/sessions/current/reauthentication';
    await sendUpTo(
      10,
      (i) =>
        send({ method: 'POST', url, cookie: a.cookie, payload: i % 3 === 0 ? BROKEN_JSON : { password: newPassword() } }),
      (i) => (i % 3 === 0 ? 400 : 401),
    );
    // 11 回目は正しいパスワードでも 429（照合しない）。
    expectRateLimited(
      await send({ method: 'POST', url, cookie: a.cookie, payload: { password: a.body.password } }),
      '11 回目',
    );
    t.clock.set(at(15 * MINUTE));
    expect((await send({ method: 'POST', url, cookie: a.cookie, payload: { password: a.body.password } })).statusCode).toBe(
      204,
    );
  }, 60_000);

  test('TC-031 PUT /me/email は住民ごとに 3 回／1 時間（400 も数え、4 回目は壊れた本文でも 429）', async () => {
    const a = await registerVerifyLogin(t, worker, mail, nextAddress());
    const url = '/api/v1/me/email';
    await sendUpTo(3, () => send({ method: 'PUT', url, cookie: a.cookie, payload: { email: 'not-an-address' } }), () => 400);
    expectRateLimited(await send({ method: 'PUT', url, cookie: a.cookie, payload: BROKEN_JSON }), '4 回目');
    expect((await t.db.query("SELECT 1 FROM auth_tokens WHERE purpose = 'email_change'")).rows).toHaveLength(0);
  }, 60_000);

  test('TC-031 GET /profiles/{address} は住民ごとに 60 回／1 時間（404 も数える）', async () => {
    const a = await registerVerifyLogin(t, worker, mail, nextAddress());
    const vacant = nextAddress();
    await sendUpTo(
      60,
      (i) =>
        send({
          method: 'GET',
          url: `/api/v1/profiles/${encodeURIComponent(i % 2 === 0 ? vacant : a.body.address)}`,
          cookie: a.cookie,
        }),
      (i) => (i % 2 === 0 ? 404 : 200),
    );
    expectRateLimited(
      await send({ method: 'GET', url: `/api/v1/profiles/${encodeURIComponent(a.body.address)}`, cookie: a.cookie }),
      '61 回目',
    );
  }, 60_000);

  test(
    'TC-031 表にない経路は既定の行で、GET /me を含む 6 つの経路を住民ごとに合わせて 300 回／5 分。認証が通らない要求は数えない',
    async () => {
      const a = await registerVerifyLogin(t, worker, mail, nextAddress());
      // 同じ住民の 2 つ目のセッション（300 回目にログアウトする）。
      const second = await send({
        method: 'POST',
        url: '/api/v1/sessions',
        payload: { email: a.body.email, password: a.body.password },
      });
      expect(second.statusCode).toBe(200);
      const cookie2 = sessionCookieOf(second);

      // 認証が通らない要求（セッションなし・偽のセッション）は 401 で、どの規則にも数えない。
      const before = await bucketRows();
      for (const req of [
        { method: 'GET', url: '/api/v1/me' },
        { method: 'PATCH', url: '/api/v1/me', payload: BROKEN_JSON },
        { method: 'PUT', url: '/api/v1/me/password', payload: BROKEN_JSON },
        { method: 'GET', url: '/api/v1/sessions' },
        { method: 'DELETE', url: '/api/v1/sessions/current' },
        { method: 'DELETE', url: '/api/v1/sessions/00000000-0000-4000-8000-000000000000' },
      ] as const) {
        expect((await send(req)).statusCode, `${req.method} ${req.url}`).toBe(401);
        expect((await send({ ...req, cookie: '__Host-session=FAKE-not-a-session' })).statusCode).toBe(401);
      }
      expect(await bucketRows()).toEqual(before);

      // 6 つの経路を順に回す。PATCH と PUT は壊れた本文で 400、取り消しは知らない ID で 404。
      const rotation: { req: SendOptions; status: number }[] = [
        { req: { method: 'GET', url: '/api/v1/me', cookie: a.cookie }, status: 200 },
        { req: { method: 'PATCH', url: '/api/v1/me', cookie: a.cookie, payload: BROKEN_JSON }, status: 400 },
        { req: { method: 'PUT', url: '/api/v1/me/password', cookie: a.cookie, payload: BROKEN_JSON }, status: 400 },
        { req: { method: 'GET', url: '/api/v1/sessions', cookie: a.cookie }, status: 200 },
        {
          req: { method: 'DELETE', url: '/api/v1/sessions/00000000-0000-4000-8000-000000000000', cookie: a.cookie },
          status: 404,
        },
      ];
      await sendUpTo(
        299,
        (i) => send(rotation[(i - 1) % rotation.length]!.req),
        (i) => rotation[(i - 1) % rotation.length]!.status,
      );
      // 300 回目は 6 つ目の経路（ログアウト）で、2 つ目のセッションを消す。
      expect((await send({ method: 'DELETE', url: '/api/v1/sessions/current', cookie: cookie2 })).statusCode).toBe(204);

      // 301 回目からは、どの経路も 429。GET /me も壊れた本文の PATCH も本文を読まずに 429。
      for (const { req } of rotation) {
        expectRateLimited(await send(req), `${req.method} ${req.url}`);
      }
      // 429 のログアウトはセッションの行を消さない。
      expectRateLimited(await send({ method: 'DELETE', url: '/api/v1/sessions/current', cookie: a.cookie }), 'ログアウト');
      t.clock.set(at(5 * MINUTE));
      expect((await send({ method: 'GET', url: '/api/v1/me', cookie: a.cookie })).statusCode).toBe(200);
    },
    120_000,
  );
});

describe('TC-031 数え方（key・窓・鍵の入れ替え）', () => {
  test('TC-031 rate_limit_buckets の key は 32 バイトで、IP・メールアドレス・住民 ID の平文を持たない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, nextAddress());
    const email = newEmail();
    const ip = '2001:db8:31:7::1';
    await send({ method: 'POST', url: '/api/v1/sessions', payload: { email, password: newPassword() }, ip });
    await send({ method: 'GET', url: '/api/v1/me', cookie: a.cookie, ip });
    const residentId = (
      await t.db.query<{ resident_id: string }>(
        'SELECT resident_id FROM tenancies t JOIN addresses d ON d.id = t.address_id WHERE d.address_text = $1',
        [a.body.address],
      )
    ).rows[0]!.resident_id;

    const cols = await t.db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'rate_limit_buckets' ORDER BY column_name`,
    );
    expect(cols.rows.map((c) => c.column_name)).toEqual(['count', 'key', 'updated_at', 'window_start']);
    const rows = await bucketRows();
    expect(rows.length).toBeGreaterThan(0);
    const plain = [email, email.toLowerCase(), ip, '2001:db8:31:7', residentId, a.body.email.toLowerCase()];
    for (const row of rows) {
      expect(row.key).toHaveLength(32);
      const asText = [row.key.toString('latin1'), row.key.toString('hex'), row.key.toString('base64')].join(' ');
      for (const p of plain) expect(asText).not.toContain(p);
    }
    // 表のどこにも平文がない（数えと時刻だけ）。
    const dump = JSON.stringify(
      (await t.db.query('SELECT encode(key, \'escape\') AS k, window_start, count, updated_at FROM rate_limit_buckets')).rows,
    );
    for (const p of plain) expect(dump).not.toContain(p);
  }, 60_000);

  test('TC-031 HMAC の鍵を入れ替えると、数えが始め直しになる（environment.md §8）', async () => {
    const ip = '2001:db8:31:8::1';
    await sendUpTo(60, () => send({ method: 'GET', url: '/api/v1/addresses/occupancy', ip }), () => 200);
    expectRateLimited(await send({ method: 'GET', url: '/api/v1/addresses/occupancy', ip }), '61 回目');

    // 同じ DB・同じ時刻で、HMAC の鍵だけ違うアプリ（buildTestApp は毎回新しい偽の鍵を作る）。
    const rotated = await buildTestApp();
    try {
      rotated.clock.set(TEST_START);
      expect((await send({ method: 'GET', url: '/api/v1/addresses/occupancy', ip, app: rotated })).statusCode).toBe(200);
      // 前の鍵の行は残り（J14 が 1 日で消す、TC-032）、新しい鍵の行が別に 1 つできる。
      const rows = await bucketRows();
      expect(rows.map((r) => r.count).sort((x, y) => x - y)).toEqual([1, 61]);
    } finally {
      await rotated.close();
    }
  });
});
