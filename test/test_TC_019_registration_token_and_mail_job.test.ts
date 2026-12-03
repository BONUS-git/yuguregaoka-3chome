import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { decryptMailToken, tokenHash } from '../src/domain/auth/tokens.js';
import { RATE_LIMITED_MESSAGE } from '../src/rate-limit/limiter.js';
import {
  TEST_START,
  type TestApp,
  buildTestApp,
  countRows,
  mailJobs,
  newTestIp,
  postRawRegistration,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';

// TC-019（FR-091、結合）: 201 のあと email_verified_at が NULL、auth_tokens が 1 行、J18 `mail.send` が 1 つ。
// 400・409・429 では、どれもできない（YGO-094、api.md §7 F-02・ADR-0102 の D6・D7・async.md §4 J18・ADR-0088）。
// J18 を積むのが失敗すると登録の行も残らない（同じトランザクション）。積む口・流量の制限・DB は本物、時計は偽物。
// 値は偽物（example.com・EXAMPLE_KEY_DO_NOT_USE の接頭辞の鍵・文書用の範囲の IP）。

const DAY = 24 * 60 * 60 * 1000;
const start = new Date(TEST_START).getTime();

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp();
});

afterAll(async () => {
  await t.close();
});

type TokenRow = {
  id: string;
  token_hash: Buffer;
  resident_id: string;
  purpose: string;
  new_email_encrypted: Buffer | null;
  new_email_key_version: number | null;
  created_at: Date;
  expires_at: Date;
  used_at: Date | null;
  mail_token_encrypted: Buffer | null;
  mail_token_key_version: number | null;
  old_email_encrypted: Buffer | null;
  old_email_key_version: number | null;
};

async function snapshot(): Promise<{ rows: Record<string, number>; jobs: number }> {
  return { rows: await countRows(t.db), jobs: (await mailJobs(t.db)).length };
}

