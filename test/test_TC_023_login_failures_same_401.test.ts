import { createHash } from 'node:crypto';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { UNAUTHENTICATED_BODY } from '../src/http/errors.js';
import {
  type RegistrationBody,
  type TestApp,
  buildTestApp,
  newEmail,
  newPassword,
  newTestIp,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';

// TC-023（FR-092、API）: アドレスがない・パスワードが違う・確認が済んでいない、のログインがどれも同じ本文の 401
// （YGO-095、api.md §7 F-02、ADR-0080 の D5・ADR-0090）。通れば sessions の行と Cookie。
// 確認が済んだ住民は email_verified_at を DB に直接書いて作る [assumed]（確認の経路は YGO-097）。
// 値は偽物（example.com・実行時に作るパスワード）。要求は inject だけでネットワークを使わない。

let t: TestApp;
let verified: RegistrationBody & { residentId: string };
let unverified: RegistrationBody & { residentId: string };
let departed: RegistrationBody & { residentId: string };

const DAY_MS = 24 * 60 * 60 * 1000;
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

async function registerResident(index: number): Promise<RegistrationBody & { residentId: string }> {
  const address = ADDRESS_POOL[index]!;
  const body = registrationBody(address);
  const res = await postRegistration(t, body);
  expect(res.statusCode).toBe(201);
  const residentId = await residentAt(t.db, address);
  expect(residentId).toEqual(expect.any(String));
  return { ...body, residentId: residentId! };
}

function postLogin(payload: object): Promise<LightMyRequestResponse> {
  return t.app.inject({ method: 'POST', url: '/api/v1/sessions', payload, remoteAddress: newTestIp() });
}

async function sessionRows(): Promise<number> {
  const r = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM sessions');
  return r.rows[0]!.n;
}

async function bucketRows(): Promise<number> {
  const r = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM rate_limit_buckets');
  return r.rows[0]!.n;
}

async function lastLoginAt(residentId: string): Promise<Date | null> {
  const r = await t.db.query<{ last_login_at: Date | null }>('SELECT last_login_at FROM residents WHERE id = $1', [
    residentId,
  ]);
  return r.rows[0]!.last_login_at;
}

beforeAll(async () => {
  t = await buildTestApp();
  verified = await registerResident(7101);
  unverified = await registerResident(7102);
  departed = await registerResident(7103);
  const now = t.clock.now();
  await t.db.query('UPDATE credentials SET email_verified_at = $2 WHERE resident_id = ANY($1::uuid[])', [
    [verified.residentId, departed.residentId],
    now,
  ]);
  await t.db.query('UPDATE residents SET deleted_at = $2 WHERE id = $1', [departed.residentId, now]);
});

afterAll(async () => {
  await t.close();
});

function expectSame401(res: LightMyRequestResponse): void {
  expect(res.statusCode).toBe(401);
  expect(res.body).toBe(UNAUTHENTICATED_BODY);
  expect(JSON.parse(res.body).error.code).toBe('unauthenticated');
  expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.headers['set-cookie']).toBeUndefined();
}

