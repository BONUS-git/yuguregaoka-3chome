// 入居のあとの地図の画面の状態（FR-114 の TC-051、ADR-0084 の D4・D5、FR-129）。
// me と occupancy を 1 回ずつ読んだ結果から、画面の状態を決める。取り直し・再試行はしない [assumed]。
// - me が ok でない（200 でない・形の違い・通信の失敗）: error（中心を決められないので地図は出さない）。
// - occupancy が ok でない（429 を含む）: 入居の層を空にして ready（誤りの文は出さない）。
import type { OccupancyHouse } from './addresses.js';
import type { ApiResult } from './http.js';

export type MapScreenState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | { readonly kind: 'ready'; readonly home: string; readonly houses: readonly OccupancyHouse[] };

export function mapScreenStateOf(
  me: ApiResult<string>,
  occupancy: ApiResult<readonly OccupancyHouse[]>,
): MapScreenState {
  if (me.kind !== 'ok') return { kind: 'error' };
  return { kind: 'ready', home: me.value, houses: occupancy.kind === 'ok' ? occupancy.value : [] };
}
