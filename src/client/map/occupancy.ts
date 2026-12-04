// 入居の一覧（occupancy）の呼び方と読み方（FR-115、ADR-0084 の D5・D10、api.md §7 F-19）。
// 入居のあとの地図の画面（ResidentMapScreen.tsx、YGO-133）と登録の画面（RegistrationAddressPicker.tsx、YGO-134）が
// 同じ読み方を使う。どちらも開いたときに 1 回だけ呼び、429 や失敗でも取り直さない（security.md §3.5、ADR-0084 の D18）。
import type { MapMark } from './TownMap.js';

/** 入居の一覧の経路。 */
export const OCCUPANCY_PATH = '/api/v1/addresses/occupancy';

/** GET で JSON を 1 回読む。200 でなければ ok: false（本文は読まない）。通信の失敗は reject のまま返す。 */
export async function getJson(path: string, signal: AbortSignal): Promise<{ ok: boolean; body: unknown }> {
  const res = await fetch(path, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (res.status !== 200) return { ok: false, body: undefined };
  return { ok: true, body: (await res.json()) as unknown };
}

/** occupancy の応答から入居の層の印を読む。形の合う要素だけを使い、全体の形が違えば空。余分な項目は読まない。 */
export function readOccupancyMarks(body: unknown): MapMark[] {
  if (typeof body !== 'object' || body === null) return [];
  const houses = (body as { houses?: unknown }).houses;
  if (!Array.isArray(houses)) return [];
  const marks: MapMark[] = [];
  for (const h of houses as unknown[]) {
    if (typeof h !== 'object' || h === null) continue;
    const { address, occupied } = h as { address?: unknown; occupied?: unknown };
    if (typeof address !== 'string' || typeof occupied !== 'boolean') continue;
    marks.push({ address, kind: occupied ? 'occupied' : 'vacant' });
  }
  return marks;
}

/** occupancy を 1 回呼んで入居の層の印を返す。200 でない（429 を含む）・形が違う・通信の失敗は空（例外を外に出さない）。 */
export function loadOccupancyMarks(signal: AbortSignal): Promise<MapMark[]> {
  return getJson(OCCUPANCY_PATH, signal).then(
    (r) => (r.ok ? readOccupancyMarks(r.body) : []),
    () => [] as MapMark[],
  );
}
