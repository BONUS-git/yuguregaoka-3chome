// TC-053（FR-114、YGO-134）: 登録の画面で、Tab と矢印キーで印のあいだを移り、Enter と Space で選べる。
// 候補の印は 1 つずつ Tab の止まり場所、空き家の印は層ごとに 1 つの止まり場所で、中は矢印キーで番・号の順に移る（ADR-0084 の D7）。
// 画面 src/client/registration/RegistrationAddressPicker.tsx を jsdom で描き、Testing Library の user-event で打つ。住所はどれも偽の値。
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CAND_A,
  CAND_B,
  VACANT_1,
  VACANT_2,
  VACANT_3,
  VACANT_IN_ORDER,
  candidateMark,
  checkedRadios,
  installFetch,
  renderPicker,
  restoreFetch,
  selectedAddressText,
  selectedMarkAddresses,
} from './registration-picker-fixture.js';

afterEach(() => {
  restoreFetch();
});

function vacantLayer(container: HTMLElement): SVGGElement {
  const el = container.querySelector<SVGGElement>('[data-vacant-layer]');
  if (el === null) throw new Error('空き家の層がない');
  return el;
}

/** 空き家の層の今の印（aria-activedescendant が指す option）の住所。 */
function activeVacant(container: HTMLElement): string | null {
  const id = vacantLayer(container).getAttribute('aria-activedescendant');
  if (id === null) return null;
  const opt = Array.from(container.querySelectorAll('[role="option"]')).find((o) => o.id === id);
  return opt?.querySelector('[data-map-mark]')?.getAttribute('data-address') ?? null;
}

describe('TC-053 登録の画面の印のキーボードの操作（Tab・矢印キー・Enter・Space）', () => {
  it('TC-053 印の層の中の Tab の止まり場所は、空き家の層の 1 つと候補の印の数', async () => {
    const user = userEvent.setup();
    installFetch();
    const { container, layer } = await renderPicker();
    const stops: Element[] = [];
    for (let i = 0; i < 20; i += 1) {
      await user.tab();
      const el = document.activeElement;
      if (el === null || el === document.body) break;
      if (layer.contains(el)) stops.push(el);
      else if (stops.length > 0) break;
    }
    expect(stops).toEqual([vacantLayer(container), candidateMark(container, CAND_A), candidateMark(container, CAND_B)]);
    // 空き家の印（option）と入居の印は、それぞれは止まり場所でない。
    for (const o of Array.from(container.querySelectorAll('[role="option"]'))) expect(o.hasAttribute('tabindex')).toBe(false);
    expect(layer.querySelectorAll('[tabindex]')).toHaveLength(3);
    // 層を出たところから Shift+Tab で戻れる。
    expect(layer.contains(document.activeElement)).toBe(false);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(candidateMark(container, CAND_B));
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(candidateMark(container, CAND_A));
  });

  it('TC-053 候補の印は Enter と Space のそれぞれで選べる', async () => {
    const user = userEvent.setup();
    installFetch();
    const { container } = await renderPicker();
    candidateMark(container, CAND_A).focus();
    expect(document.activeElement).toBe(candidateMark(container, CAND_A));
    await user.keyboard('{Enter}');
    expect(checkedRadios(container)).toEqual([CAND_A]);
    expect(selectedMarkAddresses(container)).toEqual([CAND_A]);

    await user.tab();
    expect(document.activeElement).toBe(candidateMark(container, CAND_B));
    await user.keyboard(' ');
    expect(checkedRadios(container)).toEqual([CAND_B]);
    expect(selectedMarkAddresses(container)).toEqual([CAND_B]);
    // ほかのキーでは選ばない。
    candidateMark(container, CAND_A).focus();
    await user.keyboard('a{ArrowDown}');
    expect(checkedRadios(container)).toEqual([CAND_B]);
  });

  it('TC-053 空き家の層は矢印キーで番・号の順に移り（応答の順に依らない）、Enter と Space で今の印を選ぶ', async () => {
    const user = userEvent.setup();
    installFetch();
    const { container } = await renderPicker();
    // DOM の option の順も番・号の順。
    const order = Array.from(container.querySelectorAll('[role="option"]')).map((o) =>
      o.querySelector('[data-map-mark]')!.getAttribute('data-address'),
    );
    expect(order).toEqual(VACANT_IN_ORDER);

    await user.tab();
    expect(document.activeElement).toBe(vacantLayer(container));
    expect(activeVacant(container)).toBe(VACANT_IN_ORDER[0]);
    // focus のあいだだけ、今の印を枠で囲む。
    expect(container.querySelector('[data-map-focus]')).not.toBeNull();

    const visited = [activeVacant(container)];
    for (let i = 1; i < VACANT_IN_ORDER.length; i += 1) {
      await user.keyboard('{ArrowRight}');
      visited.push(activeVacant(container));
    }
    expect(visited).toEqual(VACANT_IN_ORDER);
    // 端で止まる。
    await user.keyboard('{ArrowDown}');
    expect(activeVacant(container)).toBe(VACANT_3);
    await user.keyboard('{ArrowUp}{ArrowLeft}');
    expect(activeVacant(container)).toBe(CAND_A);
    await user.keyboard('{Home}');
    expect(activeVacant(container)).toBe(VACANT_1);
    // 矢印キーで移るだけでは選ばない。
    expect(selectedMarkAddresses(container)).toEqual([]);

    // Enter で今の印を選ぶ。
    await user.keyboard('{Enter}');
    expect(selectedMarkAddresses(container)).toEqual([VACANT_1]);
    expect(selectedAddressText(container)).toBe(`選んだ住所: ${VACANT_1}`);
    // Space で次の印を選ぶ。
    await user.keyboard('{ArrowRight} ');
    expect(selectedMarkAddresses(container)).toEqual([VACANT_2]);
    expect(selectedAddressText(container)).toBe(`選んだ住所: ${VACANT_2}`);
    // 候補の住所の空き家の印を Enter で選ぶと、その候補を選んだのと同じ。
    await user.keyboard('{ArrowRight}{Enter}');
    expect(checkedRadios(container)).toEqual([CAND_A]);
    expect(selectedAddressText(container)).toBeNull();

    // focus が外れると枠は消える。
    await user.tab();
    expect(container.querySelector('[data-map-focus]')).toBeNull();
  });

  it('TC-053 選んでいる空き家があれば、空き家の層に戻ったときはその印から始まる', async () => {
    const user = userEvent.setup();
    installFetch();
    const { container } = await renderPicker();
    await user.click(
      Array.from(container.querySelectorAll('[role="option"]')).find(
        (o) => o.querySelector('[data-map-mark]')!.getAttribute('data-address') === VACANT_3,
      )!,
    );
    vacantLayer(container).focus();
    expect(activeVacant(container)).toBe(VACANT_3);
  });
});
