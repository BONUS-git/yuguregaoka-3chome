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
import { useEffect, useId, useState } from 'react';
import { TownMap } from '../map/TownMap.js';
import type { MapMark } from '../map/TownMap.js';
import { getJson, loadOccupancyMarks } from '../map/occupancy.js';

/** 候補の経路（api.md §7 の F-01）。 */
export const CANDIDATES_PATH = '/api/v1/addresses/candidates';

/** 決まった文 [assumed]（数を入れない）。 */
export const PICKER_LOADING_TEXT = '住所の候補を読み込んでいます';
export const CANDIDATES_ERROR_TEXT = '住所の候補を読み込めませんでした。地図の空き家の印から選べます';
export const CANDIDATE_LIST_LEGEND = '住所の候補';
export const SELECTED_ADDRESS_PREFIX = '選んだ住所: ';

type PickerState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly candidates: readonly string[] | null; readonly houses: readonly MapMark[] };

/** candidates の応答から住所だけを読む（重複は 1 つにする）。全体の形が違えば null。 */
export function readCandidates(body: unknown): string[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const list = (body as { candidates?: unknown }).candidates;
  if (!Array.isArray(list)) return null;
  const out: string[] = [];
  for (const c of list as unknown[]) {
    if (typeof c !== 'object' || c === null) continue;
    const address = (c as { address?: unknown }).address;
    if (typeof address !== 'string' || address.length === 0 || out.includes(address)) continue;
    out.push(address);
  }
  return out;
}

export interface RegistrationAddressPickerProps {
  /** 親が持つ選択（`onSelect` と組で渡す）。 */
  readonly selected?: string | null;
  readonly onSelect?: (address: string | null) => void;
  /** 変わるたびに candidates と occupancy を 1 回ずつ取り直す（登録の 409 のとき）。既定は 0。 */
  readonly reloadKey?: number;
}

export function RegistrationAddressPicker(props: RegistrationAddressPickerProps = {}) {
  const [state, setState] = useState<PickerState>({ kind: 'loading' });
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
    const candidates = getJson(CANDIDATES_PATH, signal).then(
      (r) => (r.ok ? readCandidates(r.body) : null),
      () => null,
    );
    const houses = loadOccupancyMarks(signal);
    void Promise.all([candidates, houses]).then(([c, h]) => {
      if (signal.aborted) return;
      setState({ kind: 'ready', candidates: c, houses: h });
    });
    return () => controller.abort();
  }, [reloadKey]);

  if (state.kind === 'loading') return <p data-picker-status="loading">{PICKER_LOADING_TEXT}</p>;

  const candidates = state.candidates ?? [];
  const marks: MapMark[] = [
    ...state.houses,
    ...candidates.map((address): MapMark => ({ address, kind: 'candidate' })),
  ];
  const selectedIsCandidate = selected !== null && candidates.includes(selected);

  return (
    <div data-registration-picker="">
      <TownMap marks={marks} selection={{ selected, onSelect: setSelected }} />
      {state.candidates === null ? (
        <p data-picker-status="candidates-error">{CANDIDATES_ERROR_TEXT}</p>
      ) : (
        <fieldset data-candidate-list="">
          <legend>{CANDIDATE_LIST_LEGEND}</legend>
          {candidates.map((address) => (
            <label key={address} data-candidate-option="">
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
        <p data-selected-address="">
          {SELECTED_ADDRESS_PREFIX}
          {selected}
        </p>
      )}
    </div>
  );
}
