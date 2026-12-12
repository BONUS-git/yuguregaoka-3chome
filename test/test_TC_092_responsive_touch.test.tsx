// TC-092（FR-128・NFR-049、ADR-0113 の D2・ADR-0114 の D1・D2、YGO-160（YGO-149 の子 H））: スマホの幅とタッチの操作。
// M1 の C1 の画面（登録の画面: 候補の一覧・地図の候補の印と空き家の印・入居の層、プロフィールの入力欄の部品、地図の画面: 自分の家の印・
// 入居の層）を幅 360px（window.innerWidth と matchMedia を差し替える）の jsdom で描き、タップ（pointerType が touch の
// pointer のイベントと click）で選べ・押せること、360px を超える固定の幅がないこと、地図にドラッグ・ピンチ・ホイールの処理が
// ないこと、入口の HTML（index.html）の viewport を確かめる。実際のレイアウトと指の操作は MC-001〜MC-003（マスター）。
// 値はどれも偽の値（environment.md §4.2）。
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { UserEvent } from '@testing-library/user-event';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { ResidentMapScreen } from '../src/client/map/ResidentMapScreen.js';
import { ProfileFields } from '../src/client/profile/ProfileFields.js';
import { REGISTRATION_ACCEPTED_TEXT } from '../src/client/registration/RegistrationScreen.js';
import {
  CAND_A,
  CAND_B,
  OCCUPIED_1,
  REGISTRATIONS,
  VACANT_1,
  candidateMark,
  checkedRadios,
  count,
  fillRegistrationForm,
  installCountingFetch,
  json,
  radioOf,
  renderRegistrationScreen,
  restoreFetch,
  selectedAddressText,
  selectedMarkAddresses,
  submitButton,
  vacantOption,
} from './registration-picker-fixture.js';

/** スマホの幅の下限（ADR-0114 の D2）。 */
const PHONE_WIDTH = 360;

// --- 幅 360px の差し替え ---

let innerWidthDescriptor: PropertyDescriptor | undefined;

function evaluateMedia(query: string, width: number): boolean {
  const conds = [...query.matchAll(/\((min|max)-width:\s*([0-9.]+)px\)/g)];
  if (conds.length === 0) return false;
  return conds.every(([, kind, n]) => (kind === 'max' ? width <= Number(n) : width >= Number(n)));
}

beforeEach(() => {
  innerWidthDescriptor = Object.getOwnPropertyDescriptor(window, 'innerWidth');
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: PHONE_WIDTH });
  vi.stubGlobal(
    'matchMedia',
    (query: string): MediaQueryList =>
      ({
        matches: evaluateMedia(query, PHONE_WIDTH),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
  window.dispatchEvent(new Event('resize'));
});

afterEach(() => {
  if (innerWidthDescriptor !== undefined) Object.defineProperty(window, 'innerWidth', innerWidthDescriptor);
  else delete (window as { innerWidth?: number }).innerWidth;
  innerWidthDescriptor = undefined;
  restoreFetch();
  mapFetchSpy?.mockRestore();
  mapFetchSpy = undefined;
  vi.unstubAllGlobals();
});

// --- 地図の画面の fetch の差し替え（TC-051 と同じ形） ---

const ME = '/api/v1/me';
const OCCUPANCY = '/api/v1/addresses/occupancy';
const HOME = '夕暮ヶ丘三丁目 2-5';
const MAP_HOUSES = [
  { address: '夕暮ヶ丘三丁目 1-1', occupied: false },
  { address: HOME, occupied: true },
  { address: '夕暮ヶ丘三丁目 90-120', occupied: true },
];

let mapFetchSpy: MockInstance | undefined;

function installMapFetch(): void {
  const routes: Record<string, () => Response> = {
    [ME]: () => json(200, { address: HOME, nickname: '偽の住民', bio: '' }),
    [OCCUPANCY]: () => json(200, { houses: MAP_HOUSES }),
  };
  mapFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const make = Object.hasOwn(routes, url) ? routes[url] : undefined;
    return Promise.resolve(make ? make() : json(404, { error: 'not_found' }));
  });
}

async function renderMapScreen() {
  installMapFetch();
  const r = render(<ResidentMapScreen />);
  const win = await waitFor(() => {
    const el = r.container.querySelector<HTMLElement>('[data-map-window]');
    if (el === null) throw new Error('窓がまだない');
    return el;
  });
  const offset = win.querySelector<HTMLElement>('[data-map-offset]')!;
  return { ...r, win, offset };
}

