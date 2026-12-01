import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

// TC-068（FR-092, FR-113, FR-127、結合）: 住民と認証の 6 表（migrations/0002_residents_auth.sql、YGO-077）の
// CHECK・一意・外部キー・索引を、経路を通さずに DB の行で確かめる。.ai/db.md §2「住民・住所」のとおり。
// DATABASE_URL は test/setup.ts がファイルごとの DB を指して組み立てる。値はどれも偽の値（environment.md §4.2）。

let client: pg.Client;

beforeAll(async () => {
  client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

async function sqlstateOf(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return undefined;
}

const MARK = Buffer.from('EXAMPLE_MARKER_DO_NOT_USE');
let seq = 0;
function fakeBytes(): Buffer {
  seq += 1;
  return Buffer.from(`EXAMPLE_HASH_DO_NOT_USE_${seq}`);
}

type Resident = { age?: number | null; month?: number | null; day?: number | null; base?: string | null };

function insertResident(r: Resident = {}): Promise<string> {
  return client
    .query<{ id: string }>(
      `INSERT INTO residents (age_at_registration, age_base_date, birthday_month, birthday_day, created_at)
       VALUES ($1, $2, $3, $4, now()) RETURNING id`,
      [
        r.age === undefined ? 30 : r.age,
        r.base === undefined ? '2026-11-30' : r.base,
        r.month === undefined ? 6 : r.month,
        r.day === undefined ? 15 : r.day,
      ],
    )
    .then((x) => x.rows[0]!.id);
}

type Cred = {
  hmac?: Buffer;
  hmacVersion?: number;
  totpSecret?: Buffer | null;
  totpVersion?: number | null;
  totpEnabledAt?: string | null;
};

function insertCredential(residentId: string, c: Cred = {}): Promise<unknown> {
  return client.query(
    `INSERT INTO credentials (resident_id, email_encrypted, email_key_version, email_hmac, email_hmac_key_version,
                              password_hash, totp_secret_encrypted, totp_key_version, totp_enabled_at,
                              created_at, updated_at)
     VALUES ($1, $2, 1, $3, $4, 'EXAMPLE_HASH_DO_NOT_USE', $5, $6, $7, now(), now())`,
    [
      residentId,
      MARK,
      c.hmac ?? fakeBytes(),
      c.hmacVersion ?? 1,
      c.totpSecret ?? null,
      c.totpVersion ?? null,
      c.totpEnabledAt ?? null,
    ],
  );
}

function insertSession(residentId: string, tokenHash: Buffer = fakeBytes()): Promise<unknown> {
  return client.query(
    `INSERT INTO sessions (token_hash, resident_id, created_at, last_seen_at, expires_at, reauthenticated_at)
     VALUES ($1, $2, now(), now(), now() + interval '30 days', now())`,
    [tokenHash, residentId],
  );
}

type Token = {
  tokenHash?: Buffer;
  purpose?: string;
  newEmail?: Buffer | null;
  newEmailVersion?: number | null;
  usedAt?: string | null;
  mailToken?: Buffer | null;
  mailTokenVersion?: number | null;
  oldEmail?: Buffer | null;
  oldEmailVersion?: number | null;
};

function insertToken(residentId: string, t: Token = {}): Promise<unknown> {
  return client.query(
    `INSERT INTO auth_tokens (token_hash, resident_id, purpose, new_email_encrypted, new_email_key_version,
                              created_at, expires_at, used_at, mail_token_encrypted, mail_token_key_version,
                              old_email_encrypted, old_email_key_version)
     VALUES ($1, $2, $3, $4, $5, now(), now() + interval '24 hours', $6, $7, $8, $9, $10)`,
    [
      t.tokenHash ?? fakeBytes(),
      residentId,
      t.purpose ?? 'email_verification',
      t.newEmail ?? null,
      t.newEmailVersion ?? null,
      t.usedAt ?? null,
      t.mailToken ?? null,
      t.mailTokenVersion ?? null,
      t.oldEmail ?? null,
      t.oldEmailVersion ?? null,
    ],
  );
}

function insertRole(residentId: string, role = 'moderator'): Promise<unknown> {
  return client.query(
    `INSERT INTO staff_roles (resident_id, role, granted_at, granted_by) VALUES ($1, $2, now(), 'example-operator')`,
    [residentId, role],
  );
}

const MISSING = '00000000-0000-4000-8000-000000000000';

describe('TC-068 住民と認証の 6 表', () => {
  test('TC-068 residents の年齢と誕生日の範囲の端は入る（0・999・2/29・12/31）', async () => {
    await insertResident({ age: 0 });
    await insertResident({ age: 999 });
    await insertResident({ month: 2, day: 29 });
    await insertResident({ month: 12, day: 31 });
  });

  test('TC-068 residents の範囲の外と、ない月日は 23514', async () => {
    for (const r of [
      { age: 1000 },
      { age: -1 },
      { month: 13 },
      { month: 0 },
      { day: 32 },
      { day: 0 },
      { month: 2, day: 30 },
      { month: 4, day: 31 },
      { month: 11, day: 31 },
    ]) {
      expect(await sqlstateOf(insertResident(r)), JSON.stringify(r)).toBe('23514');
    }
  });

  test('TC-068 residents の年齢と誕生日の 4 列の NULL は 23502', async () => {
    for (const r of [{ age: null }, { base: null }, { month: null }, { day: null }]) {
      expect(await sqlstateOf(insertResident(r)), JSON.stringify(r)).toBe('23502');
    }
  });

  test('TC-068 credentials の (版, HMAC) の重複は 23505、版が違えば同じ HMAC が入る', async () => {
    const hmac = fakeBytes();
    await insertCredential(await insertResident(), { hmac, hmacVersion: 1 });
    expect(await sqlstateOf(insertCredential(await insertResident(), { hmac, hmacVersion: 1 }))).toBe('23505');
    await insertCredential(await insertResident(), { hmac, hmacVersion: 2 });
  });

  test('TC-068 credentials の TOTP の秘密と版の片方だけ・秘密なしの有効化は 23514', async () => {
    expect(await sqlstateOf(insertCredential(await insertResident(), { totpSecret: MARK }))).toBe('23514');
    expect(await sqlstateOf(insertCredential(await insertResident(), { totpVersion: 1 }))).toBe('23514');
    expect(
      await sqlstateOf(insertCredential(await insertResident(), { totpEnabledAt: '2026-11-30T00:00:00Z' })),
    ).toBe('23514');
    await insertCredential(await insertResident(), {
      totpSecret: MARK,
      totpVersion: 1,
      totpEnabledAt: '2026-11-30T00:00:00Z',
    });
    await insertCredential(await insertResident(), { totpSecret: MARK, totpVersion: 1 });
  });

  test('TC-068 sessions と auth_tokens の token_hash の重複は 23505', async () => {
    const id = await insertResident();
    const h1 = fakeBytes();
    await insertSession(id, h1);
    expect(await sqlstateOf(insertSession(id, h1))).toBe('23505');
    const h2 = fakeBytes();
    await insertToken(id, { tokenHash: h2 });
    expect(await sqlstateOf(insertToken(id, { tokenHash: h2 }))).toBe('23505');
  });

  test('TC-068 sessions の列は db.md §2 の 9 列だけで、IP と端末の列がない', async () => {
    const r = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'sessions' ORDER BY column_name`,
    );
    expect(r.rows.map((x) => x.column_name)).toEqual(
      [
        'created_at',
        'expires_at',
        'id',
        'invalidated_at',
        'last_seen_at',
        'reauthenticated_at',
        'resident_id',
        'second_factor_at',
        'token_hash',
      ],
    );
  });

  test('TC-068 6 表の時刻の列はどれも DB の既定を持たない（時計のアダプタの時刻を書く）', async () => {
    const r = await client.query<{ col: string }>(
      `SELECT table_name || '.' || column_name AS col FROM information_schema.columns
       WHERE table_schema = 'public' AND data_type = 'timestamp with time zone'
         AND column_default IS NOT NULL
         AND table_name IN ('residents', 'credentials', 'sessions', 'auth_tokens', 'staff_roles', 'rate_limit_buckets')`,
    );
    expect(r.rows.map((x) => x.col)).toEqual([]);
  });

  test('TC-068 auth_tokens の purpose と対の列の CHECK に外れる行は 23514', async () => {
    const id = await insertResident();
    const bad: Token[] = [
      { purpose: 'login' },
      { purpose: 'email_change' },
      { purpose: 'email_change', newEmail: MARK },
      { purpose: 'email_change', newEmailVersion: 1 },
      { purpose: 'password_reset', newEmail: MARK, newEmailVersion: 1 },
      { purpose: 'email_verification', newEmail: MARK },
      { purpose: 'email_verification', newEmailVersion: 1 },
      { mailToken: MARK },
      { mailTokenVersion: 1 },
      { purpose: 'email_change', newEmail: MARK, newEmailVersion: 1, usedAt: '2026-11-30T00:00:00Z', oldEmail: MARK },
      {
        purpose: 'email_change',
        newEmail: MARK,
        newEmailVersion: 1,
        usedAt: '2026-11-30T00:00:00Z',
        oldEmailVersion: 1,
      },
      { purpose: 'email_change', newEmail: MARK, newEmailVersion: 1, oldEmail: MARK, oldEmailVersion: 1 },
      { purpose: 'password_reset', usedAt: '2026-11-30T00:00:00Z', oldEmail: MARK, oldEmailVersion: 1 },
    ];
    for (const t of bad) {
      expect(await sqlstateOf(insertToken(id, t)), JSON.stringify({ ...t, newEmail: !!t.newEmail })).toBe('23514');
    }
  });

  test('TC-068 auth_tokens の CHECK に合う行は入る（used_at のある email_change の old_email_*）', async () => {
    const id = await insertResident();
    await insertToken(id, { purpose: 'email_verification', mailToken: MARK, mailTokenVersion: 1 });
    await insertToken(id, { purpose: 'password_reset' });
    await insertToken(id, { purpose: 'email_change', newEmail: MARK, newEmailVersion: 1 });
    await insertToken(id, {
      purpose: 'email_change',
      newEmail: MARK,
      newEmailVersion: 1,
      usedAt: '2026-11-30T00:00:00Z',
      oldEmail: MARK,
      oldEmailVersion: 1,
    });
  });

  test('TC-068 staff_roles の moderator の外のロールは 23514、同じ (resident_id, role) は 23505', async () => {
    const id = await insertResident();
    expect(await sqlstateOf(insertRole(id, 'resident'))).toBe('23514');
    await insertRole(id);
    expect(await sqlstateOf(insertRole(id))).toBe('23505');
  });

  test('TC-068 rate_limit_buckets の数えは ON CONFLICT で同じ窓の回数を足す', async () => {
    const key = fakeBytes();
    const upsert = () =>
      client.query<{ count: number }>(
        `INSERT INTO rate_limit_buckets (key, window_start, count, updated_at)
         VALUES ($1, '2026-11-30T00:00:00Z', 1, now())
         ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limit_buckets.count + 1, updated_at = now()
         RETURNING count`,
        [key],
      );
    expect((await upsert()).rows[0]!.count).toBe(1);
    expect((await upsert()).rows[0]!.count).toBe(2);
  });

  test('TC-068 ない住民を指す行は 23503（credentials・sessions・auth_tokens・staff_roles・tenancies）', async () => {
    expect(await sqlstateOf(insertCredential(MISSING))).toBe('23503');
    expect(await sqlstateOf(insertSession(MISSING))).toBe('23503');
    expect(await sqlstateOf(insertToken(MISSING))).toBe('23503');
    expect(await sqlstateOf(insertRole(MISSING))).toBe('23503');
    const a = await client.query<{ id: string }>(
      `INSERT INTO addresses (address_text, status) VALUES ('夕暮ヶ丘三丁目 2-5', 'active') RETURNING id`,
    );
    expect(
      await sqlstateOf(
        client.query(
          `INSERT INTO tenancies (resident_id, address_id, started_at, is_current) VALUES ($1, $2, now(), true)`,
          [MISSING, a.rows[0]!.id],
        ),
      ),
    ).toBe('23503');
  });

  test('TC-068 指す行がある住民の DELETE は 23503（外部キーは既定の NO ACTION）', async () => {
    const kinds: Array<(id: string) => Promise<unknown>> = [
      (id) => insertCredential(id),
      (id) => insertSession(id),
      (id) => insertToken(id),
      (id) => insertRole(id),
      async (id) => {
        const a = await client.query<{ id: string }>(
          `INSERT INTO addresses (address_text, status) VALUES ($1, 'active') RETURNING id`,
          [`夕暮ヶ丘三丁目 5-${seq++}`],
        );
        await client.query(
          `INSERT INTO tenancies (resident_id, address_id, started_at, is_current) VALUES ($1, $2, now(), true)`,
          [id, a.rows[0]!.id],
        );
      },
    ];
    for (const make of kinds) {
      const id = await insertResident();
      await make(id);
      expect(await sqlstateOf(client.query('DELETE FROM residents WHERE id = $1', [id]))).toBe('23503');
    }
    const r = await client.query<{ confdeltype: string }>(
      `SELECT DISTINCT confdeltype FROM pg_constraint
       WHERE contype = 'f' AND confrelid = 'residents'::regclass`,
    );
    expect(r.rows.map((x) => x.confdeltype)).toEqual(['a']);
  });

  test('TC-068 db.md §2 の 7 つの索引があり、TOTP の版の索引は部分索引', async () => {
    const r = await client.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND indexname = ANY($1::text[])`,
      [
        [
          'credentials_email_key_version_idx',
          'credentials_email_hmac_key_version_idx',
          'credentials_totp_key_version_idx',
          'sessions_resident_id_idx',
          'sessions_expires_at_idx',
          'auth_tokens_resident_id_idx',
          'auth_tokens_expires_at_idx',
        ],
      ],
    );
    expect(r.rows).toHaveLength(7);
    const defs = new Map(r.rows.map((x) => [x.indexname, x.indexdef]));
    expect(defs.get('credentials_totp_key_version_idx')).toMatch(/WHERE \(totp_key_version IS NOT NULL\)/);
    expect(defs.get('credentials_email_hmac_key_version_idx')).not.toMatch(/WHERE/);
  });
});
