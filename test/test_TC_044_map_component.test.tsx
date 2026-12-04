// TC-044（FR-103、YGO-132）: 地図を `<img>` で 1 枚出し、代替テキストがある。拡大・移動・検索がない。
// ログインしたあとの画面（選べない形）では、印を押しても何も起きない。
// 部品 src/client/map/TownMap.tsx を jsdom で描き、Testing Library で押す・打つ。住所はどれも偽の値（environment.md §4.2）。
import { fireEvent, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { TOWN_BASE_SRC, TOWN_MAP_ALT, TownMap } from '../src/client/map/TownMap.js';
import type { MapMark } from '../src/client/map/TownMap.js';
import { MAP_HEIGHT, MAP_WIDTH, mapPositionOf } from '../src/client/map/layout.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// web が配る土台の経路（src/routes/map-base.ts の TOWN_BASE_PATH）。そのモジュールは読み込みのときに node:fs で
// 自分の URL から SVG を読み、jsdom の環境では import.meta.url が file: でないため、ソースの定数を読んで比べる。
const TOWN_BASE_PATH = (() => {
  const src = readFileSync(resolve(process.cwd(), 'src/routes/map-base.ts'), 'utf8');
  const m = /export const TOWN_BASE_PATH = '([^']+)';/.exec(src);
  if (m === null) throw new Error('map-base.ts に TOWN_BASE_PATH がない');
  return m[1];
})();

const PLACEABLE: MapMark[] = [
  { address: '夕暮ヶ丘三丁目 2-5', kind: 'occupied' },
  { address: '夕暮ヶ丘三丁目 1-1', kind: 'vacant' },
  { address: '夕暮ヶ丘三丁目 90-120', kind: 'occupied' },
];
const UNPLACEABLE: MapMark[] = [
  { address: '夕暮ヶ丘三丁目 999-1', kind: 'vacant' },
  { address: 'これは住所ではない', kind: 'occupied' },
];
const MARKS: MapMark[] = [...PLACEABLE, ...UNPLACEABLE];

function markElements(container: HTMLElement): SVGRectElement[] {
  return Array.from(container.querySelectorAll<SVGRectElement>('[data-map-mark]'));
}

function markLayer(container: HTMLElement): SVGSVGElement {
  const layer = container.querySelector<SVGSVGElement>('svg[data-map-marks]');
  if (layer === null) throw new Error('印の層がない');
  return layer;
}

function isGray(color: string | null): boolean {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color ?? '');
  return m !== null && m[1].toLowerCase() === m[2].toLowerCase() && m[2].toLowerCase() === m[3].toLowerCase();
}

let fetchSpy: MockInstance;

beforeEach(() => {
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
    throw new Error('TC-044: 地図の部品が fetch を呼んだ');
  });
});

afterEach(() => {
  fetchSpy.mockRestore();
});