// --- タップと触る操作 ---

/** タップ（pointerType が touch の pointer のイベントと、それに続く click）。 */
async function tap(user: UserEvent, target: Element): Promise<void> {
  await user.pointer({ keys: '[TouchA]', target });
}

function dispatchTouch(el: Element, type: string, fingers: number, dx = 0): void {
  const touches = Array.from({ length: fingers }, (_, i) => ({ identifier: i, clientX: 50 + i * 40 + dx, clientY: 50 + dx }));
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : touches });
  Object.defineProperty(ev, 'changedTouches', { value: touches });
  el.dispatchEvent(ev);
}

/** 2 本指の touch（ピンチ）・touch の pointer でのドラッグ・ホイール（ctrlKey あり・なし）・gesture のイベントを出す。 */
function gestureAll(el: Element): void {
  // ピンチ（2 本指を開く）。
  dispatchTouch(el, 'touchstart', 2);
  dispatchTouch(el, 'touchmove', 2, 30);
  dispatchTouch(el, 'touchmove', 2, 60);
  dispatchTouch(el, 'touchend', 2);
  // 1 本指のドラッグ（touch の pointer）。
  fireEvent.pointerDown(el, { pointerType: 'touch', pointerId: 1, clientX: 50, clientY: 50, isPrimary: true });
  fireEvent.pointerMove(el, { pointerType: 'touch', pointerId: 1, clientX: 120, clientY: 90, isPrimary: true });
  fireEvent.pointerMove(el, { pointerType: 'touch', pointerId: 1, clientX: 200, clientY: 140, isPrimary: true });
  fireEvent.pointerUp(el, { pointerType: 'touch', pointerId: 1, clientX: 200, clientY: 140, isPrimary: true });
  dispatchTouch(el, 'touchstart', 1);
  dispatchTouch(el, 'touchmove', 1, 80);
  dispatchTouch(el, 'touchend', 1);
  // ホイールとトラックパッドのピンチ（ctrlKey）。
  fireEvent.wheel(el, { deltaY: 120 });
  fireEvent.wheel(el, { deltaY: -120, ctrlKey: true });
  // Safari の gesture のイベント。
  el.dispatchEvent(new Event('gesturestart', { bubbles: true, cancelable: true }));
  el.dispatchEvent(new Event('gesturechange', { bubbles: true, cancelable: true }));
  el.dispatchEvent(new Event('gestureend', { bubbles: true, cancelable: true }));
}

// --- 固定の幅 ---

function pxValue(v: string): number | null {
  const m = /^(-?[0-9.]+)px$/.exec(v.trim());
  return m === null ? null : Number(m[1]);
}

/** 360px を超える固定の幅を持つ要素の説明（なければ空）。 */
function overWideElements(container: HTMLElement): string[] {
  const out: string[] = [];
  for (const el of Array.from(container.querySelectorAll<HTMLElement | SVGElement>('*'))) {
    const style = (el as HTMLElement).style;
    for (const prop of ['width', 'min-width'] as const) {
      const n = pxValue(style.getPropertyValue(prop));
      if (n !== null && n > PHONE_WIDTH) out.push(`${el.tagName} style ${prop}=${n}px`);
    }
    const attr = el.getAttribute('width');
    if (attr !== null && Number(attr) > PHONE_WIDTH) {
      const w = style.getPropertyValue('width');
      if (w === '' || pxValue(w) !== null) out.push(`${el.tagName} width 属性=${attr}・style width=${w || '(なし)'}`);
    }
  }
  return out;
}

// --- ソースの点検（TC-093 の stripComments と同じ形） ---

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

