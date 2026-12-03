import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { SESSION_REQUIRED_BODY, VALIDATION_FAILED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { buildTestWorker, getMe, patchMe, registerVerifyLogin } from './helpers/verified.js';

// TC-046（FR-113・FR-127）: 年齢と誕生日はあとから変えられない（ADR-0093 の D2、api.md §7 F-02、YGO-114）。
// - PATCH /api/v1/me に age か birthday があると 400 `validation_failed` で、同じ要求のほかの項目も、
//   年齢と誕生日の 4 列（age_at_registration・age_base_date・birthday_month・birthday_day）も変わらない。
// - 経路の守り（security.md §3.5 の既定の行）: セッションがなければ 401、age の 400 も既定の流量の制限に数え、
//   301 回目は 429 で何も変えない。
// - ルートの一覧に年齢と誕生日を書き換える経路がなく、src のどの UPDATE 文も 4 列を書かない。
// 値はどれも偽物（example.com・文書用の IP・住所のプールの住所）。

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;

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

interface Row {
  nickname: string | null;
  bio: string | null;
  age_at_registration: number;
  age_base_date: string;
  birthday_month: number;
  birthday_day: number;
}

async function rowOf(address: string): Promise<Row> {
  const r = await t.db.query<Row>(
    `SELECT r.nickname, r.bio, r.age_at_registration, r.age_base_date::text AS age_base_date,
            r.birthday_month, r.birthday_day
       FROM residents r JOIN tenancies t ON t.resident_id = r.id AND t.is_current
       JOIN addresses a ON a.id = t.address_id WHERE a.address_text = $1`,
    [address],
  );
  return r.rows[0]!;
}

const REGISTERED = { age_at_registration: 41, age_base_date: '2026-12-01', birthday_month: 7, birthday_day: 15 };

describe('TC-046 年齢と誕生日は変えられない', () => {
  test('TC-046 PATCH /me の age・birthday は、単独・ほかの項目と一緒・null・同じ値のどれも 400 で、何も変えない', async () => {
    const address = ADDRESS_POOL[701]!;
    const a = await registerVerifyLogin(t, worker, mail, address, { age: 41, birthday: '07-15' });
    expect((await patchMe(t, { nickname: '元の名', bio: '元の自己紹介' }, a.cookie)).statusCode).toBe(200);
    const before = await rowOf(address);
    expect(before).toEqual({ nickname: '元の名', bio: '元の自己紹介', ...REGISTERED });

    const bad: unknown[] = [
      { age: 42 },
      { age: 41 },
      { age: null },
      { age: '42' },
      { birthday: '07-16' },
      { birthday: '07-15' },
      { birthday: null },
      { age: 42, birthday: '07-16' },
      { nickname: '新しい名', age: 42 },
      { bio: '新しい自己紹介', birthday: '07-16' },
      { nickname: '新しい名', bio: '新しい自己紹介', age: 42, birthday: '07-16' },
      { age_at_registration: 42 },
      { birthday_month: 8, birthday_day: 1 },
      { age_base_date: '2020-01-01' },
    ];
    for (const payload of bad) {
      const res = await patchMe(t, payload, a.cookie);
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
      expect(res.body).toBe(VALIDATION_FAILED_BODY);
      expect(res.headers['cache-control']).toBe('no-store');
    }
    expect(await rowOf(address)).toEqual(before);
    expect((await getMe(t, a.cookie)).json()).toEqual({
      address,
      nickname: '元の名',
      bio: '元の自己紹介',
      age: 41,
      birthday: '07-15',
    });
  });

  test('TC-046 正しい PATCH の 200 は {address, nickname, bio} だけで、年齢と誕生日の 4 列を変えない', async () => {
    const address = ADDRESS_POOL[702]!;
    const a = await registerVerifyLogin(t, worker, mail, address, { age: 41, birthday: '07-15' });
    const res = await patchMe(t, { nickname: '坂の上の住民' }, a.cookie);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ address, nickname: '坂の上の住民', bio: null });
    expect(await rowOf(address)).toEqual({ nickname: '坂の上の住民', bio: null, ...REGISTERED });
  });

  test('TC-046 守り: セッションがない・壊れた Cookie の age・birthday は 401 で何も変えない', async () => {
    const address = ADDRESS_POOL[703]!;
    await registerVerifyLogin(t, worker, mail, address, { age: 41, birthday: '07-15' });
    const before = await rowOf(address);
    for (const cookie of [undefined, `__Host-session=${'A'.repeat(43)}`, '__Host-session=short']) {
      for (const payload of [{ age: 42 }, { birthday: '07-16' }]) {
        const res = await patchMe(t, payload, cookie);
        expect(res.statusCode).toBe(401);
        expect(res.body).toBe(SESSION_REQUIRED_BODY);
      }
    }
    expect(await rowOf(address)).toEqual(before);
  });

  test(
    'TC-046 守り: age の 400 も既定の流量の制限（300 回／5 分）に数え、301 回目は 429 で何も変えない',
    async () => {
      const address = ADDRESS_POOL[704]!;
      const a = await registerVerifyLogin(t, worker, mail, address, { age: 41, birthday: '07-15' });
      for (let i = 1; i <= 300; i++) {
        const res = await patchMe(t, i % 2 === 0 ? { age: 42 } : { birthday: '07-16' }, a.cookie);
        expect(res.statusCode, `${i} 回目`).toBe(400);
      }
      const limited = await patchMe(t, { nickname: '超えた', age: 42 }, a.cookie);
      expect(limited.statusCode).toBe(429);
      expect((limited.json() as { error: { code: string } }).error.code).toBe('rate_limited');
      expect(await rowOf(address)).toEqual({ nickname: null, bio: null, ...REGISTERED });
    },
    120_000,
  );

  test('TC-046 ルートの一覧に年齢と誕生日を書き換える経路がない', async () => {
    const routes = t.app.printRoutes({ commonPrefix: false }).toLowerCase();
    expect(routes).not.toMatch(/age|birthday/);
    // 本人のプロフィールの書き換えは PATCH /api/v1/me だけ（その本文の age・birthday は上で 400 を確かめた）。
    expect(t.app.hasRoute({ method: 'PATCH', url: '/api/v1/me' })).toBe(true);
    expect(t.app.hasRoute({ method: 'PUT', url: '/api/v1/me' })).toBe(false);
  });

  test('TC-046 src のどの UPDATE 文も、年齢と誕生日の 4 列を書かない', () => {
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|sql)$/.test(e.name)) files.push(p);
      }
    };
    walk('src');
    expect(files.length).toBeGreaterThan(0);
    let updates = 0;
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      // UPDATE から文の終わり（バッククォート・セミコロン）までを 1 文として見る。
      for (const m of text.matchAll(/\bUPDATE\b[^`;]*/gi)) {
        updates += 1;
        expect(m[0], `${f} の UPDATE 文`).not.toMatch(/age_at_registration|age_base_date|birthday_month|birthday_day/);
      }
    }
    // 少なくとも PATCH /me の UPDATE 文を見ている。
    expect(updates).toBeGreaterThan(0);
  });
});
