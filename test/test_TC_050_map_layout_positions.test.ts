// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { URL as NodeURL } from 'node:url';
import { describe, expect, test } from 'vitest';
import * as layout from '../src/client/map/layout.js';
import { BAN_BLOCKS, MAP_HEIGHT, MAP_WIDTH, mapPositionOf } from '../src/client/map/layout.js';
import { ADDRESS_POOL, parseAddress } from '../src/domain/addresses/pool.js';

// TC-050（FR-114、単体、YGO-118）: 配置の定義と位置の関数（ADR-0084 の D4、A-16 (7)）。
// - 番 1〜90 の区画が重ならず、土台の中にある。
// - 住所のプールのすべての住所に、その番の区画の内側の位置を 1 つ返す（毎回同じ・住所ごとに違う位置）。
// - プールにない番・号、解釈できない文字列、文字列でない値には null を返し、例外を外に出さない。
// - 配置の定義のファイルに号までの住所の一覧がない。
// - 土台の SVG の区画と大きさが、配置の定義と一致する。
// 住所はどれも架空の街のもの。

// jsdom の環境では大域の URL が jsdom のものになるので、node:url の URL でファイルを指す。
const LAYOUT_SOURCE = readFileSync(new NodeURL('../src/client/map/layout.ts', import.meta.url), 'utf8');
const BASE_TEXT = readFileSync(new NodeURL('../src/client/map/town-base.svg', import.meta.url), 'utf8');

describe('TC-050 配置の定義', () => {
  test('TC-050 区画は番 1〜90 の順で、どれも土台の中にあり、互いに重ならない', () => {
    expect(BAN_BLOCKS.map((b) => b.ban)).toEqual(Array.from({ length: 90 }, (_, i) => i + 1));
    expect(Object.isFrozen(BAN_BLOCKS)).toBe(true);
    for (const b of BAN_BLOCKS) {
      expect(Object.isFrozen(b)).toBe(true);
      expect(b.width).toBeGreaterThan(0);
      expect(b.height).toBeGreaterThan(0);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(MAP_WIDTH);
      expect(b.y + b.height).toBeLessThanOrEqual(MAP_HEIGHT);
    }
    for (let i = 0; i < BAN_BLOCKS.length; i++) {
      for (let j = i + 1; j < BAN_BLOCKS.length; j++) {
        const a = BAN_BLOCKS[i]!;
        const c = BAN_BLOCKS[j]!;
        const apart = a.x + a.width <= c.x || c.x + c.width <= a.x || a.y + a.height <= c.y || c.y + c.height <= a.y;
        expect(apart, `${a.ban}番と${c.ban}番`).toBe(true);
      }
    }
  });

  test('TC-050 配置の定義のファイルに号までの住所の形がなく、プールの一覧を読み込まず、文字列の配列を書き出さない', () => {
    expect(LAYOUT_SOURCE).not.toMatch(/\d+-\d+/);
    expect(LAYOUT_SOURCE).not.toContain('pool.js');
    for (const [name, value] of Object.entries(layout)) {
      const stringArray = Array.isArray(value) && value.some((x: unknown) => typeof x === 'string');
      expect(stringArray, name).toBe(false);
    }
  });

  test('TC-050 土台の SVG の大きさ・viewBox・区画（rect.block）が配置の定義と一致する', () => {
    const doc = new DOMParser().parseFromString(BASE_TEXT, 'image/svg+xml');
    const svg = doc.documentElement;
    expect(svg.getAttribute('width')).toBe(String(MAP_WIDTH));
    expect(svg.getAttribute('height')).toBe(String(MAP_HEIGHT));
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`);
    const rects = Array.from(doc.getElementsByTagName('rect')).filter((r) => r.getAttribute('class') === 'block');
    expect(
      rects.map((r) => ['x', 'y', 'width', 'height'].map((k) => Number(r.getAttribute(k)))),
    ).toEqual(BAN_BLOCKS.map((b) => [b.x, b.y, b.width, b.height]));
  });
});

describe('TC-050 位置の関数', () => {
  test('TC-050 プールの 10,800 件のどれにも、その番の区画の内側の位置を 1 つ返し、毎回同じで、住所ごとに違う', () => {
    expect(ADDRESS_POOL).toHaveLength(10_800);
    const seen = new Set<string>();
    for (const address of ADDRESS_POOL) {
      const parsed = parseAddress(address);
      if (parsed.kind !== 'in_pool') throw new Error(`プールの住所を解釈できない: ${address}`);
      const block = BAN_BLOCKS[parsed.ban - 1]!;
      const p = mapPositionOf(address);
      expect(p, address).not.toBeNull();
      expect(p!.x).toBeGreaterThan(block.x);
      expect(p!.x).toBeLessThan(block.x + block.width);
      expect(p!.y).toBeGreaterThan(block.y);
      expect(p!.y).toBeLessThan(block.y + block.height);
      expect(mapPositionOf(address)).toEqual(p);
      seen.add(`${p!.x},${p!.y}`);
    }
    expect(seen.size).toBe(10_800);
  });

  const notInPool = ['99-1', '91-1', '1-121', '0-1', '1-0'].map((s) => `夕暮ヶ丘三丁目 ${s}`);
  const malformed = [
    '夕暮ヶ丘三丁目 02-5',
    '夕暮ヶ丘三丁目 ２-５',
    '夕暮ヶ丘三丁目  2-5',
    '夕暮ヶ丘三丁目　2-5',
    ' 夕暮ヶ丘三丁目 2-5',
    '夕暮ヶ丘三丁目 2-5 ',
    '夕暮ヶ丘三丁目2-5',
    '朝霧ヶ丘一丁目 2-5',
    '2-5',
    '',
    `夕暮ヶ丘三丁目 2-5${'0'.repeat(100)}`,
    'あ'.repeat(10_000),
  ];
  const notStrings: unknown[] = [
    null,
    undefined,
    25,
    {},
    ['夕暮ヶ丘三丁目 2-5'],
    {
      toString() {
        throw new Error('偽の値');
      },
    },
  ];

  test('TC-050 プールにない番・号、形の違う文字列、文字列でない値には null を返し、例外を出さない', () => {
    for (const input of [...notInPool, ...malformed, ...notStrings]) {
      let got: unknown = 'not-called';
      expect(() => {
        got = mapPositionOf(input);
      }, String(JSON.stringify(input))).not.toThrow();
      expect(got, String(JSON.stringify(input))).toBeNull();
    }
    // 比べる正しい住所には位置を返す（上の null が関数の空振りでない）。
    expect(mapPositionOf('夕暮ヶ丘三丁目 2-5')).not.toBeNull();
  });
});
