// 入居の一覧（occupancy）から地図の印を作る（FR-115、ADR-0084 の D5・D10、api.md §7 F-19）。
// 呼び出しと応答の読み方はクライアントのモジュール（src/client/api/、FR-129、YGO-158）にあり、ここは印への写しだけを持つ。
// 入居のあとの地図の画面（ResidentMapScreen.tsx、YGO-133）と登録の画面（RegistrationAddressPicker.tsx、YGO-134）が
// 同じ読み方を使う。どちらも開いたときに 1 回だけ呼び、429 や失敗でも取り直さない（security.md §3.5、ADR-0084 の D18）。
import { clientApi } from '../api/index.js';
import type { OccupancyHouse } from '../api/index.js';
import type { MapMark } from './TownMap.js';

/** 入居の一覧の家を入居の層の印にする。 */
export function occupancyMarks(houses: readonly OccupancyHouse[]): MapMark[] {
  return houses.map((h): MapMark => ({ address: h.address, kind: h.occupied ? 'occupied' : 'vacant' }));
}

/** occupancy を 1 回呼んで入居の層の印を返す。200 でない（429 を含む）・形が違う・通信の失敗は空（例外を外に出さない）。 */
export function loadOccupancyMarks(signal: AbortSignal): Promise<MapMark[]> {
  return clientApi.getOccupancy({ signal }).then(
    (r) => (r.kind === 'ok' ? occupancyMarks(r.value) : []),
    () => [] as MapMark[],
  );
}
