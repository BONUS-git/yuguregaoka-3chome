// TC-051（FR-114、YGO-133）: 入居のあとの地図で自分の家が中心にあり、窓は土台の 2 倍。呼ぶ API が許された集合の中だけ。
// 画面 src/client/map/ResidentMapScreen.tsx を jsdom で描き、差し替えた fetch に来た要求をすべて記録して確かめる。
// 住所・ニックネームはどれも偽の値（environment.md §4.2）。
import { fireEvent, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import {
  MAP_ERROR_TEXT,
  MAP_LOADING_TEXT,
  MAP_WINDOW_HEIGHT,
  MAP_WINDOW_WIDTH,
  ResidentMapScreen,
} from '../src/client/map/ResidentMapScreen.js';
import { MAP_HEIGHT, MAP_WIDTH, mapPositionOf } from '../src/client/map/layout.js';

// 許された集合（ADR-0084 の D5、architecture.md の C1）。部品の定数から作らず、ここに直接書く。
const ALLOWED_PATHS = new Set([
  '/api/v1/me',
  '/api/v1/addresses/candidates',
  '/api/v1/address-book',
  '/api/v1/addresses/occupancy',
]);
const ME = '/api/v1/me';
const OCCUPANCY = '/api/v1/addresses/occupancy';

const HOME = '夕暮ヶ丘三丁目 2-5';
const HOUSES = [
  { address: '夕暮ヶ丘三丁目 1-1', occupied: false },
  { address: HOME, occupied: true },
  { address: '夕暮ヶ丘三丁目 90-120', occupied: true },
];
// 形の違う要素（印にしない）。
const MALFORMED = [{ address: 5, occupied: true }, { address: '夕暮ヶ丘三丁目 3-3', occupied: 'yes' }, null];

interface Call {
  readonly method: string;
  readonly url: string;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

let fetchSpy: MockInstance | undefined;

function installFetch(routes: Record<string, () => Response>): Call[] {
  const calls: Call[] = [];
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
    calls.push({ method, url });
    const make = Object.hasOwn(routes, url) ? routes[url] : undefined;
    return Promise.resolve(make ? make() : json(404, { error: 'not_found' }));
  });
  return calls;
}

function defaultRoutes(over: Partial<Record<string, () => Response>> = {}): Record<string, () => Response> {
  return {
    [ME]: () => json(200, { address: HOME, nickname: '偽の住民', bio: '' }),
    [OCCUPANCY]: () => json(200, { houses: [...HOUSES, ...MALFORMED] }),
    ...over,
  } as Record<string, () => Response>;
}

afterEach(() => {
  fetchSpy?.mockRestore();
  fetchSpy = undefined;
});

function count(calls: Call[], url: string): number {
  return calls.filter((c) => c.url === url).length;
}

function percent(value: string): number {
  const m = /^(-?[0-9.e+-]+)%$/.exec(value);
  if (m === null) throw new Error(`割合でない: ${value}`);
  return Number(m[1]);
}

// 土台の位置（土台の座標）。窓とオフセットは割合で書く（YGO-160、ADR-0114）ので、割合 ÷ 100 × 窓の大きさ（土台の座標）。
function offsetOf(offset: HTMLElement) {
  return {
    x: (percent(offset.style.left) / 100) * MAP_WINDOW_WIDTH,
    y: (percent(offset.style.top) / 100) * MAP_WINDOW_HEIGHT,
  };
}

async function renderReady() {
  const r = render(<ResidentMapScreen />);
  const win = await waitFor(() => {
    const el = r.container.querySelector<HTMLElement>('[data-map-window]');
    if (el === null) throw new Error('窓がまだない');
    return el;
  });
  const offset = win.querySelector<HTMLElement>('[data-map-offset]');
  if (offset === null) throw new Error('offset がない');
  return { ...r, win, offset };
}

function marksOf(container: HTMLElement): SVGRectElement[] {
  return Array.from(container.querySelectorAll<SVGRectElement>('[data-map-mark]'));
}

function isGrayOrNone(color: string | null): boolean {
  if (color === 'none') return true;
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color ?? '');
  return m !== null && m[1].toLowerCase() === m[2].toLowerCase() && m[2].toLowerCase() === m[3].toLowerCase();
}

