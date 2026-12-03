import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { verifyPassword } from '../src/domain/auth/password.js';
import {
  type RegistrationBody,
  type TestApp,
  buildTestApp,
  newPassword,
  newTestIp,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';

// TC-022（FR-092、結合）: パスワードのハッシュが `$argon2id$` で始まる。DB のどこにもメールアドレスの平文がない。
// 大文字を混ぜたアドレスでもログインできる（A-10、security.md §3.2・§3.6、ADR-0111・ADR-0080、YGO-119）。
// 確認が済んだ住民は email_verified_at を DB に直接書いて作る [assumed]（TC-023 と同じ）。
// 値は偽物（example.com のアドレス・実行時に作るパスワード）。要求は inject だけでネットワークを使わない。

let t: TestApp;

type Registered = RegistrationBody & { residentId: string };

async function registerVerified(index: number, email: string): Promise<Registered> {
  const address = ADDRESS_POOL[index]!;
  const body = registrationBody(address, { email });
  const res = await postRegistration(t, body);
  expect(res.statusCode).toBe(201);
  const residentId = await residentAt(t.db, address);
  expect(residentId).toEqual(expect.any(String));
  await t.db.query('UPDATE credentials SET email_verified_at = $2 WHERE resident_id = $1', [residentId, t.clock.now()]);
  return { ...body, residentId: residentId! };
}

function postLogin(email: string, password: string) {
  return t.app.inject({
    method: 'POST',
    url: '/api/v1/sessions',
    payload: { email, password },
    remoteAddress: newTestIp(),
  });
}

/** 偽のアドレスの局所部（実行のたびに違う）。 */
function localPart(): string {
  return `resident-${newPassword().replace(/[^A-Za-z0-9]/g, '').slice(0, 16)}`;
}

type Hit = { schema: string; table: string; column: string; n: number };

/**
 * 指定のスキーマのすべての表（パーティションの親も含む）のすべての列で、needle を探す。
 * bytea の列は UTF-8 のバイト列で、ほかの列は text にしてから大文字と小文字を区別せずに探す。
 */
async function findEverywhere(db: pg.Pool, schemas: string[], needles: string[]): Promise<Hit[]> {
  const cols = await db.query<{ schema: string; table: string; column: string; is_bytea: boolean }>(
    `SELECT n.nspname AS schema, c.relname AS "table", a.attname AS "column",
            a.atttypid = 'bytea'::regtype AS is_bytea
     FROM pg_attribute a
     JOIN pg_class c ON c.oid = a.attrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = ANY($1::text[]) AND c.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped
     ORDER BY 1, 2, 3`,
    [schemas],
  );
  expect(cols.rows.length).toBeGreaterThan(0);
  const hits: Hit[] = [];
  for (const col of cols.rows) {
    const id = (s: string): string => `"${s.replace(/"/g, '""')}"`;
    const target = `${id(col.schema)}.${id(col.table)}`;
    for (const needle of needles) {
      const r = col.is_bytea
        ? await db.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM ${target} WHERE position(convert_to($1, 'UTF8') IN ${id(col.column)}) > 0`,
            [needle],
          )
        : await db.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM ${target} WHERE strpos(lower(${id(col.column)}::text), lower($1)) > 0`,
            [needle],
          );
      if (r.rows[0]!.n > 0) hits.push({ schema: col.schema, table: col.table, column: col.column, n: r.rows[0]!.n });
    }
  }
  return hits;
}

let mixed: Registered;
let lower: Registered;

beforeAll(async () => {
  t = await buildTestApp();
  mixed = await registerVerified(5201, `${localPart()}-MiXeD@Example.COM`);
  lower = await registerVerified(5202, `${localPart().toLowerCase()}@example.com`);
});

afterAll(async () => {
  await t.close();
});

describe('TC-022 パスワードのハッシュとメールアドレスの平文', () => {
  test('TC-022 保存したパスワードのハッシュが $argon2id$ で始まり、正しいパスワードだけが照合を通る', async () => {
    const r = await t.db.query<{ password_hash: string }>('SELECT password_hash FROM credentials WHERE resident_id = $1', [
      mixed.residentId,
    ]);
    const stored = r.rows[0]!.password_hash;
    expect(stored.startsWith('$argon2id$')).toBe(true);
    expect(stored).not.toContain(mixed.password);
    expect(await verifyPassword(mixed.password, stored)).toBe(true);
    expect(await verifyPassword(newPassword(), stored)).toBe(false);
  });

  test('TC-022 大文字を混ぜて登録したアドレスを小文字で送ってもログインが 200、逆向きも 200', async () => {
    const a = await postLogin(mixed.email.toLowerCase(), mixed.password);
    expect(a.statusCode).toBe(200);
    expect(a.body).toBe('{"status":"authenticated"}');
    const b = await postLogin(mixed.email, mixed.password);
    expect(b.statusCode).toBe(200);
    const c = await postLogin(lower.email.toUpperCase(), lower.password);
    expect(c.statusCode).toBe(200);
    const d = await postLogin(`${lower.email.slice(0, 3).toUpperCase()}${lower.email.slice(3)}`, lower.password);
    expect(d.statusCode).toBe(200);
  });

  test('TC-022 public と pgboss のどの表と列にも、登録時の形と小文字の形のメールアドレスがない', async () => {
    const needles = [mixed.email, mixed.email.toLowerCase(), lower.email];
    expect(await findEverywhere(t.db, ['public', 'pgboss'], needles)).toEqual([]);
  });

  test('TC-022 探し方が text と bytea の列の平文を見つけられる（偽の値を入れた表で確かめる）', async () => {
    await t.db.query('CREATE SCHEMA tc022_probe');
    try {
      await t.db.query('CREATE TABLE tc022_probe.probe (note text, raw bytea, doc jsonb)');
      await t.db.query(`INSERT INTO tc022_probe.probe VALUES ($1, NULL, NULL), (NULL, convert_to($2, 'UTF8'), NULL),
                        (NULL, NULL, jsonb_build_object('to', $3::text))`, [
        mixed.email,
        mixed.email,
        mixed.email.toLowerCase(),
      ]);
      const hits = await findEverywhere(t.db, ['tc022_probe'], [mixed.email]);
      expect(hits.map((h) => h.column).sort()).toEqual(['doc', 'note', 'raw']);
    } finally {
      await t.db.query('DROP SCHEMA tc022_probe CASCADE');
    }
  });
});
