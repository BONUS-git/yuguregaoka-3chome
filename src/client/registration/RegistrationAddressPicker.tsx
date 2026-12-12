// 登録の画面の住所の選択（FR-114 の TC-052・TC-053・TC-055、ADR-0084 の D5・D7・D8・D9、YGO-134）。
// 地図の部品（TownMap.tsx）に候補の印と入居の層を渡して選ぶ形にし、候補の一覧（radio）と同じ 1 つの選択の状態を持つ。
// - 呼ぶ API は `GET /api/v1/addresses/candidates` と `GET /api/v1/addresses/occupancy` の 2 つ（ADR-0084 の D5）で、
//   開いたときに 1 回ずつ呼ぶ。2 つを合わせて IP ごとに 10 分 60 回の流量の制限（security.md §3.5、ADR-0088）があるので、
//   429 や失敗でも取り直さない [assumed]。応答は形を確かめて読み、余分な項目は読まず、例外を外に出さない。
// - 候補の印には一覧と同じ見出し（候補の住所）を添える。配置にない候補（印を付けない、ADR-0084 の D4）も一覧には出す。
// - 一覧・候補の印・空き家の印のどれで選んでも、選んでいる住所は 1 つ。候補の住所の空き家の印を押すと、その候補を選んだのと同じ。
//   候補でない空き家を選ぶと、一覧のどれも選ばれていない形になり、一覧の下に「選んだ住所: <住所>」を出す（D7）。
// - 候補が 200 でない（429 を含む）・形が違う・通信の失敗: 決まった文を出し、地図と空き家の層は出す [assumed]。
//   入居の一覧が読めないときは、入居の層なしで候補の印だけを出す。
// - 登録の画面の全体（RegistrationScreen.tsx、YGO-135）は、選択の状態を `selected`・`onSelect` で持ち、登録が 409 なら
//   選択を外して `reloadKey` を 1 増やす。`reloadKey` が変わるたびに candidates と occupancy を 1 回ずつ取り直す（D7）。
//   `selected`・`onSelect` を渡さないときは、この部品の中で選択の状態を持つ。
// - API の呼び出し・応答の読み分け・状態（loading・ready）は UI から分けたモジュール（src/client/api/ の
//   loadAddressPicker、FR-129）が決める。この部品は fetch を直接呼ばず、状態を置いて描くだけ。
// - 見た目は確かめたモック（register.html、YGO-177、TC-102）に合わせる: 地図を木の額縁（.map-frame。中は白のまま）で包み、
//   地図 → 凡例 → 候補の一覧 →「選んだ住所: 」の順に並べる。凡例の見本は TownMap.tsx の MARK_STYLE と同じ白黒の形で、
//   印の層の外に置く（data-map-mark を付けない）。一覧の項目は選択肢のラベル（.choice。高さ 44px 以上）。
//   地図の中（土台・配置・印の形）は変えない（ADR-0061 の D2・ADR-0084 の D4・D8）。
import { useEffect, useId, useState } from 'react';
import { API_PATHS, clientApi } from '../api/index.js';
import type { AddressPickerState } from '../api/index.js';
import { MARK_STYLE, SELECTED_CANDIDATE_STYLE, TownMap } from '../map/TownMap.js';
import type { MapMark, MarkStyle } from '../map/TownMap.js';
import { occupancyMarks } from '../map/occupancy.js';

/** 候補の経路（api.md §7 の F-01）。正本は src/client/api/paths.ts。 */
export const CANDIDATES_PATH = API_PATHS.candidates;

/** 決まった文 [assumed]（数を入れない）。 */
export const PICKER_LOADING_TEXT = '住所の候補を読み込んでいます';
export const CANDIDATES_ERROR_TEXT = '住所の候補を読み込めませんでした。地図の空き家の印から選べます';
export const CANDIDATE_LIST_LEGEND = '住所の候補';
export const SELECTED_ADDRESS_PREFIX = '選んだ住所: ';

