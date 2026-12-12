// TC-103（FR-103・FR-128、G-115、YGO-178）: 地図の画面の枠の外の見た目を確かめたモック（.ai/design/mock/c-chanoma-newspaper/map.html）
// に合わせたこと。(1) 構成の順・木の額縁・印の凡例 3 つ (2) CSS の配色・文字・押せるところの高さ (3) 地図の中は変えない
// （白黒・土台の src・光や filter が当たらない・額縁の中は白）(4) 外の読み込みと 360px を超える固定の幅がない。
// jsdom は CSS の描画を計算しないので、CSS は src/client/paper.css のファイルの宣言を読んで確かめる。値はどれも偽の値。
import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import {
  MAP_ERROR_TEXT,
  MAP_HINT_TEXT,
  MAP_LOADING_TEXT,
  MAP_MASTHEAD_TEXT,
  MAP_TITLE_TEXT,
  RESIDENT_MAP_LEGEND_ITEMS,
  ResidentMapScreen,
} from '../src/client/map/ResidentMapScreen.js';
import { MARK_STYLE, TOWN_BASE_SRC } from '../src/client/map/TownMap.js';
import {
  before,
  externalLoads,
  lengthsOf,
  loadCss,
  one,
  overWideDecls,
  overWideElements,
  parseRules,
  read,
  smallFonts,
  stripCssComments,
  unscopedSelectors,
} from './helpers/paper-css.js';
import type { Rule } from './helpers/paper-css.js';

const ME = '/api/v1/me';
const OCCUPANCY = '/api/v1/addresses/occupancy';
const HOME = '夕暮ヶ丘三丁目 2-5';
const HOUSES = [
  { address: '夕暮ヶ丘三丁目 1-1', occupied: false },
  { address: HOME, occupied: true },
  { address: '夕暮ヶ丘三丁目 90-120', occupied: true },
];

const CSS_FILES = ['src/client/paper.css'];
const MOCK_HTML = '.ai/design/mock/c-chanoma-newspaper/map.html';
const SCREEN_SRC = 'src/client/map/ResidentMapScreen.tsx';
const { texts: CSS_TEXT, rules: RULES, declOf } = loadCss(CSS_FILES);

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

let fetchSpy: MockInstance | undefined;

function installFetch(over: Record<string, () => Response> = {}): void {
  const routes: Record<string, () => Response> = {
    [ME]: () => json(200, { address: HOME, nickname: '偽の住民', bio: '' }),
    [OCCUPANCY]: () => json(200, { houses: HOUSES }),
    ...over,
  };
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const make = Object.hasOwn(routes, url) ? routes[url] : undefined;
    return Promise.resolve(make ? make() : json(404, { error: 'not_found' }));
  });
}

afterEach(() => {
  fetchSpy?.mockRestore();
  fetchSpy = undefined;
});

async function renderReady() {
  installFetch();
  const r = render(<ResidentMapScreen />);
  await waitFor(() => {
    if (r.container.querySelector('[data-map-window]') === null) throw new Error('窓がまだない');
  });
  return r;
}

/** 色が白黒（R=G=B）か、色なし。 */
function isGray(color: string): boolean {
  const c = color.trim().toLowerCase();
  if (c === 'none' || c === '' || c === 'transparent') return true;
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(c);
  if (hex) return hex[1] === hex[2] && hex[2] === hex[3];
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(c);
  if (short) return short[1] === short[2] && short[2] === short[3];
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
  if (rgb) return rgb[1] === rgb[2] && rgb[2] === rgb[3];
  return c === 'white' || c === 'black';
}

/** 要素の下の色（fill・stroke の属性と style の color・background-color）のうち、白黒でないものの説明。 */
function nonGrayColors(root: Element): string[] {
  const out: string[] = [];
  for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
    for (const a of ['fill', 'stroke']) {
      const v = el.getAttribute(a);
      if (v !== null && !isGray(v)) out.push(`${el.tagName} ${a}=${v}`);
    }
    const style = (el as HTMLElement).style;
    if (style === undefined) continue;
    for (const p of ['color', 'background-color', 'filter']) {
      const v = style.getPropertyValue(p);
      if (v === '') continue;
      if (p === 'filter' || !isGray(v)) out.push(`${el.tagName} style ${p}=${v}`);
    }
  }
  return out;
}

/** 地図の中（額縁の中の窓・土台の <img>・印の svg）を指す選択子か。 */
function targetsMapInside(selector: string): boolean {
  return /\.map-frame\s*[\s>+~]\s*\S|\.map-frame\s+|data-map-window|data-map-offset|data-town-map|data-map-mark|\bimg\b|\bsvg\b|\.map-base|\.map-marks/.test(
    selector,
  );
}

