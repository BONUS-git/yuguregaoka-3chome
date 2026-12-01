import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  FAKE_KEY_PREFIX,
  KeyringError,
  createFakeKeyring,
  createWebKeyProvider,
  createWorkerKeyProvider,
  type KeyPurpose,
} from '../src/adapters/keys/index.js';

// TC-070: KeyProvider の偽の鍵（YGO-085、ADR-0006・ADR-0021・environment.md §3.3）。
// 部品のテスト。鍵を使う TC（TC-018・TC-019・TC-020・TC-023・TC-001）は FR のチケットで確かめる。
// 鍵の材料と期待値は実行時に組み立て、16 進の鍵などの固定の値をファイルに書かない。

const item = (purpose: KeyPurpose, version: number): string => `${FAKE_KEY_PREFIX}:${purpose}:${version}`;
const ring = (purpose: KeyPurpose, ...versions: number[]): string =>
  versions.map((v) => item(purpose, v)).join(',');
const sha256 = (s: string): Buffer => createHash('sha256').update(s, 'utf8').digest();

function keyringError(fn: () => unknown): KeyringError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(KeyringError);
    return e as KeyringError;
  }
  throw new Error('KeyringError にならなかった');
}

describe('TC-070 KeyProvider の偽の鍵', () => {
  test('TC-070 版ごとの鍵は鍵輪の項目の文字列の SHA-256 の 32 バイト', () => {
    const k = createFakeKeyring({
      variable: 'EMAIL_KEYRING',
      purpose: 'email',
      keyring: ring('email', 1),
      currentVersion: 1,
    });
    expect(k.purpose).toBe('email');
    expect(k.versions).toEqual([1]);
    expect(k.key(1).length).toBe(32);
    expect(k.key(1).equals(sha256(item('email', 1)))).toBe(true);
    expect(k.currentKey().equals(k.key(1))).toBe(true);
  });

  test('TC-070 2 つの版を持つ鍵輪で、いま使う版を入れ替えても古い版の鍵を引ける（ADR-0021）', () => {
    const before = createFakeKeyring({
      variable: 'EMAIL_KEYRING',
      purpose: 'email',
      keyring: ring('email', 1, 2),
      currentVersion: 1,
    });
    const after = createFakeKeyring({
      variable: 'EMAIL_KEYRING',
      purpose: 'email',
      keyring: ring('email', 2, 1),
      currentVersion: 2,
    });
    expect(before.versions).toEqual([1, 2]);
    expect(after.versions).toEqual([1, 2]);
    expect(before.currentKey().equals(sha256(item('email', 1)))).toBe(true);
    expect(after.currentKey().equals(sha256(item('email', 2)))).toBe(true);
    expect(after.key(1).equals(before.key(1))).toBe(true);
    expect(after.key(1).equals(after.key(2))).toBe(false);
    // 鍵輪にない版は断る。
    expect(keyringError(() => after.key(3)).problems).toEqual(['版 3 が鍵輪にない']);
  });

  test('TC-070 返す鍵は写しで、書き換えても鍵輪の鍵は変わらない', () => {
    const k = createFakeKeyring({
      variable: 'EMAIL_HMAC_KEYRING',
      purpose: 'email_hmac',
      keyring: ring('email_hmac', 1),
      currentVersion: 1,
    });
    const got = k.key(1);
    got.fill(0);
    expect(k.key(1).equals(sha256(item('email_hmac', 1)))).toBe(true);
    expect(k.key(1)).not.toBe(k.key(1));
  });

  test('TC-070 形の外の鍵輪を問題をまとめて断り、メッセージに鍵の材料を出さない', () => {
    // 偽の鍵でない値（実行時に組み立てた例の文字列）。
    const notFake = ['EXAMPLE', 'NOT', 'A', 'FAKE', 'KEY'].join('_') + ':email:1';
    const cases: { keyring: string; current: number; want: string }[] = [
      { keyring: '', current: 1, want: '鍵輪が空' },
      { keyring: '   ', current: 1, want: '鍵輪が空' },
      { keyring: `${FAKE_KEY_PREFIX}:email`, current: 1, want: '1 番目の項目が' },
      { keyring: notFake, current: 1, want: `${FAKE_KEY_PREFIX}: で始まらない` },
      { keyring: item('email_hmac', 1), current: 1, want: '用途が email でない' },
      { keyring: `${FAKE_KEY_PREFIX}:email:0`, current: 1, want: '版が 1 以上の整数でない' },
      { keyring: `${FAKE_KEY_PREFIX}:email:01`, current: 1, want: '版が 1 以上の整数でない' },
      { keyring: ring('email', 1, 1), current: 1, want: '版 1 が 2 回ある' },
      { keyring: ring('email', 1), current: 2, want: 'いま使う版 2 が鍵輪にない' },
      { keyring: ring('email', 1), current: 0, want: 'いま使う版は 1 以上の整数にする' },
    ];
    for (const c of cases) {
      const e = keyringError(() =>
        createFakeKeyring({ variable: 'EMAIL_KEYRING', purpose: 'email', keyring: c.keyring, currentVersion: c.current }),
      );
      expect(e.message).toContain('EMAIL_KEYRING');
      expect(e.problems.some((p) => p.includes(c.want)), `${c.want}: ${e.problems.join(' / ')}`).toBe(true);
      for (const part of c.keyring.split(',').filter((s) => s.trim() !== '')) {
        expect(e.message).not.toContain(part);
      }
    }
    // 2 つの問題を 1 回で返す。
    const two = keyringError(() =>
      createFakeKeyring({
        variable: 'EMAIL_KEYRING',
        purpose: 'email',
        keyring: `${notFake},${FAKE_KEY_PREFIX}:email:x`,
        currentVersion: 1,
      }),
    );
    expect(two.problems).toHaveLength(2);
  });

  test('TC-070 web は email と email_hmac の鍵輪を持ち、worker は email の鍵輪だけを持つ（security.md §6.1）', () => {
    const web = createWebKeyProvider({
      emailKeyring: ring('email', 1, 2),
      emailKeyCurrentVersion: 2,
      emailHmacKeyring: ring('email_hmac', 1),
      emailHmacKeyCurrentVersion: 1,
    });
    expect(web.email.purpose).toBe('email');
    expect(web.email.currentVersion).toBe(2);
    expect(web.emailHmac.purpose).toBe('email_hmac');
    expect(web.emailHmac.currentKey().equals(sha256(item('email_hmac', 1)))).toBe(true);
    expect(web.email.key(1).equals(web.emailHmac.key(1))).toBe(false);

    const worker = createWorkerKeyProvider({ emailKeyring: ring('email', 1, 2), emailKeyCurrentVersion: 2 });
    expect(Object.keys(worker)).toEqual(['email']);
    expect(worker.email.key(1).equals(web.email.key(1))).toBe(true);

    // 用途の違う鍵輪を渡すと断る。
    const e = keyringError(() =>
      createWebKeyProvider({
        emailKeyring: ring('email', 1),
        emailKeyCurrentVersion: 1,
        emailHmacKeyring: ring('email', 1),
        emailHmacKeyCurrentVersion: 1,
      }),
    );
    expect(e.message).toContain('EMAIL_HMAC_KEYRING');
  });

  test('TC-070 KeyProvider のコードは手紙の鍵（LETTER_KEYRING）を読まない', () => {
    const dir = fileURLToPath(new URL('../src/adapters/keys/', import.meta.url));
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/LETTER_KEYRING|letterKeyring/);
    }
  });
});