function isWhite(color: string): boolean {
  return /^(#fff|#ffffff|white|rgb\(255, 255, 255\))$/i.test(color.trim());
}

// 印の中心（窓の座標）= offset + 印の中心（土台の座標）。
function markCenterInWindow(mark: SVGRectElement, offset: HTMLElement) {
  const o = offsetOf(offset);
  return {
    x: o.x + Number(mark.getAttribute('x')) + Number(mark.getAttribute('width')) / 2,
    y: o.y + Number(mark.getAttribute('y')) + Number(mark.getAttribute('height')) / 2,
  };
}

function expectCenter(p: { x: number; y: number }, want: { x: number; y: number }) {
  expect(p.x).toBeCloseTo(want.x, 6);
  expect(p.y).toBeCloseTo(want.y, 6);
}

// 状態の文（読み込み中・出せない）。地図の画面は枠の外に題字・題・案内・凡例を持つ（YGO-178）ので、比べるのは状態の文だけ。
function statusText(container: HTMLElement): string | null {
  return container.querySelector('[data-map-status]')?.textContent ?? null;
}

async function settle() {
  await new Promise((r) => setTimeout(r, 20));
}

describe('TC-051 入居のあとの地図（自分の家が中心・窓は土台の 2 倍・呼ぶ API の集合）', () => {
  it('TC-051 窓は土台の 2 倍で、自分の家が窓の中心にあり、土台は窓に収まる', async () => {
    for (const home of ['夕暮ヶ丘三丁目 1-1', HOME, '夕暮ヶ丘三丁目 90-120']) {
      installFetch(defaultRoutes({ [ME]: () => json(200, { address: home, nickname: '偽の住民', bio: '' }) }));
      const r = render(<ResidentMapScreen />);
      // 読み込みが終わるまでは決まった文だけ（地図の窓はまだない。題字・題は枠の外の文で TC-103 が確かめる）。
      expect(statusText(r.container)).toBe(MAP_LOADING_TEXT);
      expect(r.container.querySelector('[data-map-window]')).toBeNull();
      r.unmount();
      const { win, offset, unmount } = await renderReady();
      // 窓は土台の座標で土台の 2 倍。画面では幅に合わせて縮め（窓の幅は親の 100%）、土台は窓の幅の 50%（YGO-160）。
      expect(MAP_WINDOW_WIDTH).toBe(MAP_WIDTH * 2);
      expect(MAP_WINDOW_HEIGHT).toBe(MAP_HEIGHT * 2);
      expect(win.style.width).toBe('100%');
      expect(offset.style.width).toBe('50%');
      expect(win.style.overflow).toBe('hidden');
      expect(isWhite(win.style.backgroundColor), win.style.backgroundColor).toBe(true);
      const pos = mapPositionOf(home)!;
      expect(pos).not.toBeNull();
      const o = offsetOf(offset);
      expect(o.x + pos.x).toBeCloseTo(MAP_WIDTH, 6);
      expect(o.y + pos.y).toBeCloseTo(MAP_HEIGHT, 6);
      // 土台（MAP_WIDTH×MAP_HEIGHT）が窓の中に収まる。
      expect(o.x).toBeGreaterThanOrEqual(0);
      expect(o.y).toBeGreaterThanOrEqual(0);
      expect(o.x + MAP_WIDTH).toBeLessThanOrEqual(MAP_WIDTH * 2 + 1e-6);
      expect(o.y + MAP_HEIGHT).toBeLessThanOrEqual(MAP_HEIGHT * 2 + 1e-6);
      // 自分の家の印の中心が窓の中心。
      const homeMark = marksOf(win).find((m) => m.getAttribute('data-kind') === 'home')!;
      expect(homeMark.getAttribute('data-address')).toBe(home);
      expectCenter(markCenterInWindow(homeMark, offset), { x: MAP_WIDTH, y: MAP_HEIGHT });
      // 窓に住所や数のラベルを足さない（D9）。
      expect(win.textContent).toBe('');
      expect(win.querySelectorAll('img')).toHaveLength(1);
      unmount();
      fetchSpy?.mockRestore();
    }
  });

  it('TC-051 自分の家の印は 1 つで入居の印の上に描き、白黒で形が違う。入居の層は応答どおり', async () => {
    installFetch(defaultRoutes());
    const { container } = await renderReady();
    const marks = marksOf(container);
    const homes = marks.filter((m) => m.getAttribute('data-kind') === 'home');
    expect(homes).toHaveLength(1);
    expect(marks[marks.length - 1]).toBe(homes[0]);
    const layer = marks.filter((m) => m.getAttribute('data-kind') !== 'home');
    expect(layer.map((m) => [m.getAttribute('data-address'), m.getAttribute('data-kind')])).toEqual(
      HOUSES.map((h) => [h.address, h.occupied ? 'occupied' : 'vacant']),
    );
    for (const m of marks) {
      expect(isGrayOrNone(m.getAttribute('fill')), m.getAttribute('fill') ?? '').toBe(true);
      expect(isGrayOrNone(m.getAttribute('stroke')), m.getAttribute('stroke') ?? '').toBe(true);
    }
    const shape = (m: SVGRectElement) =>
      ['fill', 'stroke', 'width', 'height', 'stroke-width'].map((a) => m.getAttribute(a)).join('|');
    for (const m of layer) expect(shape(homes[0])).not.toBe(shape(m));
  });

  it('TC-051 呼ぶ API は許された集合の中だけ（GET・クエリなし）。M1 では me と occupancy を 1 回ずつ', async () => {
    const calls = installFetch(defaultRoutes());
    await renderReady();
    await settle();
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c.method, c.url).toBe('GET');
      expect(c.url, c.url).not.toContain('?');
      expect(ALLOWED_PATHS.has(c.url), c.url).toBe(true);
    }
    expect(count(calls, ME)).toBe(1);
    expect(count(calls, OCCUPANCY)).toBe(1);
    expect(calls).toHaveLength(2);
    // 地図の画面のソースに書かれた API の経路も、どれも集合の中。
    const dir = resolve(process.cwd(), 'src/client/map');
    const paths = readdirSync(dir)
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .flatMap((f) => readFileSync(join(dir, f), 'utf8').match(/\/api\/v1\/[A-Za-z0-9/_-]*/g) ?? []);
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) expect(ALLOWED_PATHS.has(p), p).toBe(true);
  });

  it('TC-051 印と土台を押しても何も起きず、Tab の止まり場所もない', async () => {
    const user = userEvent.setup();
    const calls = installFetch(defaultRoutes());
    const { container, win } = await renderReady();
    await settle();
    const before = container.innerHTML;
    const callsBefore = calls.length;
    for (const el of marksOf(container)) {
      await user.click(el);
      fireEvent.keyDown(el, { key: 'Enter' });
    }
    await user.click(container.querySelector('img')!);
    await user.click(win);
    fireEvent.keyDown(win, { key: 'Enter' });
    await settle();
    expect(container.innerHTML).toBe(before);
    expect(calls).toHaveLength(callsBefore);
    expect(container.querySelectorAll('button, input, select, textarea, a, [tabindex]')).toHaveLength(0);
    await user.tab();
    expect(document.activeElement).toBe(document.body);
  });

  it('TC-051 occupancy が 429 でも取り直さず、入居の層なしで自分の家を中心に出す', async () => {
    const calls = installFetch(
      defaultRoutes({ [OCCUPANCY]: () => json(429, { error: 'rate_limited' }) }),
    );
    const { container, offset, win } = await renderReady();
    await settle();
    expect(count(calls, OCCUPANCY)).toBe(1);
    expect(count(calls, ME)).toBe(1);
    const marks = marksOf(container);
    expect(marks.filter((m) => m.getAttribute('data-kind') !== 'home')).toHaveLength(0);
    const homes = marks.filter((m) => m.getAttribute('data-kind') === 'home');
    expect(homes).toHaveLength(1);
    expectCenter(markCenterInWindow(homes[0], offset), { x: MAP_WIDTH, y: MAP_HEIGHT });
    // 誤りの文を出さない（窓に文字がなく、状態の文もない）。
    expect(win.textContent).toBe('');
    expect(statusText(container)).toBeNull();
  });

  it('TC-051 me が 401 なら決まった文だけを出し、地図を出さず、取り直さない', async () => {
    const calls = installFetch(defaultRoutes({ [ME]: () => json(401, { error: 'unauthorized' }) }));
    const r = render(<ResidentMapScreen />);
    await waitFor(() => {
      if (statusText(r.container) !== MAP_ERROR_TEXT) throw new Error('決まった文がまだない');
    });
    expect(r.container.querySelectorAll('[data-map-status]')).toHaveLength(1);
    await settle();
    expect(r.container.querySelectorAll('img')).toHaveLength(0);
    expect(r.container.querySelector('[data-map-window]')).toBeNull();
    expect(count(calls, ME)).toBe(1);
    for (const c of calls) expect(ALLOWED_PATHS.has(c.url), c.url).toBe(true);
  });

  it('TC-051 自分の住所が配置にないときは家の印を付けず、土台の中心を窓の中心にする', async () => {
    const away = '夕暮ヶ丘三丁目 999-1';
    expect(mapPositionOf(away)).toBeNull();
    installFetch(defaultRoutes({ [ME]: () => json(200, { address: away, nickname: '偽の住民', bio: '' }) }));
    const { container, offset, win } = await renderReady();
    const marks = marksOf(container);
    expect(marks.filter((m) => m.getAttribute('data-kind') === 'home')).toHaveLength(0);
    expect(marks).toHaveLength(HOUSES.length);
    expect(offsetOf(offset).x).toBeCloseTo(MAP_WIDTH / 2, 6);
    expect(offsetOf(offset).y).toBeCloseTo(MAP_HEIGHT / 2, 6);
    // 誤りの文を出さない（窓に文字がなく、状態の文もない）。
    expect(win.textContent).toBe('');
    expect(statusText(container)).toBeNull();
  });
});
