// 入居のあとの地図の画面（FR-114 の TC-051、ADR-0084 の D4・D5・D6・D8、ADR-0083 の D1 (a)、YGO-133）。
// 確認まで済ませてログインした住民の地図。地図の部品（TownMap.tsx）を窓の中に置き、自分の家を窓の中心にする。
// - 窓（見える範囲）は土台の 2 倍（幅 MAP_WIDTH*2・高さ MAP_HEIGHT*2）。家の位置は土台の中にあるので、土台はいつも窓に収まる。
// - 呼ぶ API は許された集合（me・candidates・address-book・occupancy。ADR-0084 の D5）の中だけで、M1 では
//   `GET /api/v1/me`（自分の家）と `GET /api/v1/addresses/occupancy`（入居の層）の 2 つを、開いたときに 1 回ずつ呼ぶ
//   [assumed]（住所録の知り合いの家の印は M2、候補の印は登録の画面のもの）。
// - 取り直し・再試行・定期の取り直しはしない [assumed]。occupancy は候補と合わせて IP ごとに 10 分 60 回の流量の制限
//   （security.md §3.5、ADR-0084 の D18）があるので、429 や失敗でも取り直さない。
// - 応答は形を確かめて読み、例外を外に出さない [assumed]:
//   - me が 200 でない・形が違う・通信の失敗: 決まった文だけを出し、地図は出さない（中心を決められないため）。
//   - occupancy が 200 でない（429 を含む）・形が違う・通信の失敗: 入居の層を出さず、土台と自分の家の印を出す。誤りの文は出さない。
//   - 自分の住所が配置にない: 自分の家の印を付けず、土台の中心を窓の中心にする。誤りは出さない（ADR-0084 の D4）。
// - 印は押しても何も起きない（ログインしたあとの選べない形、ADR-0083 の D1 (a)）。窓に住所や数のラベルを足さない（D9）。
import { useEffect, useState } from 'react';
import { TownMap } from './TownMap.js';
import type { MapMark } from './TownMap.js';
import { MAP_HEIGHT, MAP_WIDTH, mapPositionOf } from './layout.js';
import type { MapPosition } from './layout.js';
import { OCCUPANCY_PATH, getJson, loadOccupancyMarks } from './occupancy.js';

/** この画面が M1 で呼ぶ API（許された集合の部分。ADR-0084 の D5）。occupancy の読み方は occupancy.ts。 */
export const MAP_SCREEN_API = {
  me: '/api/v1/me',
  occupancy: OCCUPANCY_PATH,
} as const;

/** 窓の幅と高さ（土台の 2 倍）。 */
export const MAP_WINDOW_WIDTH = MAP_WIDTH * 2;
export const MAP_WINDOW_HEIGHT = MAP_HEIGHT * 2;

/** 読み込み中の決まった文 [assumed]。 */
export const MAP_LOADING_TEXT = '地図を読み込んでいます';
/** 自分の住所を読めなかったときの決まった文 [assumed]。 */
export const MAP_ERROR_TEXT = '地図を出せませんでした。開き直してください';

type ScreenState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | { readonly kind: 'ready'; readonly home: string; readonly houses: readonly MapMark[] };

/** me の応答から住所だけを読む。形が違えば null。 */
function readHome(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const address = (body as { address?: unknown }).address;
  return typeof address === 'string' ? address : null;
}

export function ResidentMapScreen() {
  const [state, setState] = useState<ScreenState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const me = getJson(MAP_SCREEN_API.me, signal).then(
      (r) => (r.ok ? readHome(r.body) : null),
      () => null,
    );
    const occupancy = loadOccupancyMarks(signal);
    void Promise.all([me, occupancy]).then(([home, houses]) => {
      if (signal.aborted) return;
      setState(home === null ? { kind: 'error' } : { kind: 'ready', home, houses });
    });
    return () => controller.abort();
  }, []);

  if (state.kind === 'loading') return <p data-map-status="loading">{MAP_LOADING_TEXT}</p>;
  if (state.kind === 'error') return <p data-map-status="error">{MAP_ERROR_TEXT}</p>;

  const homePos = mapPositionOf(state.home);
  const center: MapPosition = homePos ?? { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 };
  const marks: MapMark[] =
    homePos === null ? [...state.houses] : [...state.houses, { address: state.home, kind: 'home' }];

  return (
    <div
      data-map-window=""
      style={{
        position: 'relative',
        overflow: 'hidden',
        width: MAP_WINDOW_WIDTH,
        height: MAP_WINDOW_HEIGHT,
        backgroundColor: '#ffffff',
      }}
    >
      <div
        data-map-offset=""
        style={{ position: 'absolute', left: MAP_WIDTH - center.x, top: MAP_HEIGHT - center.y }}
      >
        <TownMap marks={marks} />
      </div>
    </div>
  );
}
