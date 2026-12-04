// FR-002 住所のプールの静的な定義（C3 の居住者と住所、ADR-0110・ADR-0084 の D15・ADR-0082 の D3）。
// DB・ネットワーク・時計を使わない。街のすべての住所はこのモジュールの定数が持ち、DB に表を持たない。
// 住所の形と解釈は address.ts に置き、ここから同じ名前で書き出す（既存の import を変えない）。
// 住所はすべて架空の街のもの。
import { BAN_MAX, GOU_MAX, formatAddress, parseAddress } from './address.js';

export {
  ADDRESS_MAX_LENGTH,
  BAN_MAX,
  GOU_MAX,
  type ParsedAddress,
  TOWN_NAME,
  formatAddress,
  parseAddress,
} from './address.js';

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

/** 住所がプールにあるか。 */
export function isInPool(input: unknown): boolean {
  return parseAddress(input).kind === 'in_pool';
}
