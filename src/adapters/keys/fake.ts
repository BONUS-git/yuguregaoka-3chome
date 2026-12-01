// 開発・テストの偽の鍵（YGO-085、environment.md §3.3）。
// 鍵輪の変数の値は `EXAMPLE_KEY_DO_NOT_USE:<用途>:<版>` をカンマで並べたもの [assumed]。
// 各項目の文字列の SHA-256（32 バイト）を、その版の鍵にする。本物の鍵はここに来ない。
import { createHash } from 'node:crypto';
import { KEY_PURPOSES, type KeyPurpose, type Keyring } from './types.js';

export const FAKE_KEY_PREFIX = 'EXAMPLE_KEY_DO_NOT_USE';

// 鍵輪を受け付けない理由をすべて集めて 1 回で投げる。メッセージに鍵の材料（項目の文字列）は入れない。
export class KeyringError extends Error {
  readonly problems: readonly string[];
  constructor(variable: string, problems: readonly string[]) {
    super(`${variable} の鍵輪が正しくない:\n- ${problems.join('\n- ')}`);
    this.name = 'KeyringError';
    this.problems = problems;
  }
}

export interface FakeKeyringInput {
  // 問題のメッセージに出す変数の名前（例: EMAIL_KEYRING）。
  variable: string;
  purpose: KeyPurpose;
  keyring: string;
  currentVersion: number;
}

export function createFakeKeyring(input: FakeKeyringInput): Keyring {
  const { variable, purpose, keyring, currentVersion } = input;
  const problems: string[] = [];
  const keys = new Map<number, Buffer>();

  if (!(KEY_PURPOSES as readonly string[]).includes(purpose)) {
    problems.push(`用途は ${KEY_PURPOSES.join(', ')} のどれかにする`);
  }
  const items = keyring.split(',').map((s) => s.trim());
  if (keyring.trim() === '') {
    problems.push('鍵輪が空');
  } else {
    items.forEach((item, i) => {
      const n = i + 1;
      const parts = item.split(':');
      if (parts.length !== 3) {
        problems.push(`${n} 番目の項目が「${FAKE_KEY_PREFIX}:<用途>:<版>」の形でない`);
        return;
      }
      const [prefix, p, v] = parts as [string, string, string];
      if (prefix !== FAKE_KEY_PREFIX) {
        problems.push(`${n} 番目の項目が ${FAKE_KEY_PREFIX}: で始まらない（開発・テストは偽の鍵だけを使う、environment.md §3.3）`);
        return;
      }
      if (p !== purpose) {
        problems.push(`${n} 番目の項目の用途が ${purpose} でない`);
        return;
      }
      if (!/^[1-9][0-9]*$/.test(v)) {
        problems.push(`${n} 番目の項目の版が 1 以上の整数でない`);
        return;
      }
      const version = Number(v);
      if (keys.has(version)) {
        problems.push(`版 ${version} が 2 回ある`);
        return;
      }
      keys.set(version, createHash('sha256').update(item, 'utf8').digest());
    });
  }
  if (!Number.isInteger(currentVersion) || currentVersion < 1) {
    problems.push('いま使う版は 1 以上の整数にする');
  } else if (problems.length === 0 && !keys.has(currentVersion)) {
    problems.push(`いま使う版 ${currentVersion} が鍵輪にない`);
  }
  if (problems.length > 0) throw new KeyringError(variable, problems);

  const versions = [...keys.keys()].sort((a, b) => a - b);
  const key = (version: number): Buffer => {
    const k = keys.get(version);
    if (k === undefined) throw new KeyringError(variable, [`版 ${version} が鍵輪にない`]);
    return Buffer.from(k);
  };
  return Object.freeze({
    purpose,
    currentVersion,
    versions: Object.freeze(versions),
    key,
    currentKey: () => key(currentVersion),
  });
}
