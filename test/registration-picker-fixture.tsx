// 登録の画面の住所の選択（src/client/registration/RegistrationAddressPicker.tsx）のテストの共通の道具（TC-052・TC-053・TC-055、YGO-134）。
// fetch を差し替えて来た要求を記録し、候補と入居の一覧の偽の応答を返す。住所はどれも偽の値（environment.md §4.2）。
// テストのファイルではない（*.test.tsx でないので vitest は直接動かさない）。
import { render, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { RegistrationAddressPicker } from '../src/client/registration/RegistrationAddressPicker.js';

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
