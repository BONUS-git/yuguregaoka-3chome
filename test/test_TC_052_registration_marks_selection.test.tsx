// TC-052（FR-114、YGO-134）: 登録の画面で、候補の印と一覧の見出しが同じ。選択は 1 つの状態で、選んだ印は見分けられる。
// 候補でない空き家を選ぶと、一覧のそばに住所が出る。あわせて、呼ぶ API が candidates と occupancy を GET で 1 回ずつだけで、
// 429 でも取り直さないこと（security.md §3.5 の流量の制限、ADR-0084 の D5・D18）を確かめる。
// 画面 src/client/registration/RegistrationAddressPicker.tsx を jsdom で描き、fetch を差し替える。住所はどれも偽の値。
import userEvent from '@testing-library/user-event';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CANDIDATES_ERROR_TEXT,
  PICKER_LOADING_TEXT,
  RegistrationAddressPicker,
} from '../src/client/registration/RegistrationAddressPicker.js';
import { mapPositionOf } from '../src/client/map/layout.js';
import {
  CANDIDATES,
  CANDIDATE_LIST,
  CAND_A,
  CAND_B,
  CAND_OFF_MAP,
  OCCUPANCY,
  OCCUPIED_1,
  VACANT_1,
  VACANT_2,
  candidateMark,
  checkedRadios,
  count,
  installFetch,
  json,
  radioOf,
  renderPicker,
  restoreFetch,
  selectedAddressText,
  selectedMarkAddresses,
  settle,
  vacantOption,
} from './registration-picker-fixture.js';

afterEach(() => {
  restoreFetch();
});

function shapeOf(el: Element | null): string {
  if (el === null) throw new Error('印がない');
  return ['fill', 'stroke', 'width', 'height', 'stroke-width'].map((a) => el.getAttribute(a)).join('|');
}

function markRect(g: Element): Element {
  const r = g.querySelector('[data-map-mark]');
  if (r === null) throw new Error('rect がない');
  return r;
}

function isGrayOrNone(color: string | null): boolean {
  if (color === 'none') return true;
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color ?? '');
  return m !== null && m[1].toLowerCase() === m[2].toLowerCase() && m[2].toLowerCase() === m[3].toLowerCase();
}