describe('TC-044 地図の部品（土台の画像と印の層）', () => {
  it('TC-044 土台は <img> 1 枚で、経路は web が配る土台と同じ、代替テキストに数字がない', () => {
    const { container } = render(<TownMap marks={MARKS} />);
    const imgs = container.querySelectorAll('img');
    expect(imgs).toHaveLength(1);
    const img = imgs[0];
    expect(TOWN_BASE_SRC).toBe(TOWN_BASE_PATH);
    expect(img.getAttribute('src')).toBe(TOWN_BASE_PATH);
    const alt = img.getAttribute('alt') ?? '';
    expect(alt).toBe(TOWN_MAP_ALT);
    expect(alt.trim().length).toBeGreaterThan(0);
    expect(alt).not.toMatch(/[0-9０-９]/);
    // 土台をインラインに埋め込まない。印の層に画像・外の中身・文字を入れない。
    const layer = markLayer(container);
    expect(layer.querySelectorAll('image, foreignObject, text, title, use, a, script')).toHaveLength(0);
    expect(layer.getAttribute('aria-hidden')).toBe('true');
  });

  it('TC-044 印は位置の関数の位置に置き、置けない住所は印を描かず例外も出さない', () => {
    const { container } = render(<TownMap marks={MARKS} />);
    const marks = markElements(container);
    expect(marks).toHaveLength(PLACEABLE.length);
    for (const want of PLACEABLE) {
      const el = marks.find((m) => m.getAttribute('data-address') === want.address);
      expect(el, want.address).toBeDefined();
      const pos = mapPositionOf(want.address);
      expect(pos).not.toBeNull();
      const x = Number(el!.getAttribute('x'));
      const y = Number(el!.getAttribute('y'));
      const w = Number(el!.getAttribute('width'));
      const h = Number(el!.getAttribute('height'));
      expect(x + w / 2).toBe(pos!.x);
      expect(y + h / 2).toBe(pos!.y);
      expect(el!.getAttribute('data-kind')).toBe(want.kind);
    }
    for (const bad of UNPLACEABLE) {
      expect(mapPositionOf(bad.address)).toBeNull();
      expect(marks.some((m) => m.getAttribute('data-address') === bad.address)).toBe(false);
    }
    // 置けない住所だけでも描ける。
    const only = render(<TownMap marks={UNPLACEABLE} />);
    expect(markElements(only.container)).toHaveLength(0);
    // 土台と印の層の大きさがそろう。
    const img = container.querySelector('img')!;
    expect(img.getAttribute('width')).toBe(String(MAP_WIDTH));
    expect(img.getAttribute('height')).toBe(String(MAP_HEIGHT));
    expect(markLayer(container).getAttribute('viewBox')).toBe(`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`);
  });

  it('TC-044 印は白黒で、入居と空き家を形（塗りと輪郭）で見分ける', () => {
    const { container } = render(<TownMap marks={PLACEABLE} />);
    const marks = markElements(container);
    const styleOf = (kind: string) => {
      const el = marks.find((m) => m.getAttribute('data-kind') === kind)!;
      return `${el.getAttribute('fill')}|${el.getAttribute('stroke')}`;
    };
    expect(styleOf('occupied')).not.toBe(styleOf('vacant'));
    for (const m of marks) {
      expect(isGray(m.getAttribute('fill')), m.getAttribute('fill') ?? '').toBe(true);
      expect(isGray(m.getAttribute('stroke')), m.getAttribute('stroke') ?? '').toBe(true);
    }
  });

  it('TC-044 拡大・移動・検索の操作がなく、Tab の止まり場所もイベント属性もない', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <div>
        <TownMap marks={MARKS} />
      </div>,
    );
    for (const role of ['button', 'textbox', 'searchbox', 'slider', 'link', 'spinbutton', 'combobox']) {
      expect(container.querySelectorAll(`[role="${role}"]`), role).toHaveLength(0);
    }
    expect(container.querySelectorAll('button, input, select, textarea, a, [tabindex]')).toHaveLength(0);
    for (const el of Array.from(container.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        expect(attr.name.toLowerCase().startsWith('on'), `${el.tagName} ${attr.name}`).toBe(false);
      }
    }
    // Tab を押しても止まる場所がない。
    await user.tab();
    expect(document.activeElement).toBe(document.body);
    // ホイール・拡大縮小のキーで DOM が変わらない。
    const before = container.innerHTML;
    const root = container.querySelector('[data-town-map]')!;
    fireEvent.wheel(root, { deltaY: -100, ctrlKey: true });
    fireEvent.wheel(markLayer(container), { deltaY: 100 });
    await user.keyboard('+-=0{ArrowUp}{ArrowLeft}');
    expect(container.innerHTML).toBe(before);
  });

  it('TC-044 印と土台を押しても何も起きない（DOM も渡した印も変わらず、API を呼ばない）', async () => {
    const user = userEvent.setup();
    const marks = MARKS.map((m) => ({ ...m }));
    const snapshot = JSON.stringify(marks);
    const { container } = render(<TownMap marks={marks} />);
    const before = container.innerHTML;
    for (const el of markElements(container)) {
      await user.click(el);
      fireEvent.pointerDown(el);
      fireEvent.keyDown(el, { key: 'Enter' });
    }
    await user.click(container.querySelector('img')!);
    await user.dblClick(container.querySelector('img')!);
    expect(container.innerHTML).toBe(before);
    expect(JSON.stringify(marks)).toBe(snapshot);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
