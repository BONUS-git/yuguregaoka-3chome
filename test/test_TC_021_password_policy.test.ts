import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { LEAKED_PASSWORDS } from '../src/domain/auth/leaked-passwords.js';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, checkPassword } from '../src/domain/auth/password-policy.js';
import { VALIDATION_FAILED_BODY } from '../src/http/errors.js';
import { type TestApp, buildTestApp, countRows, mailJobs, postRegistration, registrationBody } from './helpers/app.js';
import { hasAddressRow } from './helpers/registrations.js';

// TC-021（FR-092、単体）: パスワードの検査が 11 文字を拒み 12 文字を通す。漏えいの辞書の偽の語を拒む
// （security.md §3.2、YGO-119）。登録の経路も同じ関数で断り、400 では行も J18 も作らない。
// 値は偽物（辞書の語は example-leaked-password-NNNN、メールアドレスは example.com）。ネットワークを使わない。

const LEAKED = 'example-leaked-password-0001';

describe('TC-021 パスワードの検査（単体）', () => {
  test('TC-021 11 文字を拒み 12 文字を通す（ASCII と仮名、コードポイントで数える）', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(12);
    expect(checkPassword('a'.repeat(11))).toEqual({ ok: false, reason: 'too_short' });
    expect(checkPassword('a'.repeat(12))).toEqual({ ok: true });
    expect(checkPassword('ゆ'.repeat(11))).toEqual({ ok: false, reason: 'too_short' });
    expect(checkPassword('ゆ'.repeat(12))).toEqual({ ok: true });
    // サロゲートペアの文字は 1 文字と数える。
    expect(checkPassword('𩸽'.repeat(11))).toEqual({ ok: false, reason: 'too_short' });
    expect(checkPassword('𩸽'.repeat(12))).toEqual({ ok: true });
    expect(checkPassword('')).toEqual({ ok: false, reason: 'too_short' });
  });

  test('TC-021 1,024 文字を通し 1,025 文字を拒む', () => {
    expect(PASSWORD_MAX_LENGTH).toBe(1024);
    expect(checkPassword('b'.repeat(1024))).toEqual({ ok: true });
    expect(checkPassword('b'.repeat(1025))).toEqual({ ok: false, reason: 'too_long' });
  });

  test('TC-021 漏えいの辞書の偽の語と、大文字・全角を混ぜたその変種を拒む', () => {
    expect(LEAKED_PASSWORDS.has(LEAKED)).toBe(true);
    for (const word of LEAKED_PASSWORDS) {
      expect([...word].length).toBeGreaterThanOrEqual(PASSWORD_MIN_LENGTH);
      expect(checkPassword(word)).toEqual({ ok: false, reason: 'leaked' });
    }
    expect(checkPassword('Example-Leaked-PASSWORD-0001')).toEqual({ ok: false, reason: 'leaked' });
    // 全角の英数字は NFKC で半角にそろう。
    expect(checkPassword('ｅｘａｍｐｌｅ-leaked-password-0001')).toEqual({ ok: false, reason: 'leaked' });
    // 辞書にない語（1 文字違い）は通す。
    expect(checkPassword('example-leaked-password-0009')).toEqual({ ok: true });
  });
});

describe('TC-021 登録の経路が同じ検査で断る', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await buildTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  test('TC-021 11 文字・辞書の語（大文字を混ぜた変種も）は 400 validation_failed で、行も J18 も作らない', async () => {
    const before = { rows: await countRows(t.db), jobs: (await mailJobs(t.db)).length };
    const cases = ['c'.repeat(11), LEAKED, 'EXAMPLE-leaked-password-0002', 'd'.repeat(1025)];
    for (const [i, password] of cases.entries()) {
      const address = ADDRESS_POOL[6101 + i]!;
      const res = await postRegistration(t, registrationBody(address, { password }));
      expect(res.statusCode).toBe(400);
      expect(res.body).toBe(VALIDATION_FAILED_BODY);
      expect(await hasAddressRow(t.db, address)).toBe(false);
    }
    expect(await countRows(t.db)).toEqual(before.rows);
    expect((await mailJobs(t.db)).length).toBe(before.jobs);
  });

  test('TC-021 12 文字のパスワードなら 201', async () => {
    const address = ADDRESS_POOL[6111]!;
    const res = await postRegistration(t, registrationBody(address, { password: 'e'.repeat(12) }));
    expect(res.statusCode).toBe(201);
    expect(await hasAddressRow(t.db, address)).toBe(true);
  });
});
