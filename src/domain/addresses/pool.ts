// FR-002 住所のプールの静的な定義（C3 の居住者と住所、ADR-0110・ADR-0084 の D15・ADR-0082 の D3）。
// DB・ネットワーク・時計を使わない。街のすべての住所はこのモジュールの定数が持ち、DB に表を持たない。
// 住所はすべて架空の街のもの。

/** 街の名前（ADR-0110 の D1 `[assumed]`）。 */
export const TOWN_NAME = '夕暮ヶ丘三丁目';
/** 番の上限（1〜90、ADR-0110 の D1 `[assumed]`）。 */
export const BAN_MAX = 90;
/** 号の上限（1〜120、ADR-0110 の D1 `[assumed]`）。 */
export const GOU_MAX = 120;
/** 解釈する入力の長さの上限（ADR-0110 の D3 `[assumed]`）。 */
export const ADDRESS_MAX_LENGTH = 64;

export type ParsedAddress =
  | { kind: 'in_pool'; text: string; ban: number; gou: number }
  | { kind: 'not_in_pool' }
  | { kind: 'unparseable' };

// 正しい形（ADR-0110 の D3）。半角の数字・半角の空白 1 つ・頭の 0 なし。表記の違いを直さない。
const ADDRESS_PATTERN = /^夕暮ヶ丘三丁目 ([1-9][0-9]*)-([1-9][0-9]*)$/;

/** 番と号から住所の文字列を作る。 */
export function formatAddress(ban: number, gou: number): string {
  return `${TOWN_NAME} ${ban}-${gou}`;
}

function buildPool(): readonly string[] {
  const pool: string[] = [];
  for (let ban = 1; ban <= BAN_MAX; ban++) {
    for (let gou = 1; gou <= GOU_MAX; gou++) {
      pool.push(formatAddress(ban, gou));
    }
  }
  return Object.freeze(pool);
}

/** 街のすべての住所（番・号の順）。読み込みのときに 1 回だけ作る。 */
export const ADDRESS_POOL: readonly string[] = buildPool();

/** 住所の文字列を解釈して、プールにある・ない・解釈できないを返す（ADR-0110 の D3・D4）。 */
export function parseAddress(input: unknown): ParsedAddress {
  if (typeof input !== 'string' || input.length > ADDRESS_MAX_LENGTH) {
    return { kind: 'unparseable' };
  }
  const m = ADDRESS_PATTERN.exec(input);
  if (m === null) {
    return { kind: 'unparseable' };
  }
  const ban = Number(m[1]);
  const gou = Number(m[2]);
  if (ban > BAN_MAX || gou > GOU_MAX) {
    return { kind: 'not_in_pool' };
  }
  return { kind: 'in_pool', text: input, ban, gou };
}

/** 住所がプールにあるか。 */
export function isInPool(input: unknown): boolean {
  return parseAddress(input).kind === 'in_pool';
}