/** 地図の凡例の見出し（モックと同じ。YGO-177）と、見本の形（TownMap.tsx の印と同じ値）。 */
export const MAP_LEGEND_ITEMS: readonly { readonly label: string; readonly style: MarkStyle }[] = [
  { label: '住所の候補', style: MARK_STYLE.candidate },
  { label: '選んでいる候補', style: SELECTED_CANDIDATE_STYLE },
  { label: '住んでいる家', style: MARK_STYLE.occupied },
  { label: '空き家', style: MARK_STYLE.vacant },
];

/** 凡例の見本の 1 辺（viewBox の大きさ。描く幅は CSS の .mark-swatch）。 */
const SWATCH_BOX = 18;

function MapLegend() {
  return (
    <ul className="map-legend" data-map-legend="">
      {MAP_LEGEND_ITEMS.map(({ label, style }) => {
        const at = (SWATCH_BOX - style.size) / 2;
        return (
          <li key={label}>
            <svg className="mark-swatch" viewBox={`0 0 ${SWATCH_BOX} ${SWATCH_BOX}`} aria-hidden="true" data-legend-swatch="">
              <rect
                x={at}
                y={at}
                width={style.size}
                height={style.size}
                fill={style.fill}
                stroke={style.stroke}
                strokeWidth={style.strokeWidth}
              />
            </svg>
            <span>{label}</span>
          </li>
        );
      })}
    </ul>
  );
}

export interface RegistrationAddressPickerProps {
  /** 親が持つ選択（`onSelect` と組で渡す）。 */
  readonly selected?: string | null;
  readonly onSelect?: (address: string | null) => void;
  /** 変わるたびに candidates と occupancy を 1 回ずつ取り直す（登録の 409 のとき）。既定は 0。 */
  readonly reloadKey?: number;
}

export function RegistrationAddressPicker(props: RegistrationAddressPickerProps = {}) {
  const [state, setState] = useState<AddressPickerState>({ kind: 'loading' });
  const [ownSelected, setOwnSelected] = useState<string | null>(null);
  const controlled = props.onSelect !== undefined;
  const selected = controlled ? (props.selected ?? null) : ownSelected;
  const setSelected = props.onSelect ?? setOwnSelected;
  const reloadKey = props.reloadKey ?? 0;
  const groupName = useId();

  useEffect(() => {
    setState({ kind: 'loading' });
    const controller = new AbortController();
    const { signal } = controller;
    void clientApi.loadAddressPicker(signal).then((next) => {
      if (signal.aborted) return;
      setState(next);
    });
    return () => controller.abort();
  }, [reloadKey]);

  if (state.kind === 'loading')
    return (
      <p className="status" data-picker-status="loading">
        {PICKER_LOADING_TEXT}
      </p>
    );

  const candidates = state.candidates ?? [];
  const marks: MapMark[] = [
    ...occupancyMarks(state.houses),
    ...candidates.map((address): MapMark => ({ address, kind: 'candidate' })),
  ];
  const selectedIsCandidate = selected !== null && candidates.includes(selected);

  return (
    <div data-registration-picker="">
      <div className="map-frame" data-map-frame="">
        <TownMap marks={marks} selection={{ selected, onSelect: setSelected }} />
      </div>
      <MapLegend />
      {state.candidates === null ? (
        <p className="status" data-picker-status="candidates-error">
          {CANDIDATES_ERROR_TEXT}
        </p>
      ) : (
        <fieldset className="choices" data-candidate-list="">
          <legend>{CANDIDATE_LIST_LEGEND}</legend>
          {candidates.map((address) => (
            <label key={address} className="choice" data-candidate-option="">
              <input
                type="radio"
                name={groupName}
                value={address}
                checked={selected === address}
                onChange={() => setSelected(address)}
              />
              <span data-candidate-option-heading="">{address}</span>
            </label>
          ))}
        </fieldset>
      )}
      {selected !== null && !selectedIsCandidate && (
        <p className="status" data-selected-address="">
          {SELECTED_ADDRESS_PREFIX}
          {selected}
        </p>
      )}
    </div>
  );
}
