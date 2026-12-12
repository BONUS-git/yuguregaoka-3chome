// 地図の部品（FR-103 の TC-044、FR-114 の TC-052・TC-053・TC-055、ADR-0083 の D1 (a)・D5、ADR-0084 の D4・D7・D8・D9、
// ADR-0061 の D2、YGO-132・YGO-134）。
// 土台の層: C1 の静的なファイル（town-base.svg）を `<img>` で 1 枚出す（インラインに埋め込まない。ADR-0083 の D5）。
// 印の層: 渡された住所の集合に、layout.ts の位置の関数で印を置き、土台の上に重ねる。
// - 位置を求められない住所（mapPositionOf が null）と、知らない種類の印は描かず、誤りも出さない（ADR-0084 の D4）。
// - 白黒（R=G=B）で描き、種類と選んでいるかは形で見分ける（ADR-0084 の D8、ADR-0061 の D2）。
// - 入居の層（occupied・vacant）の上に、自分の家（home、YGO-133）と候補（candidate、YGO-134）の印を重ねる。
// 選ぶ形（selection）を渡さないとき（ログインしたあとの地図の画面）: 印の層は aria-hidden で、文字・イベントのハンドラ・
// Tab の止まり場所を持たない。押しても何も起きない（ADR-0083 の D1 (a)）。
// 選ぶ形を渡したとき（登録の画面、ADR-0084 の D7）[assumed]:
// - 候補の印は 1 つずつ Tab の止まり場所（role="button"）で、候補の住所の見出し（`<text>`）を添える。押す・Enter・Space で選ぶ。
// - 空き家の印は番・号の順に並べた 1 つの Tab の止まり場所（role="listbox"）にまとめ、矢印キーで aria-activedescendant を
//   動かし、Enter・Space で今の印を選ぶ。押しても選べる。focus のあいだだけ今の印を枠で囲む。
// - 読み上げの名前は「候補 / 空き家 <住所>」と、選んでいる印の「 選んでいます」だけ（数を入れない。D9）。
// - 入居の印と自分の家の印は aria-hidden の `<g>` に入れ、ハンドラを付けない。
// - ハンドラは React の props で付け、DOM に文字列のイベント属性（on*）を出さない（D8、security.md §7 の T-07）。
// 拡大・移動・検索の操作を持たず、API を呼ばない（ADR-0083 の D1 (a)・D3）。
// スマホの幅（360px から）では幅に合わせて縮める。ADR-0114 の D1・D2、YGO-160。ドラッグ・ピンチ・ホイールの処理は持たず、
// touch-action も書かない（ページの縦のスクロールと拡大はブラウザに任せる）。
// 部品から src/routes/map-base.ts は読み込まない（node:fs を読むため）。経路が同じことは TC-044 のテストが
// map-base.ts の TOWN_BASE_PATH と比べて確かめる。
import { useId, useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import { parseAddress } from '../../domain/addresses/address.js';
import { MAP_HEIGHT, MAP_WIDTH, mapPositionOf } from './layout.js';
import type { MapPosition } from './layout.js';

/** 土台の画像の URL（web が同じオリジンで配る。api.md §7 F-19）。 */
export const TOWN_BASE_SRC = '/map/town-base.svg';

/** 土台の代替テキスト。人の名前と数を入れない（ADR-0084 の D9）。 */
export const TOWN_MAP_ALT = '夕暮ヶ丘三丁目の地図';

/** 選ぶ形の印の層の読み上げの名前 [assumed]（数を入れない）。 */
export const TOWN_MAP_SELECT_LABEL = '住所を選ぶ地図の印';
/** 空き家の層の読み上げの名前 [assumed]。 */
export const VACANT_LAYER_LABEL = '空き家の印';
/** 印の読み上げの名前の決まった語 [assumed]（ADR-0084 の D7・D9）。 */
export const MARK_WORD_CANDIDATE = '候補';
export const MARK_WORD_VACANT = '空き家';
export const MARK_WORD_SELECTED = '選んでいます';

/** 印の種類 [assumed]: 入居（住んでいる家）・空き家（入居の層）と、自分の家（YGO-133）・候補（YGO-134）（上の印の層）。 */
export type MapMarkKind = 'occupied' | 'vacant' | 'home' | 'candidate';

/** 印 1 つ。 */
export interface MapMark {
  readonly address: string;
  readonly kind: MapMarkKind;
}

/** 選ぶ形（登録の画面）。selected は選んでいる住所（なければ null）。 */
export interface TownMapSelection {
  readonly selected: string | null;
  readonly onSelect: (address: string) => void;
}

/** 印の 1 辺の大きさ [assumed]（号のマス 10 の中に収める）。 */
export const MARK_SIZE = 8;

/** 自分の家の印の 1 辺の大きさ [assumed]（入居の印を囲む、輪郭だけの太い四角）。 */
export const HOME_MARK_SIZE = 14;

/** 候補の印の 1 辺の大きさ [assumed]（下の空き家の印を覆う灰色の四角）。 */
export const CANDIDATE_MARK_SIZE = 10;

/** 選んだ候補の印の 1 辺の大きさ [assumed]。 */
export const SELECTED_CANDIDATE_MARK_SIZE = 12;

/** 印の形（登録の画面の凡例の見本も同じ値で描く。YGO-177）。 */
export interface MarkStyle {
  readonly fill: string;
  readonly stroke: string;
  readonly size: number;
  readonly strokeWidth: number;
}

// 白黒で、形（塗りか輪郭か・大きさ・線の太さ）で見分ける [assumed]。自分の家は輪郭だけなので、下の入居の印が透けて見える。
export const MARK_STYLE: Record<MapMarkKind, MarkStyle> = {
  occupied: { fill: '#000000', stroke: '#000000', size: MARK_SIZE, strokeWidth: 1 },
  vacant: { fill: '#ffffff', stroke: '#000000', size: MARK_SIZE, strokeWidth: 1 },
  home: { fill: 'none', stroke: '#000000', size: HOME_MARK_SIZE, strokeWidth: 2 },
  candidate: { fill: '#808080', stroke: '#000000', size: CANDIDATE_MARK_SIZE, strokeWidth: 1 },
};

// 選んでいる印の形 [assumed]（選んでいない同じ種類の印とも、ほかの種類の印とも重ならない）。
export const SELECTED_CANDIDATE_STYLE: MarkStyle = {
  fill: '#000000',
  stroke: '#000000',
  size: SELECTED_CANDIDATE_MARK_SIZE,
  strokeWidth: 3,
};
const SELECTED_VACANT_STYLE: MarkStyle = { fill: '#ffffff', stroke: '#000000', size: MARK_SIZE + 2, strokeWidth: 3 };

// focus のあいだ、空き家の層の今の印を囲む枠 [assumed]。
const FOCUS_RING_SIZE = 16;

// 描く層の順（小さいほど下）。入居の層の上に自分の家と候補の印を重ねる（ADR-0084 の D8）。
const MARK_LAYER: Record<MapMarkKind, number> = { occupied: 0, vacant: 0, home: 1, candidate: 1 };

export interface TownMapProps {
  readonly marks: readonly MapMark[];
  /** 渡したときだけ、候補の印と空き家の印を選べる形にする（登録の画面）。 */
  readonly selection?: TownMapSelection;
}

interface Placed {
  readonly mark: MapMark;
  readonly pos: MapPosition;
  readonly style: MarkStyle;
  readonly layer: number;
}

function markRect(p: Placed, key: string, style: MarkStyle = p.style, selected = false): ReactElement {
  return (
    <rect
      key={key}
      data-map-mark=""
      data-address={p.mark.address}
      data-kind={p.mark.kind}
      data-selected={selected ? '' : undefined}
      x={p.pos.x - style.size / 2}
      y={p.pos.y - style.size / 2}
      width={style.size}
      height={style.size}
      fill={style.fill}
      stroke={style.stroke}
      strokeWidth={style.strokeWidth}
    />
  );
}

/** 番・号の順に並べる鍵（解釈できない住所は後ろ。位置を求められた住所はどれも解釈できる）。 */
function orderKey(address: string): number {
  const p = parseAddress(address);
  return p.kind === 'in_pool' ? p.ban * 1000 + p.gou : Number.MAX_SAFE_INTEGER;
}

function markLabel(word: string, address: string, selected: boolean): string {
  return selected ? `${word} ${address} ${MARK_WORD_SELECTED}` : `${word} ${address}`;
}

function isSelectKey(key: string): boolean {
  return key === 'Enter' || key === ' ' || key === 'Spacebar';
}

export function TownMap({ marks, selection }: TownMapProps) {
  const baseId = useId();
  const [active, setActive] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);

  const placed: Placed[] = marks.flatMap((mark) => {
    const pos = mapPositionOf(mark.address);
    const style = Object.hasOwn(MARK_STYLE, mark.kind) ? MARK_STYLE[mark.kind] : undefined;
    return pos === null || style === undefined ? [] : [{ mark, pos, style, layer: MARK_LAYER[mark.kind] }];
  });
  // 層の順に安定に並べ直す（同じ層の中は渡された順のまま）。
  placed.sort((a, b) => a.layer - b.layer);

  // 枠は親の幅に合わせて縮め（最大は土台の幅）、高さは土台の img の縦横比が決める。印の層は枠いっぱいに重ね、
  // viewBox が土台と同じ縦横比なので印の位置は土台とそろう（ADR-0114 の D1・D2、YGO-160）[assumed]。
  // img の width・height の属性は縦横比の手がかりとして残す。
  const frame = (layerProps: Record<string, string>, children: ReactElement | ReactElement[]) => (
    <div data-town-map="" style={{ position: 'relative', width: '100%', maxWidth: MAP_WIDTH }}>
      <img
        src={TOWN_BASE_SRC}
        alt={TOWN_MAP_ALT}
        width={MAP_WIDTH}
        height={MAP_HEIGHT}
        style={{ display: 'block', width: '100%', height: 'auto' }}
      />
      <svg
        {...layerProps}
        data-map-marks=""
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }}
      >
        {children}
      </svg>
    </div>
  );

  if (selection === undefined) {
    return frame(
      { 'aria-hidden': 'true' },
      placed.map((p, i) => markRect(p, `${p.mark.address}-${i}`)),
    );
  }

  const { selected, onSelect } = selection;
  const inert = placed.filter((p) => p.mark.kind === 'occupied' || p.mark.kind === 'home');
  const inertLower = inert.filter((p) => p.layer === 0);
  const inertUpper = inert.filter((p) => p.layer !== 0);
  const vacant = placed
    .filter((p) => p.mark.kind === 'vacant')
    .map((p, i) => ({ p, i, k: orderKey(p.mark.address) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.p);
  const candidates = placed.filter((p) => p.mark.kind === 'candidate');

  // 空き家の層の今の印。focus したとき、選んでいる空き家があればそこから、なければ先頭から。
  const selectedVacant = vacant.findIndex((p) => p.mark.address === selected);
  const current = active !== null && active < vacant.length ? active : selectedVacant >= 0 ? selectedVacant : 0;
  const optionId = (i: number) => `${baseId}-vacant-${i}`;

  const onVacantKeyDown = (e: KeyboardEvent<SVGGElement>) => {
    if (vacant.length === 0) return;
    let next: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = Math.min(current + 1, vacant.length - 1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = Math.max(current - 1, 0);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = vacant.length - 1;
    if (next !== null) {
      e.preventDefault();
      setActive(next);
      return;
    }
    if (isSelectKey(e.key)) {
      e.preventDefault();
      setActive(current);
      onSelect(vacant[current].mark.address);
    }
  };

  const children: ReactElement[] = [];
  if (inertLower.length > 0) {
    children.push(
      <g key="occupied" aria-hidden="true">
        {inertLower.map((p, i) => markRect(p, `${p.mark.address}-${i}`))}
      </g>,
    );
  }
  if (vacant.length > 0) {
    const ring = vacant[current].pos;
    children.push(
      <g
        key="vacant"
        role="listbox"
        tabIndex={0}
        aria-label={VACANT_LAYER_LABEL}
        aria-activedescendant={optionId(current)}
        data-vacant-layer=""
        onKeyDown={onVacantKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        {vacant.map((p, i) => {
          const isSel = p.mark.address === selected;
          return (
            <g
              key={`${p.mark.address}-${i}`}
              id={optionId(i)}
              role="option"
              aria-selected={isSel}
              aria-label={markLabel(MARK_WORD_VACANT, p.mark.address, isSel)}
              data-active={focused && i === current ? '' : undefined}
              onClick={() => {
                setActive(i);
                onSelect(p.mark.address);
              }}
            >
              {markRect(p, 'mark', isSel ? SELECTED_VACANT_STYLE : p.style, isSel)}
            </g>
          );
        })}
        {focused && (
          <rect
            data-map-focus=""
            x={ring.x - FOCUS_RING_SIZE / 2}
            y={ring.y - FOCUS_RING_SIZE / 2}
            width={FOCUS_RING_SIZE}
            height={FOCUS_RING_SIZE}
            fill="none"
            stroke="#000000"
            strokeWidth={1}
            strokeDasharray="2 2"
          />
        )}
      </g>,
    );
  }
  if (inertUpper.length > 0) {
    children.push(
      <g key="home" aria-hidden="true">
        {inertUpper.map((p, i) => markRect(p, `${p.mark.address}-${i}`))}
      </g>,
    );
  }
  candidates.forEach((p, i) => {
    const isSel = p.mark.address === selected;
    const style = isSel ? SELECTED_CANDIDATE_STYLE : p.style;
    children.push(
      <g
        key={`candidate-${p.mark.address}-${i}`}
        role="button"
        tabIndex={0}
        aria-pressed={isSel}
        aria-label={markLabel(MARK_WORD_CANDIDATE, p.mark.address, isSel)}
        data-candidate-mark=""
        onClick={() => onSelect(p.mark.address)}
        onKeyDown={(e: KeyboardEvent<SVGGElement>) => {
          if (isSelectKey(e.key)) {
            e.preventDefault();
            onSelect(p.mark.address);
          }
        }}
      >
        {markRect(p, 'mark', style, isSel)}
        <text
          data-candidate-heading=""
          aria-hidden="true"
          x={p.pos.x + SELECTED_CANDIDATE_MARK_SIZE / 2 + 2}
          y={p.pos.y + 4}
          fontSize={11}
          fill="#000000"
        >
          {p.mark.address}
        </text>
      </g>,
    );
  });

  return frame({ role: 'group', 'aria-label': TOWN_MAP_SELECT_LABEL }, children);
}
