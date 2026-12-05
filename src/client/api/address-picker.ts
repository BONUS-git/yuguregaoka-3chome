// 登録の画面の住所の選択の状態（FR-114 の TC-052〜TC-055、ADR-0084 の D5・D7・D8、FR-129）。
// candidates と occupancy を 1 回ずつ読んだ結果から、画面の状態を決める。429 や失敗でも取り直さない（security.md §3.5、ADR-0088）。
// - 候補が ok でない（429・形の違い・通信の失敗を含む）: candidates を null にする（画面は決まった文を出し、地図と空き家の層は出す）。
// - 入居の一覧が ok でない: houses を空にする（入居の層なしで候補の印だけを出す）。
import type { OccupancyHouse } from './addresses.js';
import type { ApiResult } from './http.js';

export type AddressPickerState =
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'ready';
      readonly candidates: readonly string[] | null;
      readonly houses: readonly OccupancyHouse[];
    };

export function addressPickerStateOf(
  candidates: ApiResult<readonly string[]>,
  occupancy: ApiResult<readonly OccupancyHouse[]>,
): AddressPickerState {
  return {
    kind: 'ready',
    candidates: candidates.kind === 'ok' ? candidates.value : null,
    houses: occupancy.kind === 'ok' ? occupancy.value : [],
  };
}