const SCREEN_DIRS = ['src/client/map', 'src/client/registration'];
const GESTURE_CODE = /\bon(Wheel|Touch[A-Za-z]*|PointerMove|Gesture[A-Za-z]*)\b|addEventListener\s*\(|touch-?action/i;

describe('TC-092 スマホの幅（360px）とタッチの操作', () => {
  it('TC-092 幅 360px で登録の画面を描き、一覧の項目・候補の印・空き家の印をタップで選べ、選択は 1 つのまま', async () => {
    const user = userEvent.setup();
    expect(window.innerWidth).toBe(PHONE_WIDTH);
    expect(window.matchMedia(`(max-width: ${PHONE_WIDTH}px)`).matches).toBe(true);
    expect(window.matchMedia(`(min-width: ${PHONE_WIDTH + 1}px)`).matches).toBe(false);
    installCountingFetch();
    const { container } = await renderRegistrationScreen();
    // 入居の層と候補の印・空き家の印が出る。
    const kinds = Array.from(container.querySelectorAll('[data-map-mark]')).map((m) => m.getAttribute('data-kind'));
    expect(kinds).toContain('occupied');
    expect(kinds).toContain('vacant');
    expect(kinds).toContain('candidate');
    expect(container.querySelector(`[data-map-mark][data-kind="occupied"][data-address="${OCCUPIED_1}"]`)).not.toBeNull();

    // 一覧の項目をタップ → その候補の印も選ばれる。
    await tap(user, radioOf(container, CAND_A));
    expect(checkedRadios(container)).toEqual([CAND_A]);
    expect(selectedMarkAddresses(container)).toEqual([CAND_A]);
    expect(selectedAddressText(container)).toBeNull();

    // 候補の印をタップ → 対応する一覧の項目が選ばれる。
    await tap(user, candidateMark(container, CAND_B));
    expect(checkedRadios(container)).toEqual([CAND_B]);
    expect(selectedMarkAddresses(container)).toEqual([CAND_B]);

    // 候補でない空き家の印をタップ → 一覧のどれも選ばれず、「選んだ住所」に出る。
    await tap(user, vacantOption(container, VACANT_1));
    expect(checkedRadios(container)).toEqual([]);
    expect(selectedMarkAddresses(container)).toEqual([VACANT_1]);
    expect(selectedAddressText(container)).toContain(VACANT_1);
  });

  it('TC-092 幅 360px で送信のボタンをタップで押せ、登録を 1 回だけ送る', async () => {
    const user = userEvent.setup();
    const calls = installCountingFetch({ [REGISTRATIONS]: () => json(201, { status: 'accepted' }) });
    const { container } = await renderRegistrationScreen();
    await tap(user, candidateMark(container, CAND_A));
    await fillRegistrationForm(user, container);
    const button = submitButton(container);
    expect(button.disabled).toBe(false);
    await tap(user, button);
    await waitFor(() =>
      expect(container.querySelector('[data-registration-status="accepted"]')?.textContent).toBe(
        REGISTRATION_ACCEPTED_TEXT,
      ),
    );
    expect(count(calls, REGISTRATIONS)).toBe(1);
  });

  it('TC-092 幅 360px でプロフィールの入力欄をタップすると focus が移り、打った値が入る', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ProfileFields onChange={onChange} />);
    const nickname = screen.getByLabelText('ニックネーム') as HTMLInputElement;
    const bio = screen.getByLabelText('自己紹介') as HTMLTextAreaElement;
    await tap(user, nickname);
    expect(document.activeElement).toBe(nickname);
    await user.keyboard('偽の住民');
    await tap(user, bio);
    expect(document.activeElement).toBe(bio);
    await user.keyboard('夕方の散歩');
    expect(nickname.value).toBe('偽の住民');
    expect(bio.value).toBe('夕方の散歩');
    expect(onChange).toHaveBeenLastCalledWith({ nickname: '偽の住民', bio: '夕方の散歩' });
  });

  it('TC-092 幅 360px で地図の画面を描き、自分の家の印と入居の層が出る', async () => {
    const { win } = await renderMapScreen();
    const marks = Array.from(win.querySelectorAll('[data-map-mark]'));
    const homes = marks.filter((m) => m.getAttribute('data-kind') === 'home');
    expect(homes.map((m) => m.getAttribute('data-address'))).toEqual([HOME]);
    const layer = marks.filter((m) => m.getAttribute('data-kind') !== 'home');
    expect(layer.map((m) => [m.getAttribute('data-address'), m.getAttribute('data-kind')])).toEqual(
      MAP_HOUSES.map((h) => [h.address, h.occupied ? 'occupied' : 'vacant']),
    );
    expect(win.querySelectorAll('img')).toHaveLength(1);
  });

  it('TC-092 3 つの画面のどの要素も 360px を超える固定の幅を持たず、地図の枠と窓は幅 100%', async () => {
    installCountingFetch();
    const reg = await renderRegistrationScreen();
    expect(overWideElements(reg.container)).toEqual([]);
    expect(reg.container.querySelector<HTMLElement>('[data-town-map]')!.style.width).toBe('100%');
    // 土台の img は width 属性（縦横比の手がかり）が 360 を超えるが、style の幅は割合。
    const regImg = reg.container.querySelector('img')!;
    expect(Number(regImg.getAttribute('width'))).toBeGreaterThan(PHONE_WIDTH);
    expect(regImg.style.width).toBe('100%');
    reg.unmount();
    restoreFetch();

    const profile = render(<ProfileFields />);
    expect(overWideElements(profile.container)).toEqual([]);
    profile.unmount();

    const map = await renderMapScreen();
    expect(overWideElements(map.container)).toEqual([]);
    expect(map.win.style.width).toBe('100%');
    expect(map.container.querySelector<HTMLElement>('[data-town-map]')!.style.width).toBe('100%');

    // 点検が空振りしていない（px の固定の幅は見つける）。
    const probe = document.createElement('div');
    probe.innerHTML = '<div style="width: 1550px"></div><img width="1550" height="10">';
    expect(overWideElements(probe)).toHaveLength(2);
  });

  it('TC-092 地図にドラッグ・ピンチ・ホイールの処理がなく、タッチで地図の表示の窓も選択も変わらない', async () => {
    const user = userEvent.setup();
    // 地図の画面。
    const map = await renderMapScreen();
    const mapBefore = map.container.innerHTML;
    const offsetBefore = map.offset.getAttribute('style');
    for (const el of [map.win, map.offset, map.win.querySelector('svg[data-map-marks]')!, map.win.querySelector('img')!]) {
      gestureAll(el);
    }
    expect(map.offset.getAttribute('style')).toBe(offsetBefore);
    expect(map.container.innerHTML).toBe(mapBefore);
    map.unmount();
    mapFetchSpy?.mockRestore();
    mapFetchSpy = undefined;

    // 登録の画面（候補を 1 つ選んだあと）。
    installCountingFetch();
    const reg = await renderRegistrationScreen();
    await tap(user, candidateMark(reg.container, CAND_A));
    const regBefore = reg.container.innerHTML;
    const frame = reg.container.querySelector('[data-town-map]')!;
    for (const el of [frame, frame.querySelector('svg[data-map-marks]')!, frame.querySelector('img')!]) {
      gestureAll(el);
    }
    expect(checkedRadios(reg.container)).toEqual([CAND_A]);
    expect(selectedMarkAddresses(reg.container)).toEqual([CAND_A]);
    expect(reg.container.innerHTML).toBe(regBefore);

    // どの要素にも touch-action: none がない（ページの縦のスクロールと拡大を止めない）。
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
      expect(el.style?.getPropertyValue('touch-action') ?? '', el.tagName).not.toBe('none');
    }

    // ソース（コメントを除く）に、ホイール・タッチ・ドラッグ・gesture の処理と touch-action がない。
    const files = SCREEN_DIRS.flatMap((d) =>
      readdirSync(resolve(process.cwd(), d))
        .filter((f) => f.endsWith('.tsx'))
        .map((f) => join(d, f)),
    );
    expect(files).toContain('src/client/map/TownMap.tsx');
    expect(files).toContain('src/client/registration/RegistrationScreen.tsx');
    for (const f of files) {
      expect(stripComments(readFileSync(resolve(process.cwd(), f), 'utf8')).match(GESTURE_CODE)?.[0], f).toBeUndefined();
    }
    // 当て方が空振りしていない。
    expect('<svg onWheel={f} />').toMatch(GESTURE_CODE);
    expect('<g onTouchStart={f} />').toMatch(GESTURE_CODE);
    expect("el.addEventListener('gesturestart', f)").toMatch(GESTURE_CODE);
    expect("style={{ touchAction: 'none' }}").toMatch(GESTURE_CODE);
  });

  it('TC-092 入口の HTML（index.html）の viewport は width=device-width を含み、ページの拡大を止めない', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const metas = doc.querySelectorAll('meta[name="viewport"]');
    expect(metas).toHaveLength(1);
    const content = (metas[0].getAttribute('content') ?? '').toLowerCase().replace(/\s+/g, '');
    expect(content.split(',')).toContain('width=device-width');
    expect(content).not.toMatch(/user-scalable=(no|0)/);
    expect(content).not.toContain('maximum-scale');
    expect(doc.documentElement.getAttribute('lang')).toBe('ja');
    expect(doc.querySelector('#root')).not.toBeNull();
  });
});
