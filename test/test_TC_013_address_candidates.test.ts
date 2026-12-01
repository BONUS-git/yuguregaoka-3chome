import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { type TestApp, buildTestApp } from './helpers/app.js';

// TC-013（FR-010、API）: 候補は認証なしで 200、2 件以上で、件数の項目がない（YGO-090、api.md §7 F-01）。

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp();
});

afterAll(async () => {
  await t.close();
});

describe('TC-013 住所の候補', () => {
  test('TC-013 認証なしで 200、キーは candidates と address だけで、2 件以上のプールの住所を重複なく返す', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/v1/addresses/candidates' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.json() as { candidates: { address: string }[] };
    expect(Object.keys(body)).toEqual(['candidates']);
    expect(body.candidates.length).toBeGreaterThanOrEqual(2);
    const pool = new Set(ADDRESS_POOL);
    for (const c of body.candidates) {
      expect(Object.keys(c)).toEqual(['address']);
      expect(pool.has(c.address)).toBe(true);
    }
    expect(new Set(body.candidates.map((c) => c.address)).size).toBe(body.candidates.length);
  });

  test('TC-013 addresses に行のある住所は候補に出ず、使われたことのない住所だけを返す', async () => {
    const left = [ADDRESS_POOL[0]!, ADDRESS_POOL[5000]!, ADDRESS_POOL[ADDRESS_POOL.length - 1]!];
    const used = ADDRESS_POOL.filter((a) => !left.includes(a));
    await t.db.query(
      `INSERT INTO addresses (address_text, status, created_at)
       SELECT a, 'active', $2 FROM unnest($1::text[]) AS a`,
      [used, t.clock.now()],
    );
    for (let i = 0; i < 5; i++) {
      const res = await t.app.inject({ method: 'GET', url: '/api/v1/addresses/candidates' });
      expect(res.statusCode).toBe(200);
      const got = (res.json() as { candidates: { address: string }[] }).candidates.map((c) => c.address);
      expect([...got].sort()).toEqual([...left].sort());
    }
  });
});
