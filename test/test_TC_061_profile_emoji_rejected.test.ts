import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { SESSION_REQUIRED_BODY, VALIDATION_FAILED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { buildTestWorker, patchMe, registerVerifyLogin } from './helpers/verified.js';

// TC-061（FR-124）: ニックネームと自己紹介（PATCH /api/v1/me）に絵文字があれば 400 `validation_failed` で、
// 同じ要求のほかの項目も含めて何も変わらない。顔文字と、U+FE0F のない ★ などは 200（YGO-111、api.md §7 F-02・§2.4）。
// 確かめる順（api.md §2.4・security.md §5.2）: 認証の 401 → 流量の制限の 429（本文を読む前、security.md §3.5）→ 絵文字の 400。
// 値はどれも偽物。登録（POST /api/v1/registrations）は nickname を受け取らない（api.md §7 F-02）。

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

async function profileRow(address: string): Promise<{ nickname: string | null; bio: string | null }> {
  const r = await t.db.query<{ nickname: string | null; bio: string | null }>(
    `SELECT r.nickname, r.bio FROM residents r JOIN tenancies t ON t.resident_id = r.id AND t.is_current
       JOIN addresses a ON a.id = t.address_id WHERE a.address_text = $1`,
    [address],
  );
  return r.rows[0]!;
}

const EMOJI_VALUES = [
  '\u{1F600}',
  '名前\u{1F600}',
  '★\u{FE0F}',
  '#\u{FE0F}\u{20E3}',
  '\u{1F44D}\u{1F3FB}',
  '\u{1F1EF}\u{1F1F5}',
  '\u{231A}',
];

const ALLOWED_VALUES = ['(^_^)', '(´・ω・`)', '★', '♪', '♥', '☀', '☎', '✉', '©', '®', '™'];

async function expectRejected(payload: unknown, cookie: string): Promise<void> {
  const res = await patchMe(t, payload, cookie);
  expect(res.statusCode, JSON.stringify(payload)).toBe(400);
  expect(res.body).toBe(VALIDATION_FAILED_BODY);
  expect(res.headers['cache-control']).toBe('no-store');
}

describe('TC-061 ニックネームと自己紹介の絵文字は 400 で何も変えない', () => {
  test('TC-061 ニックネームに絵文字があれば 400 で、元の値のまま', async () => {
    const address = ADDRESS_POOL[611]!;
    const a = await registerVerifyLogin(t, worker, mail, address);
    expect((await patchMe(t, { nickname: '元の名', bio: '元の自己紹介' }, a.cookie)).statusCode).toBe(200);
    for (const v of EMOJI_VALUES) await expectRejected({ nickname: v }, a.cookie);
    expect(await profileRow(address)).toEqual({ nickname: '元の名', bio: '元の自己紹介' });
  });

  test('TC-061 自己紹介に絵文字があれば（改行を含む値も）400 で、元の値のまま', async () => {
    const address = ADDRESS_POOL[612]!;
    const a = await registerVerifyLogin(t, worker, mail, address);
    expect((await patchMe(t, { nickname: '元の名', bio: '元の自己紹介' }, a.cookie)).statusCode).toBe(200);
    for (const v of EMOJI_VALUES) await expectRejected({ bio: v }, a.cookie);
    await expectRejected({ bio: '一行目\n二行目\u{1F600}' }, a.cookie);
    expect(await profileRow(address)).toEqual({ nickname: '元の名', bio: '元の自己紹介' });
  });

  test('TC-061 片方の項目だけが絵文字でも 400 で、正しい方の項目も変わらない', async () => {
    const address = ADDRESS_POOL[613]!;
    const a = await registerVerifyLogin(t, worker, mail, address);
    expect((await patchMe(t, { nickname: '元の名', bio: '元の自己紹介' }, a.cookie)).statusCode).toBe(200);
    await expectRejected({ nickname: '新しい名', bio: '新しい自己紹介\u{1F600}' }, a.cookie);
    await expectRejected({ nickname: '新しい名\u{1F600}', bio: '新しい自己紹介' }, a.cookie);
    await expectRejected({ nickname: '\u{1F600}', bio: null }, a.cookie);
    await expectRejected({ nickname: null, bio: '\u{1F600}' }, a.cookie);
    expect(await profileRow(address)).toEqual({ nickname: '元の名', bio: '元の自己紹介' });
  });

  test('TC-061 顔文字と、U+FE0F のない ★・♪・♥・☀・☎・✉・©・®・™ は 200 で、そのまま保存する', async () => {
    const address = ADDRESS_POOL[614]!;
    const a = await registerVerifyLogin(t, worker, mail, address);
    for (const v of ALLOWED_VALUES) {
      const res = await patchMe(t, { nickname: v, bio: `自己紹介${v}\n二行目` }, a.cookie);
      expect(res.statusCode, v).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(await profileRow(address)).toEqual({ nickname: v, bio: `自己紹介${v}\n二行目` });
    }
  });

  test('TC-061 セッションがない・壊れた Cookie は、本文が絵文字でも 400 ではなく 401', async () => {
    const address = ADDRESS_POOL[615]!;
    const a = await registerVerifyLogin(t, worker, mail, address);
    expect((await patchMe(t, { nickname: '元の名' }, a.cookie)).statusCode).toBe(200);
    const fake = `__Host-session=${'A'.repeat(43)}`;
    for (const cookie of [undefined, fake, '__Host-session=short']) {
      const res = await patchMe(t, { nickname: '\u{1F600}', bio: '\u{1F600}' }, cookie);
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(SESSION_REQUIRED_BODY);
    }
    expect(await profileRow(address)).toEqual({ nickname: '元の名', bio: null });
  });

  test(
    'TC-061 同じ住民の絵文字の要求 300 回はどれも 400 で、301 回目は 429。値は変わらない',
    async () => {
      const address = ADDRESS_POOL[616]!;
      const a = await registerVerifyLogin(t, worker, mail, address);
      // 既定の規則（300 回／5 分）は 400 の要求も数える。
      for (let i = 1; i <= 300; i++) {
        const res = await patchMe(t, { nickname: `名${i}\u{1F600}` }, a.cookie);
        expect(res.statusCode, `${i} 回目`).toBe(400);
      }
      const limited = await patchMe(t, { nickname: '\u{1F600}' }, a.cookie);
      expect(limited.statusCode).toBe(429);
      expect(limited.json().error.code).toBe('rate_limited');
      expect(await profileRow(address)).toEqual({ nickname: null, bio: null });
    },
    120_000,
  );
});