describe('TC-019 登録の確認のトークンと J18', () => {
  test('TC-019 201 のあと email_verified_at が NULL、auth_tokens が 1 行、J18 が 1 つで、ペイロードに ID だけがある', async () => {
    const address = ADDRESS_POOL[8001]!;
    const body = registrationBody(address);
    const before = await snapshot();
    const res = await postRegistration(t, body);
    expect(res.statusCode).toBe(201);
    const residentId = (await residentAt(t.db, address))!;
    expect(residentId).toEqual(expect.any(String));

    const cred = await t.db.query<{ email_verified_at: Date | null }>(
      'SELECT email_verified_at FROM credentials WHERE resident_id = $1',
      [residentId],
    );
    expect(cred.rows).toEqual([{ email_verified_at: null }]);

    const after = await snapshot();
    expect(after.rows.auth_tokens).toBe(before.rows.auth_tokens! + 1);
    expect(after.jobs).toBe(before.jobs + 1);

    const tok = await t.db.query<TokenRow>('SELECT * FROM auth_tokens WHERE resident_id = $1', [residentId]);
    expect(tok.rows).toHaveLength(1);
    const row = tok.rows[0]!;
    expect(row.purpose).toBe('email_verification');
    expect(row.created_at.getTime()).toBe(start);
    expect(row.expires_at.getTime()).toBe(start + DAY);
    expect(row.used_at).toBeNull();
    expect(row.new_email_encrypted).toBeNull();
    expect(row.new_email_key_version).toBeNull();
    expect(row.old_email_encrypted).toBeNull();
    expect(row.old_email_key_version).toBeNull();
    expect(row.token_hash).toHaveLength(32);

    // 送る前のトークン: 行の id と用途の AAD で戻り、戻した値の鍵付きハッシュが token_hash に当たる。
    expect(row.mail_token_key_version).toBe(1);
    const token = decryptMailToken(row.mail_token_encrypted!, row.mail_token_key_version!, row.id, t.keys.email);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(tokenHash(token, t.resetTokenSigningKey).equals(row.token_hash)).toBe(true);
    expect(row.mail_token_encrypted!.includes(Buffer.from(token, 'utf8'))).toBe(false);
    expect(row.token_hash.includes(Buffer.from(token, 'utf8'))).toBe(false);
    // 別の行の id では戻らない。
    expect(() =>
      decryptMailToken(row.mail_token_encrypted!, 1, '00000000-0000-4000-8000-000000000000', t.keys.email),
    ).toThrow();

    // J18: {kind: 'email_verification', auth_token_id} だけ。トークンとメールアドレスを含めない。
    const jobs = (await mailJobs(t.db)).filter((j) => (j.data as { auth_token_id?: string }).auth_token_id === row.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.data).toEqual({ kind: 'email_verification', auth_token_id: row.id });
    expect(jobs[0]!.singleton_key).toBe(`mail.send:email_verification:${row.id}`);
    const payload = JSON.stringify(jobs[0]!.data);
    expect(payload).not.toContain(token);
    expect(payload).not.toContain(body.email);
    expect(payload).not.toContain(residentId);
  });

  test('TC-019 400 では行も J18 もできない', async () => {
    const before = await snapshot();
    const bad = [
      registrationBody(ADDRESS_POOL[8101]!, { password: 'short' }),
      registrationBody(ADDRESS_POOL[8102]!, { email: 'not-an-email' }),
      registrationBody(ADDRESS_POOL[8103]!, { birthday: '02-30' }),
      { ...registrationBody(ADDRESS_POOL[8104]!), address: 'not-an-address-example' },
    ];
    for (const b of bad) {
      const res = await postRegistration(t, b);
      expect(res.statusCode).toBe(400);
      expect((res.json() as { error: { code: string } }).error.code).toBe('validation_failed');
    }
    expect(await snapshot()).toEqual(before);
  });

  test('TC-019 409 では行も J18 もできない', async () => {
    const address = ADDRESS_POOL[8201]!;
    expect((await postRegistration(t, registrationBody(address))).statusCode).toBe(201);
    const before = await snapshot();
    const res = await postRegistration(t, registrationBody(address));
    expect(res.statusCode).toBe(409);
    expect(await snapshot()).toEqual(before);
  });

  test('TC-019 同じ IP の 4 回目の登録は 429 rate_limited で、行も J18 もできず、住所も押さえない', async () => {
    const ip = newTestIp();
    for (let i = 0; i < 3; i++) {
      expect((await postRegistration(t, registrationBody(ADDRESS_POOL[8301 + i]!), ip)).statusCode).toBe(201);
    }
    const before = await snapshot();
    const address = ADDRESS_POOL[8311]!;
    const res = await postRegistration(t, registrationBody(address), ip);
    expect(res.statusCode).toBe(429);
    expect(res.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
    expect(res.headers['retry-after']).toBeUndefined();
    expect(await snapshot()).toEqual(before);
    const held = await t.db.query('SELECT 1 FROM addresses WHERE address_text = $1', [address]);
    expect(held.rows).toHaveLength(0);
    // 本文が正しくなくても、超えていれば 429（流量の制限が最初）。
    const invalid = await postRegistration(t, { address }, ip);
    expect(invalid.statusCode).toBe(429);
    // 別の IP からは同じ住所で 201。
    expect((await postRegistration(t, registrationBody(address))).statusCode).toBe(201);
  });

  test('TC-019 上限を超えた IP からは、JSON として読めない本文・JSON でない Content-Type でも 429 で、行も J18 もできない', async () => {
    const ip = newTestIp();
    for (let i = 0; i < 3; i++) {
      expect((await postRegistration(t, registrationBody(ADDRESS_POOL[8501 + i]!), ip)).statusCode).toBe(201);
    }
    const before = await snapshot();
    for (const [raw, type] of [
      ['{"address":', 'application/json'],
      ['<x/>', 'application/xml'],
    ] as const) {
      const res = await postRawRegistration(t, raw, type, ip);
      expect(res.statusCode).toBe(429);
      expect(res.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
    }
    expect(await snapshot()).toEqual(before);
  });

  test('TC-019 JSON として読めない本文の 400 も登録の試行として数え、4 回目の正しい本文は 429 で何も作らない', async () => {
    const ip = newTestIp();
    const before = await snapshot();
    for (let i = 0; i < 3; i++) {
      const res = await postRawRegistration(t, '{"address":', 'application/json', ip);
      expect(res.statusCode).toBe(400);
      expect((res.json() as { error: { code: string } }).error.code).toBe('validation_failed');
    }
    expect(await snapshot()).toEqual(before);
    const address = ADDRESS_POOL[8511]!;
    const res = await postRegistration(t, registrationBody(address), ip);
    expect(res.statusCode).toBe(429);
    expect(await snapshot()).toEqual(before);
    const held = await t.db.query('SELECT 1 FROM addresses WHERE address_text = $1', [address]);
    expect(held.rows).toHaveLength(0);
  });

  test('TC-019 上限を超えた IP の JSON として読めない本文は 429 で、その要求も数えに入る（1 日の規則に残る）', async () => {
    // 時計を進めるので、このテストだけのアプリ（ほかのテストの時計と数えに響かない。YGO-139）。
    const own = await buildTestApp();
    try {
      const ip = newTestIp();
      const before = await snapshot();
      // 上限の内（1 時間に 3 回）では、読めない本文は 400 validation_failed。
      for (let i = 0; i < 3; i++) {
        const res = await postRawRegistration(own, '{"address":', 'application/json', ip);
        expect(res.statusCode).toBe(400);
        expect((res.json() as { error: { code: string } }).error.code).toBe('validation_failed');
      }
      // 上限を超えると、読めない本文でも 400 より先に 429 rate_limited。
      for (let i = 0; i < 7; i++) {
        const res = await postRawRegistration(own, '{"address":', 'application/json', ip);
        expect(res.statusCode).toBe(429);
        expect(res.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
      }
      expect(await snapshot()).toEqual(before);
      // 1 時間の窓が変わっても（UTC の同じ日）、1 日の数えは 3 + 7 = 10。正しい本文の 11 回目は 1 日の規則で 429。
      // 429 にした 7 回が数えに入っていなければ 1 日の数えは 4 で、201 になる。
      own.clock.advance(60 * 60 * 1000);
      const address = ADDRESS_POOL[8601]!;
      const res = await postRegistration(own, registrationBody(address), ip);
      expect(res.statusCode).toBe(429);
      expect(res.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
      expect(await snapshot()).toEqual(before);
      const held = await own.db.query('SELECT 1 FROM addresses WHERE address_text = $1', [address]);
      expect(held.rows).toHaveLength(0);
      // 別の IP からは同じ住所で 201。
      expect((await postRegistration(own, registrationBody(address))).statusCode).toBe(201);
    } finally {
      await own.close();
    }
  });

  test('TC-019 J18 を積むのが失敗すると 500 で、登録の行もトークンの行も J18 も残らない', async () => {
    const failing = await buildTestApp({
      enqueue: () => async () => {
        throw new Error('積む口の失敗（テスト）');
      },
    });
    try {
      const address = ADDRESS_POOL[8401]!;
      const before = await snapshot();
      const res = await postRegistration(failing, registrationBody(address));
      expect(res.statusCode).toBe(500);
      expect((res.json() as { error: { code: string } }).error.code).toBe('internal');
      expect(await snapshot()).toEqual(before);
      // 住所は押さえられていないので、積めるアプリからは同じ住所で登録できる。
      expect((await postRegistration(t, registrationBody(address))).statusCode).toBe(201);
    } finally {
      await failing.close();
    }
  });
});
