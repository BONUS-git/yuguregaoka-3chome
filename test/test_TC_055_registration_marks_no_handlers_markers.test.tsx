// TC-055（FR-114、YGO-134、A-16）: 登録の画面の印の層に on* の属性がない。目印の文字列 EXAMPLE_MARKER_DO_NOT_USE と数が、
// 印と代替テキストに出ない（ADR-0084 の D8・D9、security.md §7 の T-07）。
// 画面 src/client/registration/RegistrationAddressPicker.tsx を jsdom で描き、応答の余分な項目に目印を入れる。住所はどれも偽の値。
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ALL_ADDRESSES,
  CANDIDATES,
  CANDIDATE_LIST,
  CAND_A,
  HOUSES,
  MARKER,
  OCCUPANCY,
  VACANT_1,
  candidateMark,
  installFetch,
  json,
  radioOf,
  renderPicker,
  restoreFetch,
  vacantOption,
} from './registration-picker-fixture.js';

afterEach(() => {
  restoreFetch();
});

// 応答の余分な項目（上の階層・要素ごと）に目印を入れる。読み方は余分な項目を読まないので、どこにも出てはいけない。
function installMarkedFetch() {
  return installFetch({
    [CANDIDATES]: () =>
      json(200, {
        candidates: CANDIDATE_LIST.map((address) => ({ address, nickname: MARKER, note: MARKER, count: 42 })),
        total: 4242,
        extra: MARKER,
      }),
    [OCCUPANCY]: () =>
      json(200, {
        houses: HOUSES.map((h) => ({ ...h, nickname: MARKER, residents: 3 })),
        occupied_count: 777,
        extra: MARKER,
      }),
  });
}

function assertNoHandlerAttrs(layer: Element) {
  const all = [layer, ...Array.from(layer.querySelectorAll('*'))];
  expect(all.length).toBeGreaterThan(1);
  for (const el of all) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      expect(name.startsWith('on'), `${el.tagName} ${attr.name}`).toBe(false);
      // 外部への参照も持たない（ADR-0084 の D8）。
      expect(['href', 'xlink:href', 'src'].includes(name), `${el.tagName} ${attr.name}`).toBe(false);
      expect(attr.value.toLowerCase()).not.toContain('javascript:');
    }
  }
  expect(layer.querySelectorAll('script, image, use, foreignObject, a, iframe')).toHaveLength(0);
}

/** 印の層の文字・読み上げの名前と、地図の代替テキスト（alt）を集める。 */
function textsOf(container: HTMLElement, layer: Element): string[] {
  const texts = [layer.textContent ?? ''];
  for (const el of [layer, ...Array.from(layer.querySelectorAll('*'))]) {
    const label = el.getAttribute('aria-label');
    if (label !== null) texts.push(label);
  }
  for (const img of Array.from(container.querySelectorAll('img'))) texts.push(img.getAttribute('alt') ?? '');
  return texts;
}

function withoutAddresses(text: string): string {
  let out = text;
  for (const a of [...ALL_ADDRESSES].sort((x, y) => y.length - x.length)) out = out.split(a).join('');
  return out;
}

describe('TC-055 登録の画面の印の層（on* の属性なし・目印と数が出ない）', () => {
  it('TC-055 操作の前と後で、印の層に on* の属性も外部への参照もない', async () => {
    const user = userEvent.setup();
    installMarkedFetch();
    const { container, layer } = await renderPicker();
    // 選べる形の印がそろっている（何も描かずに通らないように）。
    expect(layer.querySelectorAll('[role="button"]').length).toBeGreaterThan(0);
    expect(layer.querySelectorAll('[role="option"]').length).toBeGreaterThan(0);
    assertNoHandlerAttrs(layer);

    await user.click(candidateMark(container, CAND_A));
    await user.click(vacantOption(container, VACANT_1));
    await user.click(radioOf(container, CAND_A));
    await user.tab();
    await user.keyboard('{ArrowRight}{Enter}');
    assertNoHandlerAttrs(layer);
    // 画面全体でも文字列のイベント属性を出さない。
    for (const el of Array.from(container.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        expect(attr.name.toLowerCase().startsWith('on'), `${el.tagName} ${attr.name}`).toBe(false);
      }
    }
  });

  it('TC-055 応答の余分な項目の目印が、印の層・読み上げの名前・代替テキストのどこにも出ない', async () => {
    const user = userEvent.setup();
    installMarkedFetch();
    const { container, layer } = await renderPicker();
    expect(container.innerHTML).not.toContain(MARKER);
    await user.click(vacantOption(container, VACANT_1));
    await user.tab();
    await user.keyboard('{ArrowRight}');
    expect(container.innerHTML).not.toContain(MARKER);
    for (const t of textsOf(container, layer)) expect(t).not.toContain(MARKER);
  });

  it('TC-055 印の層の文字・読み上げの名前・代替テキストから住所を除くと、数字が残らない（数を出さない）', async () => {
    const user = userEvent.setup();
    installMarkedFetch();
    const { container, layer } = await renderPicker();
    const check = () => {
      const texts = textsOf(container, layer);
      expect(texts.length).toBeGreaterThan(3);
      for (const t of texts) expect(withoutAddresses(t), t).not.toMatch(/[0-9０-９]/);
      // 応答の数の項目の値も出ない。
      for (const n of ['4242', '777', '42']) expect(withoutAddresses(layer.textContent ?? '')).not.toContain(n);
    };
    check();
    await user.click(candidateMark(container, CAND_A));
    check();
    await user.click(vacantOption(container, VACANT_1));
    await user.tab();
    check();
  });
});