describe('TC-052 登録の画面の候補の印と一覧（見出し・1 つの選択の状態・候補でない空き家）', () => {
  it('TC-052 候補の印の見出しと一覧の見出しが同じ（配置にない候補は一覧にだけ出る）', async () => {
    installFetch();
    const { container } = await renderPicker();
    const listHeadings = Array.from(container.querySelectorAll('[data-candidate-option-heading]')).map(
      (e) => e.textContent,
    );
    expect(listHeadings).toEqual(CANDIDATE_LIST);
    const mapHeadings = Array.from(container.querySelectorAll('[data-candidate-heading]')).map((e) => e.textContent);
    expect(mapHeadings).toEqual(CANDIDATE_LIST.filter((a) => mapPositionOf(a) !== null));
    expect(mapHeadings).toEqual([CAND_A, CAND_B]);
    expect(mapPositionOf(CAND_OFF_MAP)).toBeNull();
    // 印の見出しはその印の住所。
    for (const a of [CAND_A, CAND_B]) {
      expect(candidateMark(container, a).querySelector('[data-candidate-heading]')!.textContent).toBe(a);
    }
    // まだ何も選んでいない。
    expect(checkedRadios(container)).toEqual([]);
    expect(selectedMarkAddresses(container)).toEqual([]);
    expect(selectedAddressText(container)).toBeNull();
  });

  it('TC-052 地図と一覧のどちらで選んでも、選んでいる住所は 1 つで、選んだ印は形で見分けられる', async () => {
    const user = userEvent.setup();
    installFetch();
    const { container } = await renderPicker();
    const unselectedCandidateShape = shapeOf(markRect(candidateMark(container, CAND_A)));

    // 地図の候補の印で選ぶ → 一覧でも同じ候補が選ばれる。
    await user.click(candidateMark(container, CAND_A));
    expect(checkedRadios(container)).toEqual([CAND_A]);
    expect(selectedMarkAddresses(container)).toEqual([CAND_A]);
    const selectedCandidateShape = shapeOf(markRect(candidateMark(container, CAND_A)));
    expect(selectedCandidateShape).not.toBe(unselectedCandidateShape);
    expect(shapeOf(markRect(candidateMark(container, CAND_B)))).toBe(unselectedCandidateShape);
    expect(candidateMark(container, CAND_A).getAttribute('aria-label')).toBe(`候補 ${CAND_A} 選んでいます`);
    expect(candidateMark(container, CAND_B).getAttribute('aria-label')).toBe(`候補 ${CAND_B}`);
    expect(selectedAddressText(container)).toBeNull();

    // 一覧で選ぶ → 地図の印が替わる（前の印は選んでいない形に戻る）。
    await user.click(radioOf(container, CAND_B));
    expect(checkedRadios(container)).toEqual([CAND_B]);
    expect(selectedMarkAddresses(container)).toEqual([CAND_B]);
    expect(shapeOf(markRect(candidateMark(container, CAND_B)))).toBe(selectedCandidateShape);
    expect(shapeOf(markRect(candidateMark(container, CAND_A)))).toBe(unselectedCandidateShape);

    // 配置にない候補は一覧からだけ選べ、地図のどの印も選んでいる形にならない。
    await user.click(radioOf(container, CAND_OFF_MAP));
    expect(checkedRadios(container)).toEqual([CAND_OFF_MAP]);
    expect(selectedMarkAddresses(container)).toEqual([]);
    expect(selectedAddressText(container)).toBeNull();

    // どの形も白黒。
    for (const m of Array.from(container.querySelectorAll('[data-map-mark]'))) {
      expect(isGrayOrNone(m.getAttribute('fill')), m.getAttribute('fill') ?? '').toBe(true);
      expect(isGrayOrNone(m.getAttribute('stroke')), m.getAttribute('stroke') ?? '').toBe(true);
    }
  });

  it('TC-052 候補でない空き家を選ぶと一覧のどれも選ばれず「選んだ住所」が出て、候補を選ぶと消える', async () => {
    const user = userEvent.setup();
    installFetch();
    const { container } = await renderPicker();
    const unselectedVacantShape = shapeOf(markRect(vacantOption(container, VACANT_1)));

    await user.click(radioOf(container, CAND_A));
    await user.click(vacantOption(container, VACANT_1));
    expect(checkedRadios(container)).toEqual([]);
    expect(selectedMarkAddresses(container)).toEqual([VACANT_1]);
    expect(selectedAddressText(container)).toBe(`選んだ住所: ${VACANT_1}`);
    // 「選んだ住所」は一覧のそば（一覧のすぐ後ろ）に出る。
    const list = container.querySelector('[data-candidate-list]')!;
    expect(list.nextElementSibling).toBe(container.querySelector('[data-selected-address]'));
    // 選んだ空き家の印は、ほかの空き家の印と形で見分けられる。
    expect(shapeOf(markRect(vacantOption(container, VACANT_1)))).not.toBe(unselectedVacantShape);
    expect(shapeOf(markRect(vacantOption(container, VACANT_2)))).toBe(unselectedVacantShape);
    expect(vacantOption(container, VACANT_1).getAttribute('aria-selected')).toBe('true');
    expect(vacantOption(container, VACANT_1).getAttribute('aria-label')).toBe(`空き家 ${VACANT_1} 選んでいます`);

    // 別の空き家に替える。
    await user.click(vacantOption(container, VACANT_2));
    expect(selectedMarkAddresses(container)).toEqual([VACANT_2]);
    expect(selectedAddressText(container)).toBe(`選んだ住所: ${VACANT_2}`);
    expect(shapeOf(markRect(vacantOption(container, VACANT_1)))).toBe(unselectedVacantShape);

    // 候補を選ぶと文が消える。
    await user.click(candidateMark(container, CAND_B));
    expect(selectedAddressText(container)).toBeNull();
    expect(checkedRadios(container)).toEqual([CAND_B]);
    expect(selectedMarkAddresses(container)).toEqual([CAND_B]);
  });

  it('TC-052 候補の住所の空き家の印を押すと、その候補を選んだのと同じになる', async () => {
    const user = userEvent.setup();
    installFetch();
    const { container } = await renderPicker();
    await user.click(vacantOption(container, CAND_A));
    expect(checkedRadios(container)).toEqual([CAND_A]);
    expect(selectedMarkAddresses(container)).toEqual([CAND_A]);
    expect(selectedAddressText(container)).toBeNull();
    expect(candidateMark(container, CAND_A).getAttribute('aria-pressed')).toBe('true');
  });

  it('TC-052 入居の印・土台・印の層を押しても選択は変わらない', async () => {
    const user = userEvent.setup();
    installFetch();
    const { container, layer } = await renderPicker();
    await user.click(radioOf(container, CAND_A));
    const before = container.innerHTML;
    const occupied = Array.from(container.querySelectorAll('[data-map-mark][data-kind="occupied"]'));
    expect(occupied.map((m) => m.getAttribute('data-address'))).toContain(OCCUPIED_1);
    for (const m of occupied) {
      await user.click(m);
      fireEvent.keyDown(m, { key: 'Enter' });
      // 入居の印は読み上げから外し、選べる役を持たない。
      expect(m.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(m.closest('[role="option"], [role="button"]')).toBeNull();
    }
    await user.click(container.querySelector('img')!);
    fireEvent.click(layer);
    expect(container.innerHTML).toBe(before);
    expect(checkedRadios(container)).toEqual([CAND_A]);
  });

  it('TC-052 呼ぶ API は candidates と occupancy を GET で 1 回ずつだけ', async () => {
    const user = userEvent.setup();
    const calls = installFetch();
    const r = render(<RegistrationAddressPicker />);
    expect(r.container.textContent).toBe(PICKER_LOADING_TEXT);
    await waitFor(() => {
      if (r.container.querySelector('[data-town-map]') === null) throw new Error('地図がまだない');
    });
    await user.click(candidateMark(r.container, CAND_A));
    await user.click(vacantOption(r.container, VACANT_1));
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['GET', 'GET']);
    expect(count(calls, CANDIDATES)).toBe(1);
    expect(count(calls, OCCUPANCY)).toBe(1);
  });

  it('TC-052 candidates が 429 なら決まった文を出して取り直さず、地図と空き家の層で選べる', async () => {
    const user = userEvent.setup();
    const calls = installFetch({ [CANDIDATES]: () => json(429, { error: 'rate_limited' }) });
    const { container } = await renderPicker();
    await settle();
    expect(container.querySelector('[data-picker-status="candidates-error"]')!.textContent).toBe(
      CANDIDATES_ERROR_TEXT,
    );
    expect(container.querySelectorAll('[data-candidate-mark]')).toHaveLength(0);
    expect(container.querySelectorAll('input[type="radio"]')).toHaveLength(0);
    await user.click(vacantOption(container, VACANT_1));
    expect(selectedAddressText(container)).toBe(`選んだ住所: ${VACANT_1}`);
    await settle();
    expect(count(calls, CANDIDATES)).toBe(1);
    expect(count(calls, OCCUPANCY)).toBe(1);
    expect(calls).toHaveLength(2);
  });

  it('TC-052 occupancy が 429・candidates も 429 でも取り直さない（入居の層なしで候補の印と一覧は出す）', async () => {
    let calls = installFetch({ [OCCUPANCY]: () => json(429, { error: 'rate_limited' }) });
    let r = await renderPicker();
    await settle();
    expect(r.container.querySelector('[data-vacant-layer]')).toBeNull();
    expect(r.container.querySelectorAll('[data-map-mark][data-kind="occupied"]')).toHaveLength(0);
    expect(r.container.querySelectorAll('[data-candidate-mark]')).toHaveLength(2);
    expect(r.container.querySelectorAll('input[type="radio"]')).toHaveLength(CANDIDATE_LIST.length);
    expect(count(calls, CANDIDATES)).toBe(1);
    expect(count(calls, OCCUPANCY)).toBe(1);
    r.unmount();
    restoreFetch();

    calls = installFetch({
      [CANDIDATES]: () => json(429, { error: 'rate_limited' }),
      [OCCUPANCY]: () => json(429, { error: 'rate_limited' }),
    });
    r = await renderPicker();
    await settle();
    expect(r.container.querySelector('img')).not.toBeNull();
    expect(r.container.querySelectorAll('[data-map-mark]')).toHaveLength(0);
    expect(count(calls, CANDIDATES)).toBe(1);
    expect(count(calls, OCCUPANCY)).toBe(1);
    expect(calls).toHaveLength(2);
  });

  it('TC-052 形の違う応答・通信の失敗でも例外を出さず、形の合う候補だけを使う', async () => {
    installFetch({
      [CANDIDATES]: () =>
        json(200, { candidates: [{ address: CAND_A }, { address: 7 }, null, { address: CAND_A }, 'x'] }),
      [OCCUPANCY]: () => {
        throw new TypeError('偽の通信の失敗');
      },
    });
    const { container } = await renderPicker();
    expect(Array.from(container.querySelectorAll('input[type="radio"]')).map((i) => (i as HTMLInputElement).value)).toEqual([
      CAND_A,
    ]);
    expect(container.querySelector('[data-vacant-layer]')).toBeNull();
  });
});
