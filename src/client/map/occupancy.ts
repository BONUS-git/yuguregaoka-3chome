// 入居の一覧を地図の印に写す（FR-115、ADR-0084 の D8・D10）。
// 呼び方と応答の読み方は UI から分けたモジュール（src/client/api/、FR-129）にあり、ここは読んだ家を印にするだけ。
// 入居のあとの地図の画面（ResidentMapScreen.tsx）と登録の画面の住所の選択（RegistrationAddressPicker.tsx）が使う。
import type { OccupancyHouse } from '../api/index.js';
import type { MapMark } from './TownMap.js';

/** 入居の一覧の家を入居の層の印にする（入居は occupied、空き家は vacant）。順は応答のまま。 */
export function occupancyMarks(houses: readonly OccupancyHouse[]): MapMark[] {
  return houses.map((h): MapMark => ({ address: h.address, kind: h.occupied ? 'occupied' : 'vacant' }));
}