/** 地図の中を指す規則で、時間帯の光・filter・色を変える宣言の説明（なければ空）。 */
function lightOnMapInside(rules: readonly Rule[]): string[] {
  const out: string[] = [];
  for (const r of rules) {
    const sels = r.selectors.filter(targetsMapInside);
    if (sels.length === 0) continue;
    for (const [prop, value] of r.decls) {
      if (/^(filter|backdrop-filter|mix-blend-mode|fill|stroke|color|background|background-color|background-image)$/.test(prop) || /--tint/.test(value)) {
        out.push(`${sels.join(', ')} ${prop}: ${value}`);
      }
    }
  }
  return out;
}

const INTERACTIVE = 'button, a, input, select, textarea, [tabindex], [role="button"], [role="listbox"], [onclick]';

describe('TC-103 (1) 地図の画面の構成の順・木の額縁・印の凡例', () => {
  it('TC-103 題字 → 題「地図」→ 節（案内 → 木の額縁の中の窓 → 凡例）の順で、凡例は額縁の外', async () => {
    const { container } = await renderReady();
    const root = one(container, '.paper-screen');
    expect(one(root, '[data-masthead]').textContent).toBe(MAP_MASTHEAD_TEXT);
    expect(one(root, 'h1').textContent).toBe(MAP_TITLE_TEXT);
    expect(one(root, 'h1').classList.contains('page-title')).toBe(true);
    const section = one(root, '[data-map-section]');
    expect(section.classList.contains('panel')).toBe(true);
    expect(one(section, '[data-map-hint]').textContent).toBe(MAP_HINT_TEXT);
    const frame = one(section, '[data-map-frame]');
    expect(frame.classList.contains('map-frame')).toBe(true);
    const win = one(frame, '[data-map-window]');
    expect(win.parentElement).toBe(frame);
    const legend = one(section, '[data-map-legend]');
    expect(frame.contains(legend)).toBe(false);
    expect(legend.closest('[data-town-map]')).toBeNull();
    const order = [one(root, '[data-masthead]'), one(root, 'h1'), one(section, '[data-map-hint]'), win, legend];
    for (let i = 0; i + 1 < order.length; i++) expect(before(order[i]!, order[i + 1]!), `${i} と ${i + 1}`).toBe(true);
    // 状態の文は出ない。見出しは題の 1 つだけ（地図の記号の凡例の見出しはない）。
    expect(root.querySelector('[data-map-status]')).toBeNull();
    expect(root.querySelectorAll('h2, h3')).toHaveLength(0);
  });

  it('TC-103 凡例は 3 つ（自分の家・住んでいる家・空き家）で、見本は MARK_STYLE と同じ形。候補と地図の記号の凡例はない', async () => {
    const { container } = await renderReady();
    expect(container.querySelectorAll('[data-map-legend]')).toHaveLength(1);
    const legend = one(container, '[data-map-legend]');
    expect(Array.from(legend.querySelectorAll('li > span')).map((s) => s.textContent)).toEqual([
      '自分の家',
      '住んでいる家',
      '空き家',
    ]);
    expect(RESIDENT_MAP_LEGEND_ITEMS.map((i) => i.style)).toEqual([MARK_STYLE.home, MARK_STYLE.occupied, MARK_STYLE.vacant]);
    expect(RESIDENT_MAP_LEGEND_ITEMS[0]!.under).toEqual(MARK_STYLE.occupied);
    const swatches = Array.from(legend.querySelectorAll('svg[data-legend-swatch]'));
    expect(swatches).toHaveLength(3);
    // 自分の家は入居の印の上に輪郭を重ねる（モックと同じ）。ほかは 1 つ。
    const expected = [[MARK_STYLE.occupied, MARK_STYLE.home], [MARK_STYLE.occupied], [MARK_STYLE.vacant]];
    swatches.forEach((svg, i) => {
      const rects = Array.from(svg.querySelectorAll('rect'));
      expect(rects, String(i)).toHaveLength(expected[i]!.length);
      rects.forEach((r, j) => {
        const s = expected[i]![j]!;
        expect(r.getAttribute('fill')).toBe(s.fill);
        expect(r.getAttribute('stroke')).toBe(s.stroke);
        expect(Number(r.getAttribute('width'))).toBe(s.size);
        expect(Number(r.getAttribute('stroke-width'))).toBe(s.strokeWidth);
      });
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.getAttribute('width')).toBeNull();
    });
    expect(legend.querySelector('[data-map-mark]')).toBeNull();
    // 候補の印（灰色の塗り）の見本と地図の記号の凡例の見出しはない。
    expect(legend.querySelector(`rect[fill="${MARK_STYLE.candidate.fill}"]`)).toBeNull();
    for (const word of ['候補', '駅', '銭湯', '郵便局', '地図の記号']) expect(container.textContent).not.toContain(word);
  });

  it('TC-103 読み込み中と出せないときは、決まった文を節の中に出し、額縁と凡例は出さない', async () => {
    installFetch();
    let r = render(<ResidentMapScreen />);
    const loading = one(r.container, '[data-map-status="loading"]');
    expect(loading.textContent).toBe(MAP_LOADING_TEXT);
    expect(loading.closest('[data-map-section]')).not.toBeNull();
    expect(one(r.container, 'h1').textContent).toBe(MAP_TITLE_TEXT);
    expect(r.container.querySelector('[data-map-frame]')).toBeNull();
    await waitFor(() => {
      if (r.container.querySelector('[data-map-window]') === null) throw new Error('窓がまだない');
    });
    r.unmount();
    fetchSpy?.mockRestore();

    installFetch({ [ME]: () => json(401, { error: 'unauthorized' }) });
    r = render(<ResidentMapScreen />);
    const error = await waitFor(() => one(r.container, '[data-map-status="error"]'));
    expect(error.textContent).toBe(MAP_ERROR_TEXT);
    expect(error.closest('[data-map-section]')).not.toBeNull();
    expect(error.classList.contains('status')).toBe(true);
    expect(r.container.querySelector('[data-map-frame]')).toBeNull();
    expect(r.container.querySelector('[data-map-legend]')).toBeNull();
  });

  it('TC-103 題・案内・凡例の見出しは確かめたモックの文', () => {
    const mock = read(MOCK_HTML);
    for (const t of [MAP_MASTHEAD_TEXT, `>${MAP_TITLE_TEXT}<`, MAP_HINT_TEXT]) expect(mock, t).toContain(t);
    for (const { label } of RESIDENT_MAP_LEGEND_ITEMS) expect(mock, label).toContain(`<span>${label}</span>`);
  });
});

