import { expect, test } from 'vitest';
import {
  ADDRESS_POOL,
  BAN_MAX,
  GOU_MAX,
  formatAddress,
  isInPool,
  parseAddress,
} from '../src/domain/addresses/pool.js';

// TC-003（FR-002、単体）: 住所のプールの静的な定義と解釈（YGO-089、ADR-0110）。DB もネットワークも使わない。
// プールにない・解釈できない住所の登録が 400 になること（TC-004）はここでは確かめない。
// 住所はすべて架空の街のもの。

test('TC-003 プールの住所はどれも決まった形で、重複がなく、10,800 戸ある', () => {
  const shape = /^夕暮ヶ丘三丁目 [0-9]+-[0-9]+$/;
  for (const a of ADDRESS_POOL) {
    expect(a).toMatch(shape);
  }
  expect(new Set(ADDRESS_POOL).size).toBe(ADDRESS_POOL.length);
  expect(ADDRESS_POOL.length).toBe(BAN_MAX * GOU_MAX);
  expect(ADDRESS_POOL.length).toBe(10800);
});

test('TC-003 プールは番・号の順に並び、2-5 を含み 99-1 を含まず、変えられない', () => {
  expect(ADDRESS_POOL[0]).toBe('夕暮ヶ丘三丁目 1-1');
  expect(ADDRESS_POOL[1]).toBe('夕暮ヶ丘三丁目 1-2');
  expect(ADDRESS_POOL[ADDRESS_POOL.length - 1]).toBe('夕暮ヶ丘三丁目 90-120');

  const key = (a: string): [number, number] => {
    const p = parseAddress(a);
    if (p.kind !== 'in_pool') throw new Error(`プールの住所を解釈できない: ${a}`);
    return [p.ban, p.gou];
  };
  for (let i = 1; i < ADDRESS_POOL.length; i++) {
    const [b0, g0] = key(ADDRESS_POOL[i - 1]!);
    const [b1, g1] = key(ADDRESS_POOL[i]!);
    expect(b0 < b1 || (b0 === b1 && g0 < g1)).toBe(true);
  }

  expect(ADDRESS_POOL).toContain('夕暮ヶ丘三丁目 2-5');
  expect(ADDRESS_POOL).not.toContain('夕暮ヶ丘三丁目 99-1');
  expect(Object.isFrozen(ADDRESS_POOL)).toBe(true);
});

test('TC-003 住所の解釈はプールにある・ない・解釈できないを返す', () => {
  expect(parseAddress('夕暮ヶ丘三丁目 2-5')).toEqual({
    kind: 'in_pool',
    text: '夕暮ヶ丘三丁目 2-5',
    ban: 2,
    gou: 5,
  });
  for (const a of ['夕暮ヶ丘三丁目 1-1', '夕暮ヶ丘三丁目 90-120']) {
    expect(parseAddress(a).kind).toBe('in_pool');
    expect(isInPool(a)).toBe(true);
  }

  const notInPool = [
    '夕暮ヶ丘三丁目 99-1',
    '夕暮ヶ丘三丁目 91-1',
    '夕暮ヶ丘三丁目 1-121',
    `夕暮ヶ丘三丁目 ${'9'.repeat(40)}-1`,
  ];
  for (const a of notInPool) {
    expect(parseAddress(a)).toEqual({ kind: 'not_in_pool' });
    expect(isInPool(a)).toBe(false);
  }

  const unparseable: unknown[] = [
    '',
    '夕暮ヶ丘三丁目',
    '夕暮ヶ丘三丁目 0-1',
    '夕暮ヶ丘三丁目 02-5',
    '夕暮ヶ丘三丁目 ２-５',
    '夕暮ヶ丘三丁目　2-5',
    ' 夕暮ヶ丘三丁目 2-5',
    '夕暮ヶ丘三丁目 2-5 ',
    '夕暮ヶ丘四丁目 2-5',
    '夕暮ヶ丘三丁目 2-5-1',
    'あ'.repeat(65),
    null,
    undefined,
    25,
  ];
  for (const a of unparseable) {
    expect(parseAddress(a)).toEqual({ kind: 'unparseable' });
    expect(isInPool(a)).toBe(false);
  }

  for (const a of ADDRESS_POOL) {
    const p = parseAddress(a);
    expect(p.kind).toBe('in_pool');
    if (p.kind === 'in_pool') {
      expect(formatAddress(p.ban, p.gou)).toBe(a);
    }
  }
});
