// 登録の画面の住所の選択（src/client/registration/RegistrationAddressPicker.tsx）のテストの共通の道具（TC-052・TC-053・TC-055、YGO-134）と、
// 登録の画面の全体（RegistrationScreen.tsx）のテストの道具（TC-054・TC-065、YGO-135）。
// fetch を差し替えて来た要求を記録し、候補と入居の一覧の偽の応答を返す。住所はどれも偽の値（environment.md §4.2）。
// テストのファイルではない（*.test.tsx でないので vitest は直接動かさない）。
import { render, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import type { MockInstance } from 'vitest';
import type { UserEvent } from '@testing-library/user-event';
import { RegistrationAddressPicker } from '../src/client/registration/RegistrationAddressPicker.js';
import { RegistrationScreen } from '../src/client/registration/RegistrationScreen.js';

export const CANDIDATES = '/api/v1/addresses/candidates';
export const OCCUPANCY = '/api/v1/addresses/occupancy';

// 候補: 地図に置ける 2 つと、配置にない 1 つ（一覧にだけ出る）。
export const CAND_A = '夕暮ヶ丘三丁目 4-7';
export const CAND_B = '夕暮ヶ丘三丁目 12-30';
export const CAND_OFF_MAP = '夕暮ヶ丘三丁目 999-1';
export const CANDIDATE_LIST = [CAND_A, CAND_B, CAND_OFF_MAP];
// 候補でない空き家と、入居の家。
export const VACANT_1 = '夕暮ヶ丘三丁目 1-1';
export const VACANT_2 = '夕暮ヶ丘三丁目 1-13';
export const VACANT_3 = '夕暮ヶ丘三丁目 50-3';
export const OCCUPIED_1 = '夕暮ヶ丘三丁目 2-5';
export const OCCUPIED_2 = '夕暮ヶ丘三丁目 90-120';

/** 応答の余分な項目に入れる目印（出てはいけない文字列）。 */
export const MARKER = 'EXAMPLE_MARKER_DO_NOT_USE';

/** 入居の一覧の偽の応答（番・号の順をわざと崩す。候補の住所は空き家）。 */
export const HOUSES = [
  { address: VACANT_3, occupied: false },
  { address: OCCUPIED_2, occupied: true },
  { address: CAND_B, occupied: false },
  { address: VACANT_2, occupied: false },
  { address: OCCUPIED_1, occupied: true },
  { address: CAND_A, occupied: false },
  { address: VACANT_1, occupied: false },
];
/** 番・号の順に並べた空き家。 */
export const VACANT_IN_ORDER = [VACANT_1, VACANT_2, CAND_A, CAND_B, VACANT_3];

export const ALL_ADDRESSES = [...CANDIDATE_LIST, VACANT_1, VACANT_2, VACANT_3, OCCUPIED_1, OCCUPIED_2];

export interface Call {
  readonly method: string;
  readonly url: string;
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

let fetchSpy: MockInstance | undefined;

export function installFetch(over: Partial<Record<string, () => Response>> = {}): Call[] {
  const routes: Record<string, () => Response> = {
    [CANDIDATES]: () => json(200, { candidates: CANDIDATE_LIST.map((address) => ({ address })) }),
    [OCCUPANCY]: () => json(200, { houses: HOUSES }),
    ...over,
  } as Record<string, () => Response>;
  const calls: Call[] = [];
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();
    calls.push({ method, url });
    const make = Object.hasOwn(routes, url) ? routes[url] : undefined;
    return Promise.resolve(make ? make() : json(404, { error: 'not_found' }));
  });
  return calls;
}

/** 登録の経路（YGO-135 の TC-054・TC-065）。 */
export const REGISTRATIONS = '/api/v1/registrations';

export interface BodyCall extends Call {
  readonly body: string | null;
}

/**
 * 経路ごとに、その経路の何回目（1 から）の呼び出しかで応答を変えられる差し替え（YGO-135）。要求の本文も記録する。
 * 既定は installFetch と同じ候補と入居の一覧で、登録の経路は既定では 404。
 */
export function installCountingFetch(over: Partial<Record<string, (n: number) => Response>> = {}): BodyCall[] {
  const routes: Record<string, (n: number) => Response> = {
    [CANDIDATES]: () => json(200, { candidates: CANDIDATE_LIST.map((address) => ({ address })) }),
    [OCCUPANCY]: () => json(200, { houses: HOUSES }),
    ...over,
  } as Record<string, (n: number) => Response>;
  const calls: BodyCall[] = [];
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = typeof init?.body === 'string' ? init.body : null;
    calls.push({ method, url, body });
    const make = Object.hasOwn(routes, url) ? routes[url] : undefined;
    try {
      return Promise.resolve(make ? make(count(calls, url)) : json(404, { error: 'not_found' }));
    } catch (e) {
      return Promise.reject(e);
    }
  });
  return calls;
}

