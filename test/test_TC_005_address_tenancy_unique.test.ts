import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

// TC-005（FR-003、結合）: addresses.address_text の UNIQUE と、tenancies の is_current の部分一意に当たると挿入が失敗する（YGO-103）。
// DATABASE_URL は test/setup.ts がファイルごとの DB を指して組み立てる。住所は架空の偽の値（environment.md §4.2）。
// tenancies の行は resident_id を NULL で入れる（YGO-077 が residents への外部キーを足しても直さずに通る）[assumed]。

let client: pg.Client;

beforeAll(async () => {
  client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

async function insertAddress(text: string): Promise<string> {
  const r = await client.query<{ id: string }>(
    `INSERT INTO addresses (address_text, status) VALUES ($1, 'active') RETURNING id`,
    [text],
  );
  return r.rows[0]!.id;
}

async function insertTenancy(addressId: string, isCurrent: boolean): Promise<void> {
  await client.query(
    `INSERT INTO tenancies (resident_id, address_id, started_at, is_current) VALUES (NULL, $1, now(), $2)`,
    [addressId, isCurrent],
  );
}

async function sqlstateOf(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return undefined;
}

describe('TC-005 住所と居住の一意', () => {
  test('TC-005 同じ address_text の 2 回目の挿入は 23505 で失敗する', async () => {
    await insertAddress('夕暮ヶ丘三丁目 2-5');
    expect(await sqlstateOf(insertAddress('夕暮ヶ丘三丁目 2-5'))).toBe('23505');
  });

  test('TC-005 同じ住所に is_current = true の 2 行目は 23505 で失敗する', async () => {
    const id = await insertAddress('夕暮ヶ丘三丁目 3-1');
    await insertTenancy(id, true);
    expect(await sqlstateOf(insertTenancy(id, true))).toBe('23505');
  });

  test('TC-005 is_current = false の行は同じ住所に現在の行があっても入る', async () => {
    const id = await insertAddress('夕暮ヶ丘三丁目 4-2');
    await insertTenancy(id, true);
    await insertTenancy(id, false);
    const r = await client.query<{ n: string }>(
      'SELECT count(*) AS n FROM tenancies WHERE address_id = $1',
      [id],
    );
    expect(r.rows[0]!.n).toBe('2');
  });
});
