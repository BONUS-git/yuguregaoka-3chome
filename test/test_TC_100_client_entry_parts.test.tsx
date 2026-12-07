import { describe, expect, test } from 'vitest';
import { screenOfHash } from '../src/client/ClientRoot.js';
import { devApiTargetOf } from '../vite.config.js';

// TC-100（NFR-016・NFR-049、部品）のテスト。画面の入口の部品（YGO-169、G-109）を確かめる:
// - vite.config.ts の devApiTargetOf: CLIENT_DEV_API_TARGET の値で中継先を決め、
//   http: のループバックでなければ値を出さずに起動を断る（.ai/environment.md §3.2・§8.1）。
// - src/client/ClientRoot.tsx の screenOfHash: URL の # で登録の画面と地図の画面を開き分ける。
// 部品だけを確かめ、A-21 の MC-001〜MC-003（マスターが実機で確かめる）や FR の TC には数えない。
// 開発のサーバーは起こさず、ネットワークにもポートにも触れない。値はどれも偽の値。

// 漏れを探す目印。エラーの文にこの値が出たら、値を出したことになる。
const MARKER = 'EXAMPLE_MARKER_DO_NOT_USE';

function messageOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('投げなかった');
}

describe('TC-100 devApiTargetOf（CLIENT_DEV_API_TARGET の中継先の守り）', () => {
  test('TC-100 未設定・空・空白だけなら null（偽の応答を使う）', () => {
    expect(devApiTargetOf(undefined)).toBeNull();
    expect(devApiTargetOf('')).toBeNull();
    expect(devApiTargetOf('   ')).toBeNull();
  });

  test('TC-100 http: のループバック（127.0.0.1・localhost・[::1]）は通り、origin を返す', () => {
    expect(devApiTargetOf('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
    expect(devApiTargetOf('http://localhost:3000')).toBe('http://localhost:3000');
    expect(devApiTargetOf('http://[::1]:3000')).toBe('http://[::1]:3000');
  });

  test.each([
    ['https: のループバック', `https://127.0.0.1:3000/${MARKER}`],
    ['LAN の IP', `http://192.168.0.10:3000/${MARKER}`],
    ['外のホスト', `http://${MARKER.toLowerCase().replaceAll('_', '-')}.example.invalid:3000`],
    ['ループバックの名前を前に置いた外のホスト', `http://127.0.0.1.${MARKER.toLowerCase().replaceAll('_', '-')}.example.invalid`],
    ['URL として読めない値', `${MARKER} not a url`],
  ])('TC-100 %s は投げ、エラーの文に値が入らない', (_label, value) => {
    const message = messageOf(() => devApiTargetOf(value));
    expect(message).toContain('CLIENT_DEV_API_TARGET');
    expect(message).not.toContain(value);
    expect(message.toLowerCase()).not.toContain(MARKER.toLowerCase().replaceAll('_', '-'));
    expect(message).not.toContain(MARKER);
    expect(message).not.toContain('192.168.0.10');
  });
});

describe('TC-100 screenOfHash（# での画面の開き分け）', () => {
  test('TC-100 #/map なら地図の画面', () => {
    expect(screenOfHash('#/map')).toBe('map');
  });

  test('TC-100 #/register・空・ほかの # は登録の画面', () => {
    expect(screenOfHash('#/register')).toBe('register');
    expect(screenOfHash('')).toBe('register');
    expect(screenOfHash('#')).toBe('register');
    expect(screenOfHash('#/map/')).toBe('register');
    expect(screenOfHash('#/unknown')).toBe('register');
  });
});