/** 登録の画面の全体を描き、読み込みが終わって地図が出るまで待つ（YGO-135）。 */
export async function renderRegistrationScreen() {
  const r = render(<RegistrationScreen />);
  await waitForMap(r.container);
  return r;
}

/** 地図（住所の選択の部品）が出るまで待つ。 */
export async function waitForMap(container: HTMLElement): Promise<void> {
  await waitFor(() => {
    if (container.querySelector('[data-town-map]') === null) throw new Error('地図がまだない');
  });
}

/** 偽のメールアドレスとパスワード（テストの値。本物と見分けがつく）。 */
export const FAKE_EMAIL = 'test-resident@example.invalid';
export const FAKE_PASSWORD = 'fake-password-for-tests-only';

/** 登録の画面の住所のほかの入力を埋める（年齢・月・日・確かめは引数で外せる）。 */
export async function fillRegistrationForm(
  user: UserEvent,
  container: HTMLElement,
  opts: { age?: string; month?: string; day?: string; confirm?: boolean } = {},
): Promise<void> {
  const { age = '30', month = '04', day = '01', confirm = true } = opts;
  await user.type(container.querySelector<HTMLInputElement>('input[name="email"]')!, FAKE_EMAIL);
  await user.type(container.querySelector<HTMLInputElement>('input[name="password"]')!, FAKE_PASSWORD);
  if (age !== '') await user.type(container.querySelector<HTMLInputElement>('input[name="age"]')!, age);
  if (month !== '') await user.selectOptions(container.querySelector('select[name="birthday-month"]')!, month);
  if (day !== '') await user.selectOptions(container.querySelector('select[name="birthday-day"]')!, day);
  if (confirm) await user.click(container.querySelector<HTMLInputElement>('input[name="immutable-confirm"]')!);
}

export function submitButton(container: HTMLElement): HTMLButtonElement {
  const b = container.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (b === null) throw new Error('送るボタンがない');
  return b;
}

export function restoreFetch(): void {
  fetchSpy?.mockRestore();
  fetchSpy = undefined;
}

export function count(calls: Call[], url: string): number {
  return calls.filter((c) => c.url === url).length;
}

export async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 20));
}

/** 画面を描き、読み込みが終わって地図が出るまで待つ。 */
export async function renderPicker() {
  const r = render(<RegistrationAddressPicker />);
  await waitFor(() => {
    if (r.container.querySelector('[data-town-map]') === null) throw new Error('地図がまだない');
  });
  const layer = r.container.querySelector<SVGSVGElement>('svg[data-map-marks]');
  if (layer === null) throw new Error('印の層がない');
  return { ...r, layer };
}

export function candidateMark(container: HTMLElement, address: string): SVGGElement {
  const el = Array.from(container.querySelectorAll<SVGGElement>('[data-candidate-mark]')).find(
    (g) => g.querySelector('[data-map-mark]')?.getAttribute('data-address') === address,
  );
  if (el === undefined) throw new Error(`候補の印がない: ${address}`);
  return el;
}

export function vacantOption(container: HTMLElement, address: string): SVGGElement {
  const el = Array.from(container.querySelectorAll<SVGGElement>('[role="option"]')).find(
    (g) => g.querySelector('[data-map-mark]')?.getAttribute('data-address') === address,
  );
  if (el === undefined) throw new Error(`空き家の印がない: ${address}`);
  return el;
}

export function radioOf(container: HTMLElement, address: string): HTMLInputElement {
  const el = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]')).find(
    (i) => i.value === address,
  );
  if (el === undefined) throw new Error(`一覧の項目がない: ${address}`);
  return el;
}

/** data-selected の付いた印の住所（重複なし）。 */
export function selectedMarkAddresses(container: HTMLElement): string[] {
  return [
    ...new Set(
      Array.from(container.querySelectorAll('[data-map-mark][data-selected]')).map(
        (m) => m.getAttribute('data-address') ?? '',
      ),
    ),
  ];
}

export function checkedRadios(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .filter((i) => i.checked)
    .map((i) => i.value);
}

export function selectedAddressText(container: HTMLElement): string | null {
  return container.querySelector('[data-selected-address]')?.textContent ?? null;
}