describe('TC-023 ログイン', () => {
  test('TC-023 アドレスがない・パスワードが違う・確認が済んでいない、のどれも同じ本文の 401 で、セッションを作らない', async () => {
    const results = [
      await postLogin({ email: newEmail(), password: newPassword() }),
      await postLogin({ email: verified.email, password: newPassword() }),
      await postLogin({ email: unverified.email, password: unverified.password }),
    ];
    for (const res of results) expectSame401(res);
    expect(new Set(results.map((r) => r.body)).size).toBe(1);
    expect(new Set(results.map((r) => r.headers['content-type'])).size).toBe(1);
    expect(await sessionRows()).toBe(0);
    expect(await lastLoginAt(verified.residentId)).toBeNull();
    expect(await lastLoginAt(unverified.residentId)).toBeNull();
  });

  test('TC-023 退去を受け付けた住民の正しいパスワードも同じ 401', async () => {
    const res = await postLogin({ email: departed.email, password: departed.password });
    expectSame401(res);
    expect(await sessionRows()).toBe(0);
    expect(await lastLoginAt(departed.residentId)).toBeNull();
  });

  test('TC-023 確認が済んだ住民の正しいパスワードで 200 と Cookie、sessions の行と last_login_at を書く', async () => {
    t.clock.advance(60 * 1000);
    const now = t.clock.now();
    // メールアドレスは大文字と小文字を区別しない（HMAC は小文字にそろえる）。
    const res = await postLogin({ email: verified.email.toUpperCase(), password: verified.password });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('{"status":"authenticated"}');
    expect(res.headers['cache-control']).toBe('no-store');

    const cookie = res.headers['set-cookie'];
    expect(typeof cookie).toBe('string');
    const m = /^__Host-session=([A-Za-z0-9_-]{43}); Path=\/; Max-Age=7776000; HttpOnly; Secure; SameSite=Lax$/.exec(
      cookie as string,
    );
    expect(m).not.toBeNull();
    const token = m![1]!;
    expect(cookie as string).not.toMatch(/Domain=/i);

    const rows = await t.db.query<{
      token_hash: Buffer;
      resident_id: string;
      created_at: Date;
      last_seen_at: Date;
      expires_at: Date;
      reauthenticated_at: Date;
      second_factor_at: Date | null;
      invalidated_at: Date | null;
    }>('SELECT * FROM sessions');
    expect(rows.rows).toHaveLength(1);
    const s = rows.rows[0]!;
    expect(Buffer.from(s.token_hash).equals(createHash('sha256').update(token, 'utf8').digest())).toBe(true);
    expect(s.resident_id).toBe(verified.residentId);
    expect(s.created_at.getTime()).toBe(now.getTime());
    expect(s.last_seen_at.getTime()).toBe(now.getTime());
    expect(s.reauthenticated_at.getTime()).toBe(now.getTime());
    expect(s.expires_at.getTime()).toBe(now.getTime() + 30 * DAY_MS);
    expect(s.second_factor_at).toBeNull();
    expect(s.invalidated_at).toBeNull();
    expect((await lastLoginAt(verified.residentId))?.getTime()).toBe(now.getTime());

    // 応答（本文とヘッダー）に住民 ID・住所・メールアドレス・UUID の形の値がない。
    const all = res.body + JSON.stringify(res.headers);
    expect(all).not.toContain(verified.residentId);
    expect(all).not.toContain(verified.address);
    expect(all.toLowerCase()).not.toContain(verified.email.toLowerCase());
    expect(UUID_RE.test(all)).toBe(false);
  });

  test('TC-023 本文の形が違う要求は 400 `validation_failed` で、セッションを作らない', async () => {
    const before = await sessionRows();
    const bad: object[] = [
      {},
      { email: verified.email },
      { password: verified.password },
      { email: 1, password: verified.password },
      { email: verified.email, password: 12345678901234 },
      { email: '   ', password: verified.password },
      [verified.email, verified.password],
    ];
    for (const payload of bad) {
      const res = await postLogin(payload);
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error.code).toBe('validation_failed');
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    // email の文字列がない要求も、IP ごとの規則では数える（新しい IP ごとに 1 行。security.md §3.5）。
    for (const payload of [{}, { password: verified.password }, { email: '   ', password: verified.password }]) {
      const before = await bucketRows();
      expect((await postLogin(payload)).statusCode).toBe(400);
      expect(await bucketRows()).toBe(before + 1);
    }
    const bucketsBeforeRaw = await bucketRows();
    const raw = await t.app.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: '{"email":',
      headers: { 'content-type': 'application/json' },
      remoteAddress: newTestIp(),
    });
    expect(raw.statusCode).toBe(400);
    expect(await bucketRows()).toBe(bucketsBeforeRaw + 1);
    expect(await sessionRows()).toBe(before);
  });
});
