// 地図の印の凡例（登録の画面 YGO-177・TC-102、地図の画面 YGO-178・TC-103。確かめたモック register.html・map.html）。
// 見本は TownMap.tsx の MARK_STYLE と同じ白黒の形で描く（ADR-0061 の D2・ADR-0084 の D8）。印の層の外に置き、data-map-mark を
// 付けない。見本の svg は aria-hidden で、読み上げは見出しの文だけ。描く幅は CSS の .mark-swatch（../paper.css）。
// `under` を持つ項目は、その形の上に `style` の形を重ねて描く（自分の家は入居の印の上の輪郭。モックの map.html と同じ）。
import type { MarkStyle } from './TownMap.js';

/** 凡例の項目 1 つ。 */
export interface MapLegendItem {
  readonly label: string;
  readonly style: MarkStyle;
  /** 下に重ねて描く形（なければ重ねない）。 */
  readonly under?: MarkStyle;
}

/** 凡例の見本の 1 辺（viewBox の大きさ）。 */
const SWATCH_BOX = 18;

function SwatchRect({ style }: { readonly style: MarkStyle }) {
  const at = (SWATCH_BOX - style.size) / 2;
  return (
    <rect
      x={at}
      y={at}
      width={style.size}
      height={style.size}
      fill={style.fill}
      stroke={style.stroke}
      strokeWidth={style.strokeWidth}
    />
  );
}

export function MapLegend({ items }: { readonly items: readonly MapLegendItem[] }) {
  return (
    <ul className="map-legend" data-map-legend="">
      {items.map(({ label, style, under }) => (
        <li key={label}>
          <svg className="mark-swatch" viewBox={`0 0 ${SWATCH_BOX} ${SWATCH_BOX}`} aria-hidden="true" data-legend-swatch="">
            {under !== undefined && <SwatchRect style={under} />}
            <SwatchRect style={style} />
          </svg>
          <span>{label}</span>
        </li>
      ))}
    </ul>
  );
}
