import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { type TestApp, buildTestApp, postRegistration, registrationBody } from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';

// TC-018（FR-091、API）: 招待と紹介者の項目なしで 201 `{"status":"accepted"}`。住所・ID・Set-Cookie を返さない
// （YGO-094、api.md §7 F-02、ADR-0030・ADR-0102 の D8）。招待と紹介者の項目を送っても受け取らず、何も変わらない。
// 値は偽物（example.com・実行時に作るパスワード）。

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp();
});

afterAll(async () => {
  await t.close();
});

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

describe('TC-018 登録の受け付けの応答', () => {
  test('TC-018 招待と紹介者の項目なしで 201 と本文ちょうど {"status":"accepted"} を返し、住所・ID・Set-Cookie を返さない', async () => {
    const address = ADDRESS_POOL[7001]!;
    const body = registrationBody(address);
    const res = await postRegistration(t, body);
    expect(res.statusCode).toBe(201);
    expect(res.body).toBe('{"status":"accepted"}');
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers.location).toBeUndefined();

    const residentId = await residentAt(t.db, address);
    expect(residentId).toEqual(expect.any(String));
    // 応答（本文とヘッダー）のどこにも住所・住民の ID・メールアドレス・UUID の形の値がない。
    const all = res.body + JSON.stringify(res.headers);
    expect(all).not.toContain(address);
    expect(all).not.toContain(residentId!);
    expect(all).not.toContain(body.email);
    expect(UUID_RE.test(all)).toBe(false);
  });

  test('TC-018 招待と紹介者の項目を送っても同じ 201 と同じ本文で、どの表にも値が残らない', async () => {
    const address = ADDRESS_POOL[7002]!;
    const marker = `invite-example-${Date.now().toString(36)}`;
    const body = {
      ...registrationBody(address),
      invitation_code: marker,
      invite_code: marker,
      referrer: marker,
      referrer_address: ADDRESS_POOL[7003]!,
    };
    const res = await postRegistration(t, body);
    expect(res.statusCode).toBe(201);
    expect(res.body).toBe('{"status":"accepted"}');
    expect(res.headers['set-cookie']).toBeUndefined();

    const dump = await t.db.query<{ s: string }>(
      `SELECT (SELECT coalesce(string_agg(x::text, ' '), '') FROM residents x)
           || (SELECT coalesce(string_agg(x::text, ' '), '') FROM credentials x)
           || (SELECT coalesce(string_agg(x::text, ' '), '') FROM addresses x)
           || (SELECT coalesce(string_agg(x::text, ' '), '') FROM tenancies x)
           || (SELECT coalesce(string_agg(x::text, ' '), '') FROM auth_tokens x) AS s`,
    );
    expect(dump.rows[0]!.s).not.toContain(marker);
    // 紹介者の住所として送った住所は押さえない。
    const other = await t.db.query('SELECT 1 FROM addresses WHERE address_text = $1', [ADDRESS_POOL[7003]!]);
    expect(other.rows).toHaveLength(0);
  });
});
