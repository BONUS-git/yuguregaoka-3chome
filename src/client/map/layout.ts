// FR-114 地図の配置の定義と位置の関数（C1、ADR-0084 の D4、A-16 (7)、YGO-118）。
// 番ごとの区画の位置と大きさを定数で持ち、番と号から区画の中の位置を計算する。
// 号までの住所の一覧は持たない（家の一覧は入居の一覧の応答から得る。ADR-0084 の D4・D5）。
// 住所の解釈は C3 の address.ts を使い、住所のプールの一覧を持つモジュールは読み込まない。
// 土台の SVG（town-base.svg）の区画は、この定義の値で描いてある（TC-050 が一致を確かめる）。
//
// 寸法 [assumed]: 余白 40・区画 120×100・道 30。区画は 10 列×9 行で、番 1 を左上から行ごとに並べる。
// 区画の中には号を 12 列×10 行のマスで並べ、1 マスは 10（号の 1 は左上、号の 12 は右上、号の 13 は 2 行目の左）。
import { BAN_MAX, GOU_MAX, parseAddress } from '../../domain/addresses/address.js';

/** 土台の余白。 */
export const MAP_MARGIN = 40;
/** 区画の幅。 */
export const BLOCK_WIDTH = 120;
/** 区画の高さ。 */
export const BLOCK_HEIGHT = 100;
/** 区画のあいだの道の幅。 */
export const ROAD_WIDTH = 30;
/** 区画の列の数。 */
export const BLOCK_COLUMNS = 10;
/** 区画の行の数。 */
export const BLOCK_ROWS = Math.ceil(BAN_MAX / BLOCK_COLUMNS);
/** 区画の中の号のマスの列の数。 */
export const GOU_COLUMNS = 12;
/** 区画の中の号のマスの行の数。 */
export const GOU_ROWS = Math.ceil(GOU_MAX / GOU_COLUMNS);
/** 号のマスの大きさ。 */
export const GOU_CELL = 10;

/** 土台の幅（viewBox の幅）。 */
export const MAP_WIDTH = MAP_MARGIN * 2 + BLOCK_COLUMNS * BLOCK_WIDTH + (BLOCK_COLUMNS - 1) * ROAD_WIDTH;
/** 土台の高さ（viewBox の高さ）。 */
export const MAP_HEIGHT = MAP_MARGIN * 2 + BLOCK_ROWS * BLOCK_HEIGHT + (BLOCK_ROWS - 1) * ROAD_WIDTH;

/** 番の区画（左上の位置と大きさ）。 */
export interface BanBlock {
  readonly ban: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 画像の上の位置。 */
export interface MapPosition {
  readonly x: number;
  readonly y: number;
}

function buildBlocks(): readonly BanBlock[] {
  const blocks: BanBlock[] = [];
  for (let ban = 1; ban <= BAN_MAX; ban++) {
    const i = ban - 1;
    const col = i % BLOCK_COLUMNS;
    const row = Math.floor(i / BLOCK_COLUMNS);
    blocks.push(
      Object.freeze({
        ban,
        x: MAP_MARGIN + col * (BLOCK_WIDTH + ROAD_WIDTH),
        y: MAP_MARGIN + row * (BLOCK_HEIGHT + ROAD_WIDTH),
        width: BLOCK_WIDTH,
        height: BLOCK_HEIGHT,
      }),
    );
  }
  return Object.freeze(blocks);
}

/** 番 1〜90 の区画（番の順）。 */
export const BAN_BLOCKS: readonly BanBlock[] = buildBlocks();

/**
 * 住所から土台の上の位置（号のマスの中心）を求める。
 * 配置の定義に区画のある番の、プールにある住所だけに位置を返し、それ以外（プールにない番・号、
 * 解釈できない文字列、文字列でない値）には null を返す。例外を外に出さない（ADR-0084 の D4）。
 */
export function mapPositionOf(address: unknown): MapPosition | null {
  try {
    const parsed = parseAddress(address);
    if (parsed.kind !== 'in_pool') return null;
    const block = BAN_BLOCKS[parsed.ban - 1];
    if (block === undefined || block.ban !== parsed.ban) return null;
    const k = parsed.gou - 1;
    return {
      x: block.x + (k % GOU_COLUMNS) * GOU_CELL + GOU_CELL / 2,
      y: block.y + Math.floor(k / GOU_COLUMNS) * GOU_CELL + GOU_CELL / 2,
    };
  } catch {
    return null;
  }
}
