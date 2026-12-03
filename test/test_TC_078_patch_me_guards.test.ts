import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { BIO_MAX_LENGTH, NICKNAME_MAX_LENGTH } from '../src/domain/residents/me.js';
import { SESSION_REQUIRED_BODY, VALIDATION_FAILED_BODY } from '../src/http/errors.js';
import { RATE_LIMITED_MESSAGE } from '../src/rate-limit/limiter.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { buildTestWorker, patchMe, registerVerifyLogin } from './helpers/verified.js';

// TC-078（FR-009、FR-008）: PATCH /api/v1/me の守り（YGO-110、api.md §7 F-02・security.md §3.5 の既定の行）。
// セッションがなければ本文を読む前に 401。本文の形が違えば 400 `validation_failed`。上限ちょうどの値は通る。
// 同じ住民の 301 回目（既定の規則、300 回／5 分）は 429。401・400・429 のどれでも DB の値は変わらない。値はどれも偽物。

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

// U+2000B（CJK 統合漢字拡張 B、絵文字ではない）。UTF-16 では 2 単位、コードポイントでは 1 文字。
const ASTRAL = '\u{2000B}';

describe('TC-078 PATCH /api/v1/me の守り（401・400・長さの上限・429）', () => {
  test('TC-078 セッションがない・壊れた Cookie は、本文によらず 401 で何も変えない', async () => {
    const address = ADDRESS_POOL[601]!;
    const a = await registerVerifyLogin(t, worker, mail, address);
    expect((await patchMe(t, { nickname: '元の名' }, a.cookie)).statusCode).toBe(200);
    const fake = `__Host-session=${'A'.repeat(43)}`;
    for (const cookie of [undefined, fake, '__Host-session=short']) {
      for (const payload of [{ nickname: '書き換え' }, '{not json', { age: 20 }]) {
        const res = await patchMe(t, payload, cookie);
        expect(res.statusCode).toBe(401);
        expect(res.body).toBe(SESSION_REQUIRED_BODY);
        expect(res.headers['cache-control']).toBe('no-store');
      }
    }
    expect(await profileRow(address)).toEqual({ nickname: '元の名', bio: null });
  });

  test('TC-078 本文の形が違えば 400 `validation_failed` で、ニックネームも自己紹介も変えない', async () => {
    const address = ADDRESS_POOL[602]!;
    const a = await registerVerifyLogin(t, worker, mail, address);
    expect((await patchMe(t, { nickname: '元の名', bio: '元の自己紹介' }, a.cookie)).statusCode).toBe(200);

    const bad: unknown[] = [
      '{not json',
      'null',
      '[]',
      '"nickname"',
      '42',
      {},
      { unknown: 'x' },
      { nickname: '新しい名', age: 31 },
      { birthday: '04-02' },
      { age: 31 },
      { nickname: '新しい名', bio: '新しい自己紹介', photo: 'example.png' },
      { nickname: 1 },
      { nickname: true },
      { nickname: ['名'] },
      { nickname: { text: '名' } },
      { nickname: '' },
      { nickname: '   ' },
      { nickname: '　' },
      { nickname: 'あ'.repeat(NICKNAME_MAX_LENGTH + 1) },
      { nickname: ASTRAL.repeat(NICKNAME_MAX_LENGTH + 1) },
      { nickname: '一行目\n二行目' },
      { nickname: '名\t前' },
      { nickname: '名\u0007' },
      { nickname: '名\u0000' },
      { nickname: '名\u0085' },
      { nickname: '名\ud800' },
      { bio: '' },
      { bio: '\n\n' },
      { bio: 'い'.repeat(BIO_MAX_LENGTH + 1) },
      { bio: '自己紹介\r\nです' },
      { bio: '自己紹介\tです' },
      { bio: 5 },
      { nickname: '新しい名', bio: '' },
    ];
    for (const payload of bad) {
      const res = await patchMe(t, payload, a.cookie);
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
      expect(res.body).toBe(VALIDATION_FAILED_BODY);
      expect(res.headers['cache-control']).toBe('no-store');
    }
    expect(await profileRow(address)).toEqual({ nickname: '元の名', bio: '元の自己紹介' });
  });

  test('TC-078 上限ちょうどの長さ（コードポイントで数える）と、自己紹介の改行は通る', async () => {
    const address = ADDRESS_POOL[603]!;
    const a = await registerVerifyLogin(t, worker, mail, address);
    const ok: Array<{ nickname?: string | null; bio?: string | null }> = [
      { nickname: 'あ'.repeat(NICKNAME_MAX_LENGTH) },
      { nickname: ASTRAL.repeat(NICKNAME_MAX_LENGTH) },
      { nickname: '1' },
      { bio: 'い'.repeat(BIO_MAX_LENGTH) },
      { bio: `${'い'.repeat(BIO_MAX_LENGTH - 2)}\nう` },
      { nickname: ' 前後に空白 ', bio: null },
    ];
    for (const payload of ok) {
      const res = await patchMe(t, payload, a.cookie);
      expect(res.statusCode, JSON.stringify(payload).slice(0, 40)).toBe(200);
      const row = await profileRow(address);
      for (const [k, v] of Object.entries(payload)) expect(row[k as 'nickname' | 'bio']).toBe(v);
    }
  });

  test(
    'TC-078 同じ住民の 301 回目は 429（残りの数・Retry-After なし）で変えない。ほかの住民は別に数え、窓が変われば戻る',
    async () => {
      const address = ADDRESS_POOL[604]!;
      const a = await registerVerifyLogin(t, worker, mail, address);
      const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[605]!);
      // 200 と 400 を混ぜて 300 回。どちらも数える。
      for (let i = 1; i <= 300; i++) {
        const res = await patchMe(t, i % 3 === 0 ? { nickname: '' } : { nickname: `名${i}` }, a.cookie);
        expect(res.statusCode, `${i} 回目`).toBe(i % 3 === 0 ? 400 : 200);
      }
      expect(await profileRow(address)).toEqual({ nickname: '名299', bio: null });

      const limited = await patchMe(t, { nickname: '超えた', bio: '超えた' }, a.cookie);
      expect(limited.statusCode).toBe(429);
      expect(limited.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
      expect(limited.headers['retry-after']).toBeUndefined();
      expect(limited.body).not.toMatch(/remaining|reset|retry|残り/i);
      // 本文を読む前に 429 にする（読めない本文も 429）。
      expect((await patchMe(t, '{not json', a.cookie)).statusCode).toBe(429);
      expect(await profileRow(address)).toEqual({ nickname: '名299', bio: null });

      expect((await patchMe(t, { nickname: 'ほかの住民' }, b.cookie)).statusCode).toBe(200);

      // 5 分の窓が変われば戻る。
      t.clock.set(new Date(new Date(TEST_START).getTime() + 5 * 60_000));
      expect((await patchMe(t, { nickname: '戻った' }, a.cookie)).statusCode).toBe(200);
      expect(await profileRow(address)).toEqual({ nickname: '戻った', bio: null });
    },
    120_000,
  );
});
