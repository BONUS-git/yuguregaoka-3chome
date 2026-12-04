// 地図の部品（FR-103 の TC-044、ADR-0083 の D1 (a)・D5、ADR-0084 の D4・D8・D9、ADR-0061 の D2、YGO-132）。
// 土台の層: C1 の静的なファイル（town-base.svg）を `<img>` で 1 枚出す（インラインに埋め込まない。ADR-0083 の D5）。
// 印の層: 渡された住所の集合に、layout.ts の位置の関数で印を置き、土台の上に重ねる。
// - 位置を求められない住所（mapPositionOf が null）と、知らない種類の印は描かず、誤りも出さない（ADR-0084 の D4）。
// - 白黒（R=G=B）で描き、種類は形で見分ける（ADR-0084 の D8、ADR-0061 の D2）。
// - 文字・イベントのハンドラ・Tab の止まり場所を持たない。押しても何も起きない（ログインしたあとの選べない形）。
// 拡大・移動・検索の操作を持たず、API を呼ばない（ADR-0083 の D1 (a)・D3）。
// 自分の家・候補の印の種類と、登録の画面で選ぶ操作は、この部品を使う YGO-133・YGO-134 が足す。
// 部品から src/routes/map-base.ts は読み込まない（node:fs を読むため）。経路が同じことは TC-044 のテストが
// map-base.ts の TOWN_BASE_PATH と比べて確かめる。
import { MAP_HEIGHT, MAP_WIDTH, mapPositionOf } from './layout.js';

/** 土台の画像の URL（web が同じオリジンで配る。api.md §7 F-19）。 */
export const TOWN_BASE_SRC = '/map/town-base.svg';

/** 土台の代替テキスト。人の名前と数を入れない（ADR-0084 の D9）。 */
export const TOWN_MAP_ALT = '夕暮ヶ丘三丁目の地図';

/** 印の種類 [assumed]: 入居（住んでいる家）と空き家。 */
export type MapMarkKind = 'occupied' | 'vacant';

/** 印 1 つ。 */
export interface MapMark {
  readonly address: string;
  readonly kind: MapMarkKind;
}

/** 印の 1 辺の大きさ [assumed]（号のマス 10 の中に収める）。 */
export const MARK_SIZE = 8;

// 白黒で、形（塗りか輪郭か）で見分ける [assumed]。
const MARK_STYLE: Record<MapMarkKind, { fill: string; stroke: string }> = {
  occupied: { fill: '#000000', stroke: '#000000' },
  vacant: { fill: '#ffffff', stroke: '#000000' },
};

export interface TownMapProps {
  readonly marks: readonly MapMark[];
}

export function TownMap({ marks }: TownMapProps) {
  const placed = marks.flatMap((mark) => {
    const pos = mapPositionOf(mark.address);
    const style = Object.hasOwn(MARK_STYLE, mark.kind) ? MARK_STYLE[mark.kind] : undefined;
    return pos === null || style === undefined ? [] : [{ mark, pos, style }];
  });
  return (
    <div data-town-map="" style={{ position: 'relative', width: MAP_WIDTH, height: MAP_HEIGHT }}>
      <img src={TOWN_BASE_SRC} alt={TOWN_MAP_ALT} width={MAP_WIDTH} height={MAP_HEIGHT} style={{ display: 'block' }} />
      <svg
        aria-hidden="true"
        data-map-marks=""
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        width={MAP_WIDTH}
        height={MAP_HEIGHT}
        style={{ position: 'absolute', left: 0, top: 0 }}
      >
        {placed.map(({ mark, pos, style }, i) => {
          return (
            <rect
              key={`${mark.address}-${i}`}
              data-map-mark=""
              data-address={mark.address}
              data-kind={mark.kind}
              x={pos.x - MARK_SIZE / 2}
              y={pos.y - MARK_SIZE / 2}
              width={MARK_SIZE}
              height={MARK_SIZE}
              fill={style.fill}
              stroke={style.stroke}
              strokeWidth={1}
            />
          );
        })}
      </svg>
    </div>
  );
}
