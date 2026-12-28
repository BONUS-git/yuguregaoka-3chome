import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { createFakeKeyring } from '../src/adapters/keys/fake.js';
import { emailHmacPairsCondition, emailHmacsAllVersions } from '../src/domain/auth/email.js';

// TC-151（FR-092, NFR-013、部品）: メールアドレスの HMAC の (版, 値) の条件 `emailHmacPairsCondition`（YGO-227、G-104）。
// - 組が空なら何にも当たらない `(false)` で、values を変えない。
// - 組ごとに (版, 値) を values に足し、`$n` の番号が続く。
// - 条件の手書きは email.ts だけ。ログインとメールのトークンの依頼がこの関数を使う。
// DB もネットワークも使わない。鍵はどれも偽物。

const ring = createFakeKeyring({
  variable: 'EMAIL_HMAC_KEYRING',
  purpose: 'email_hmac',
  keyring: 'EXAMPLE_KEY_DO_NOT_USE:email_hmac:1,EXAMPLE_KEY_DO_NOT_USE:email_hmac:2',
  currentVersion: 2,
});

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

function sourceFiles(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sourceFiles(new URL(`${e.name}/`, dir)) : [new URL(e.name, dir).pathname],
  );
}

describe('TC-151 emailHmacPairsCondition', () => {
  test('組が空なら (false) を返し、values を変えない', () => {
    const values: unknown[] = [];
    expect(emailHmacPairsCondition([], values)).toBe('(false)');
    expect(values).toEqual([]);
  });

  test('組が 2 つなら OR でつなぎ、values に (版, 値) の順に入る', () => {
    const hmacs = emailHmacsAllVersions('someone@example.test', ring);
    const values: unknown[] = [];
    expect(emailHmacPairsCondition(hmacs, values)).toBe(
      '((c.email_hmac_key_version = $1 AND c.email_hmac = $2) OR (c.email_hmac_key_version = $3 AND c.email_hmac = $4))',
    );
    expect(values).toEqual([1, hmacs[0]!.value, 2, hmacs[1]!.value]);
  });

  test('values に先に入っているときは、番号がその続きから振られる', () => {
    const hmacs = emailHmacsAllVersions('someone@example.test', ring);
    const values: unknown[] = ['a', 'b'];
    const sql = emailHmacPairsCondition(hmacs, values);
    expect(sql).toContain('c.email_hmac_key_version = $3 AND c.email_hmac = $4');
    expect(sql).toContain('c.email_hmac_key_version = $5 AND c.email_hmac = $6');
    expect(values).toHaveLength(6);
    expect(values.slice(0, 2)).toEqual(['a', 'b']);
  });

  test('大文字を混ぜたアドレスでも values が同じになる', () => {
    const a: unknown[] = [];
    const b: unknown[] = [];
    emailHmacPairsCondition(emailHmacsAllVersions('someone@example.test', ring), a);
    emailHmacPairsCondition(emailHmacsAllVersions('SomeOne@Example.TEST', ring), b);
    expect(b).toEqual(a);
  });

  test('ログインとメールのトークンの依頼がこの関数を使う', () => {
    expect(read('../src/domain/auth/login.ts')).toContain('emailHmacPairsCondition(');
    expect(read('../src/domain/auth/mail-token-request.ts')).toContain('emailHmacPairsCondition(');
  });

  test('(版, 値) の条件の手書きは email.ts だけ', () => {
    const hits = sourceFiles(new URL('../src/', import.meta.url))
      .filter((p) => p.endsWith('.ts'))
      .filter((p) => readFileSync(p, 'utf8').includes('c.email_hmac_key_version = '));
    expect(hits.map((p) => p.split('/').slice(-3).join('/'))).toEqual(['domain/auth/email.ts']);
  });
});