describe('TC-103 (2) 画面の CSS の配色・文字・押せるところの高さ', () => {
  const all = CSS_TEXT.map((c) => c.text).join('\n').toLowerCase();

  it('TC-103 地図の画面は共通の paper.css を読み、§4 の表の配色を持つ', () => {
    const src = read(SCREEN_SRC);
    expect(src).toMatch(/import '\.\.\/paper\.css';/);
    expect(declOf('.paper-screen', '--ink')).toBe('#1b1a17');
    expect(declOf('.paper-screen', '--muted')).toBe('#47433b');
    expect(declOf('.paper-screen', '--shu')).toBe('#a8321e');
    expect(declOf('.paper-screen', '--paper')).toBe('#efe9da');
    expect(declOf('.paper-screen', '--wood')).toBe('#6b4528');
    expect(declOf('.paper-screen', '--wood-dark')).toBe('#3a2414');
    expect(declOf('.paper-screen', 'color')).toBe('var(--ink)');
    expect(declOf('.paper-screen .hint', 'color')).toBe('var(--muted)');
    expect(declOf('.paper-screen .panel', 'background-color')).toBe('var(--paper)');
    expect(declOf('.paper-screen .masthead', 'background-color')).toBe('var(--wood)');
    for (const c of ['#1b1a17', '#47433b', '#a8321e', '#efe9da', '#6b4528', '#3a2414']) expect(all).toContain(c);
  });

  it('TC-103 §3.4 の明朝とゴシックのフォントの並び・本文 17px・行の高さ 1.85・14px より小さい字がない', () => {
    const mincho = declOf('.paper-screen', '--mincho') ?? '';
    const gothic = declOf('.paper-screen', '--gothic') ?? '';
    const inOrder = (value: string, names: string[]) => {
      const idx = names.map((n) => value.indexOf(`"${n}"`));
      expect(idx.every((i) => i >= 0), value).toBe(true);
      expect([...idx].sort((a, b) => a - b)).toEqual(idx);
    };
    inOrder(mincho, ['Hiragino Mincho ProN', 'Yu Mincho', 'BIZ UDPMincho', 'Noto Serif JP']);
    expect(mincho.endsWith('serif')).toBe(true);
    inOrder(gothic, ['Hiragino Sans', 'Yu Gothic', 'BIZ UDPGothic', 'Noto Sans JP', 'Meiryo']);
    expect(gothic.endsWith('sans-serif')).toBe(true);
    expect(declOf('.paper-screen', 'font-family')).toBe('var(--mincho)');
    expect(declOf('.paper-screen', 'font-size')).toBe('17px');
    expect(declOf('.paper-screen', 'line-height')).toBe('1.85');
    expect(smallFonts(RULES)).toEqual([]);
    // 凡例の字は 14px（0.875rem）で、14px より小さくない。
    expect(lengthsOf(declOf('.paper-screen .map-legend', 'font-size') ?? '')).toEqual([14]);
    // 当て方が空振りしていない。
    expect(smallFonts(parseRules('probe', '.paper-screen .map-legend { font-size: 0.75rem; }'))).toHaveLength(1);
  });

  it('TC-103 押せるところは 44px 以上の形だけで、地図の画面には押せるところがない', async () => {
    const minHeight = (sel: string) => lengthsOf(declOf(sel, 'min-height') ?? '')[0] ?? 0;
    expect(minHeight('.paper-screen .button')).toBeGreaterThanOrEqual(44);
    expect(minHeight('.paper-screen .choice')).toBeGreaterThanOrEqual(44);
    const { container } = await renderReady();
    expect(container.querySelectorAll(INTERACTIVE)).toHaveLength(0);
    // 当て方が空振りしていない。
    const probe = document.createElement('div');
    probe.innerHTML = '<a href="#x">x</a><button>y</button><span tabindex="0">z</span>';
    expect(probe.querySelectorAll(INTERACTIVE)).toHaveLength(3);
  });
});

