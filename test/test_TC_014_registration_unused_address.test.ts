import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { decryptEmail, emailHmac } from '../src/domain/auth/email.js';
import { verifyPassword } from '../src/domain/auth/password.js';
import { TEST_START, type TestApp, buildTestApp, countRows, newPassword, registrationBody } from './helpers/app.js';

// TC-014（FR-010、API）: 候補に含まれない、使われたことのない住所（addresses に行がない住所）を選ぶと 201（YGO-090）。
// 4 表の行を DB で直接読み、メールアドレスの平文がないこと・パスワードが Argon2id であることも確かめる。

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp();
});

afterAll(async () => {
  await t.close();
});

describe('TC-014 使われたことのない住所の登録', () => {
  test('TC-014 候補に含まれない、使われたことのない住所で 201 と {"status":"accepted"} を返し、4 表を 1 行ずつ書く', async () => {
    const cand = await t.app.inject({ method: 'GET', url: '/api/v1/addresses/candidates' });
    expect(cand.statusCode).toBe(200);
    const offered = new Set((cand.json() as { candidates: { address: string }[] }).candidates.map((c) => c.address));
    const address = ADDRESS_POOL.find((a, i) => i % 97 === 13 && !offered.has(a))!;
    expect(address).toBeDefined();

    const body = registrationBody(address, { age: 41, birthday: '02-29' });
    const before = await countRows(t.db);
    const res = await t.app.inject({ method: 'POST', url: '/api/v1/registrations', payload: body });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ status: 'accepted' });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).not.toContain(address);

    const after = await countRows(t.db);
    for (const k of ['residents', 'credentials', 'addresses', 'tenancies']) {
      expect(after[k], k).toBe(before[k]! + 1);
    }

    const start = new Date(TEST_START).getTime();
    const a = await t.db.query<{ id: string; status: string; created_at: Date }>(
      'SELECT id, status, created_at FROM addresses WHERE address_text = $1',
      [address],
    );
    expect(a.rows).toHaveLength(1);
    expect(a.rows[0]!.status).toBe('active');
    expect(a.rows[0]!.created_at.getTime()).toBe(start);

    const ten = await t.db.query<{ resident_id: string; is_current: boolean; started_at: Date; ended_at: Date | null }>(
      'SELECT resident_id, is_current, started_at, ended_at FROM tenancies WHERE address_id = $1',
      [a.rows[0]!.id],
    );
    expect(ten.rows).toHaveLength(1);
    expect(ten.rows[0]!.is_current).toBe(true);
    expect(ten.rows[0]!.ended_at).toBeNull();
    expect(ten.rows[0]!.started_at.getTime()).toBe(start);
    const residentId = ten.rows[0]!.resident_id;

    const r = await t.db.query<{
      age_at_registration: number;
      age_base_date: string;
      birthday_month: number;
      birthday_day: number;
      created_at: Date;
    }>(
      `SELECT age_at_registration, age_base_date::text AS age_base_date, birthday_month, birthday_day, created_at
       FROM residents WHERE id = $1`,
      [residentId],
    );
    expect(r.rows[0]).toEqual({
      age_at_registration: 41,
      age_base_date: '2026-12-01',
      birthday_month: 2,
      birthday_day: 29,
      created_at: new Date(start),
    });

    const c = await t.db.query<{
      email_encrypted: Buffer;
      email_key_version: number;
      email_hmac: Buffer;
      email_hmac_key_version: number;
      password_hash: string;
      email_verified_at: Date | null;
      created_at: Date;
      updated_at: Date;
    }>('SELECT * FROM credentials WHERE resident_id = $1', [residentId]);
    expect(c.rows).toHaveLength(1);
    const cred = c.rows[0]!;
    expect(cred.email_verified_at).toBeNull();
    expect(cred.created_at.getTime()).toBe(start);
    expect(cred.updated_at.getTime()).toBe(start);

    // メールアドレス: 平文を持たず、記録した版の鍵と resident_id の AAD で戻り、別の AAD では戻らない。
    expect(cred.email_key_version).toBe(1);
    expect(cred.email_encrypted.includes(Buffer.from(body.email, 'utf8'))).toBe(false);
    expect(decryptEmail(cred.email_encrypted, cred.email_key_version, residentId, t.keys.email)).toBe(body.email);
    expect(() =>
      decryptEmail(cred.email_encrypted, cred.email_key_version, '00000000-0000-4000-8000-000000000000', t.keys.email),
    ).toThrow();
    expect(cred.email_hmac_key_version).toBe(1);
    expect(cred.email_hmac.equals(emailHmac(body.email.toUpperCase(), t.keys.emailHmac).value)).toBe(true);

    // パスワード: Argon2id の PHC 文字列で、正しい値だけが通る。
    expect(cred.password_hash.startsWith('$argon2id$')).toBe(true);
    expect(cred.password_hash).not.toContain(body.password);
    expect(await verifyPassword(body.password, cred.password_hash)).toBe(true);
    expect(await verifyPassword(newPassword(), cred.password_hash)).toBe(false);

    // DB のどの列にもメールアドレスとパスワードの平文がない。
    const dump = await t.db.query<{ s: string }>(
      `SELECT (SELECT coalesce(string_agg(x::text, ' '), '') FROM residents x)
           || (SELECT coalesce(string_agg(x::text, ' '), '') FROM credentials x)
           || (SELECT coalesce(string_agg(x::text, ' '), '') FROM addresses x)
           || (SELECT coalesce(string_agg(x::text, ' '), '') FROM tenancies x) AS s`,
    );
    expect(dump.rows[0]!.s).not.toContain(body.email);
    expect(dump.rows[0]!.s).not.toContain(body.password);

    // 登録した住所は候補から外れる。
    for (let i = 0; i < 3; i++) {
      const again = await t.app.inject({ method: 'GET', url: '/api/v1/addresses/candidates' });
      const got = (again.json() as { candidates: { address: string }[] }).candidates.map((x) => x.address);
      expect(got).not.toContain(address);
    }
  });
});
