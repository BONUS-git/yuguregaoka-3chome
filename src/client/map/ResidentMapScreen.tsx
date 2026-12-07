// 入居のあとの地図の画面（FR-114 の TC-051、ADR-0084 の D4・D5・D6・D8、ADR-0083 の D1 (a)、YGO-133）。
// 確認まで済ませてログインした住民の地図。地図の部品（TownMap.tsx）を窓の中に置き、自分の家を窓の中心にする。
// - 窓（見える範囲）は土台の座標で土台の 2 倍（幅 MAP_WIDTH*2・高さ MAP_HEIGHT*2）。画面では幅に合わせて縮める（YGO-160）。家の位置は土台の中にあるので、土台はいつも窓に収まる。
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
// - API の呼び出し・応答の読み分け・画面の状態（loading・error・ready）は UI から分けたモジュール（src/client/api/ の
//   loadMapScreen、FR-129）が決める。この部品は fetch を直接呼ばず、状態を置いて描くだけ。
import { useEffect, useState } from 'react';
import { API_PATHS, clientApi } from '../api/index.js';
import type { MapScreenState } from '../api/index.js';
import { TownMap } from './TownMap.js';
import type { MapMark } from './TownMap.js';
import { MAP_HEIGHT, MAP_WIDTH, mapPositionOf } from './layout.js';
import type { MapPosition } from './layout.js';
import { occupancyMarks } from './occupancy.js';

/** この画面が M1 で呼ぶ API（許された集合の部分。ADR-0084 の D5）。経路の正本は src/client/api/paths.ts。 */
export const MAP_SCREEN_API = {
  me: API_PATHS.me,
  occupancy: API_PATHS.occupancy,
} as const;

/** 窓の幅と高さ（土台の 2 倍）。 */
export const MAP_WINDOW_WIDTH = MAP_WIDTH * 2;
export const MAP_WINDOW_HEIGHT = MAP_HEIGHT * 2;

/** 読み込み中の決まった文 [assumed]。 */
export const MAP_LOADING_TEXT = '地図を読み込んでいます';
/** 自分の住所を読めなかったときの決まった文 [assumed]。 */
export const MAP_ERROR_TEXT = '地図を出せませんでした。開き直してください';

export function ResidentMapScreen() {
  const [state, setState] = useState<MapScreenState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void clientApi.loadMapScreen(signal).then((next) => {
      if (signal.aborted) return;
      setState(next);
    });
    return () => controller.abort();
  }, []);

  if (state.kind === 'loading') return <p data-map-status="loading">{MAP_LOADING_TEXT}</p>;
  if (state.kind === 'error') return <p data-map-status="error">{MAP_ERROR_TEXT}</p>;

  const homePos = mapPositionOf(state.home);
  const center: MapPosition = homePos ?? { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 };
  const houses = occupancyMarks(state.houses);
  const marks: MapMark[] = homePos === null ? houses : [...houses, { address: state.home, kind: 'home' }];

  // 窓と土台の位置は割合で書き、画面の幅に合わせて縮める（ADR-0114 の D1・D2、YGO-160）[assumed]。
  // 窓の幅は親の幅（最大は MAP_WINDOW_WIDTH）、高さは縦横比で決め、土台は窓の幅の 50%（土台の座標で窓の半分）。
  // 位置の割合は土台の座標を窓の大きさで割ったもので、縮めても「窓は土台の 2 倍・家が中心」は変わらない。
  return (
    <div
      data-map-window=""
      style={{
        position: 'relative',
        overflow: 'hidden',
        width: '100%',
        maxWidth: MAP_WINDOW_WIDTH,
        aspectRatio: `${MAP_WINDOW_WIDTH} / ${MAP_WINDOW_HEIGHT}`,
        backgroundColor: '#ffffff',
      }}
    >
      <div
        data-map-offset=""
        style={{
          position: 'absolute',
          left: `${((MAP_WIDTH - center.x) / MAP_WINDOW_WIDTH) * 100}%`,
          top: `${((MAP_HEIGHT - center.y) / MAP_WINDOW_HEIGHT) * 100}%`,
          width: '50%',
        }}
      >
        <TownMap marks={marks} />
      </div>
    </div>
  );
}
