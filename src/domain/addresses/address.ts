// FR-002 住所の形と解釈（C3 の居住者と住所、ADR-0110・ADR-0084 の D15）。
// 住所のプールの一覧（pool.ts の ADDRESS_POOL）を持たない。C1 の配置の定義（src/client/map/layout.ts）が
// 号までの住所の一覧を持たずに住所を解釈できるよう、プールから分けて置く（ADR-0084 の D4、YGO-118）[assumed]。
// DB・ネットワーク・時計を使わない。住所はすべて架空の街のもの。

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
