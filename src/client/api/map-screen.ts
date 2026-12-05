// 入居のあとの地図の画面の状態の移り変わり（FR-129 の TC-093、FR-114 の TC-051、ADR-0084 の D4・D5、YGO-158）。
// 画面の部品（map/ResidentMapScreen.tsx）は、ここで決めた状態を置いて描くだけにする。
// - 状態は loading（初め）→ error か ready の 1 回だけ移る。取り直し・再試行はしない [assumed]。
// - me が ok でない（200 でない・形が違う・通信の失敗）: error（中心を決められないため）。
// - 入居の層（houses）は呼ぶ側が読んだもの（失敗なら空）をそのまま持つ。家の印の形は画面の部品が決めるので型の引数にする。
import type { ApiResult, RequestOptions } from './http.js';

export type MapScreenState<H> =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | { readonly kind: 'ready'; readonly home: string; readonly houses: readonly H[] };

/** 開いたときの状態。 */
export const MAP_SCREEN_INITIAL: MapScreenState<never> = { kind: 'loading' };

/** me の結果と入居の層から、読み込みのあとの状態を決める。 */
export function mapScreenStateOf<H>(
  me: ApiResult<{ readonly address: string }>,
  houses: readonly H[],
): MapScreenState<H> {
  if (me.kind !== 'ok') return { kind: 'error' };
  return { kind: 'ready', home: me.value.address, houses };
}

/** 地図の画面を開いたときの読み込み: me と入居の層を 1 回ずつ並べて呼び、状態を決める。例外を外に出さない。 */
export async function loadMapScreen<H>(
  getMe: (opts?: RequestOptions) => Promise<ApiResult<{ readonly address: string }>>,
  loadHouses: (signal: AbortSignal) => Promise<readonly H[]>,
  signal: AbortSignal,
): Promise<MapScreenState<H>> {
  const [me, houses] = await Promise.all([
    getMe({ signal }).catch((): ApiResult<never> => ({ kind: 'network' })),
    loadHouses(signal).catch((): readonly H[] => []),
  ]);
  return mapScreenStateOf(me, houses);
}