describe('TC-103 (3) 地図の中は変えない（白黒・土台・光や filter が当たらない）', () => {
  it('TC-103 窓の中の色はどれも R=G=B で、土台の <img> の src は town-base.svg のまま', async () => {
    const { container } = await renderReady();
    const win = one(container, '[data-map-window]');
    expect(nonGrayColors(win)).toEqual([]);
    const imgs = Array.from(win.querySelectorAll('img'));
    expect(imgs).toHaveLength(1);
    expect(imgs[0]!.getAttribute('src')).toBe(TOWN_BASE_SRC);
    expect(TOWN_BASE_SRC).toBe('/map/town-base.svg');
    expect(win.querySelectorAll('[data-map-mark]').length).toBeGreaterThan(0);
    // 当て方が空振りしていない。
    const probe = document.createElement('div');
    probe.innerHTML = '<svg><rect fill="#a8321e" stroke="#000000"></rect></svg><div style="filter: sepia(1)"></div>';
    expect(nonGrayColors(probe)).toHaveLength(2);
  });

  it('TC-103 地図の中を指す CSS の規則に時間帯の光・filter・色がなく、額縁の中（padding-box）は白', () => {
    expect(lightOnMapInside(RULES)).toEqual([]);
    for (const { file, text } of CSS_TEXT) expect(/(^|[^-])filter\s*:/i.test(stripCssComments(text)), file).toBe(false);
    const frameBg = declOf('.paper-screen .map-frame', 'background') ?? '';
    expect(frameBg.startsWith('linear-gradient(#fff, #fff) padding-box')).toBe(true);
    // 光（--tint）は額縁の木（border-box）にだけ当たる。
    expect(frameBg).toMatch(/linear-gradient\(var\(--tint\), var\(--tint\)\) border-box/);
    // 当て方が空振りしていない。
    expect(lightOnMapInside(parseRules('probe', '.paper-screen .map-frame img { filter: sepia(1); }'))).toHaveLength(1);
    expect(
      lightOnMapInside(parseRules('probe', '.paper-screen [data-map-window] { background-image: linear-gradient(var(--tint), var(--tint)); }')),
    ).toHaveLength(1);
  });
});

describe('TC-103 (4) 外の読み込みと 360px を超える固定の幅がない', () => {
  it('TC-103 CSS に外の URL・@import・外のフォントがなく、選択子は .paper-screen の下に限る', () => {
    for (const { file, text } of CSS_TEXT) expect(externalLoads(text), file).toEqual([]);
    expect(RULES.length).toBeGreaterThan(10);
    expect(unscopedSelectors(RULES)).toEqual([]);
    // 当て方が空振りしていない。
    expect(externalLoads('.a { background: url("https://example.invalid/a.png"); }').length).toBeGreaterThan(0);
    expect(unscopedSelectors(parseRules('probe', '.map-legend { margin: 0; }'))).toEqual(['.map-legend']);
  });

  it('TC-103 CSS と描いた画面に 360px を超える固定の幅がなく、マークアップに外の URL がない', async () => {
    expect(overWideDecls(RULES)).toEqual([]);
    const { container } = await renderReady();
    expect(overWideElements(container)).toEqual([]);
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
    // 当て方が空振りしていない。
    expect(overWideDecls(parseRules('probe', '.paper-screen .map-frame { width: 390px; }'))).toHaveLength(1);
    const probe = document.createElement('div');
    probe.innerHTML = '<div style="width: 1550px"></div>';
    expect(overWideElements(probe)).toHaveLength(1);
  });
});
