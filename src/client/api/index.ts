// UI から独立したクライアントのモジュール（FR-129、ADR-0113 の D1・ADR-0115、YGO-158）。
// API の呼び出し（要求の組み立て）・入力の検査・応答とエラーの読み分け・画面の状態の移り変わりを、画面の部品（React）から分けて置く。
// - このディレクトリのファイルは react・react-dom を import せず、document・window を参照しない。ブラウザの外
//   （MVP の後の WebView のアプリ）からも同じモジュールを使える。
// - fetch は createClientApi({ fetch }) で差し替えられる。既定の clientApi は呼ぶたびに globalThis.fetch を引く。
// - 画面の部品は fetch を直接呼ばず、ここの関数を通す。
// - 契約の版は API_CONTRACT_VERSION（contract.ts）で、`.ai/api.md` の版と同じ（FR-131、YGO-159、TC-096）。
import { readCandidates, readOccupancy } from './addresses.js';
import type { OccupancyHouse } from './addresses.js';
import { addressPickerStateOf } from './address-picker.js';
import type { AddressPickerState } from './address-picker.js';
import { defaultFetch, getJson, postJson } from './http.js';
import type { ApiResult, FetchLike } from './http.js';
import { mapScreenStateOf } from './map-screen.js';
import type { MapScreenState } from './map-screen.js';
import { readMeAddress } from './me.js';
import { API_PATHS } from './paths.js';
import { validateRegistrationInput } from './registrations.js';
import type { RegistrationInput } from './registrations.js';

export interface ClientApiOptions {
  /** 差し替える fetch。既定は globalThis.fetch。 */
  readonly fetch?: FetchLike;
}

export interface ClientApi {
  /** GET /api/v1/addresses/candidates を 1 回呼ぶ。 */
  getCandidates(signal?: AbortSignal): Promise<ApiResult<string[]>>;
  /** GET /api/v1/addresses/occupancy を 1 回呼ぶ。 */
  getOccupancy(signal?: AbortSignal): Promise<ApiResult<OccupancyHouse[]>>;
  /** GET /api/v1/me を 1 回呼び、自分の住所を読む。 */
  getMeAddress(signal?: AbortSignal): Promise<ApiResult<string>>;
  /** 入力を確かめ、通れば POST /api/v1/registrations を 1 回送る。落ちたら fetch を呼ばずに invalid_input。 */
  register(input: RegistrationInput, signal?: AbortSignal): Promise<ApiResult<null>>;
  /** 登録の画面の住所の選択: candidates と occupancy を 1 回ずつ呼んで状態を決める。 */
  loadAddressPicker(signal?: AbortSignal): Promise<AddressPickerState>;
  /** 入居のあとの地図の画面: me と occupancy を 1 回ずつ呼んで状態を決める。 */
  loadMapScreen(signal?: AbortSignal): Promise<MapScreenState>;
}

export function createClientApi(options: ClientApiOptions = {}): ClientApi {
  const fetch = options.fetch ?? defaultFetch;
  const api: ClientApi = {
    getCandidates: (signal) => getJson(API_PATHS.candidates, readCandidates, { fetch, signal }),
    getOccupancy: (signal) => getJson(API_PATHS.occupancy, readOccupancy, { fetch, signal }),
    getMeAddress: (signal) => getJson(API_PATHS.me, readMeAddress, { fetch, signal }),
    register: async (input, signal) => {
      const v = validateRegistrationInput(input);
      if (!v.ok) return { kind: 'invalid_input', fields: v.fields };
      return postJson(API_PATHS.registrations, v.body, 201, { fetch, signal });
    },
    loadAddressPicker: async (signal) => {
      const [c, o] = await Promise.all([api.getCandidates(signal), api.getOccupancy(signal)]);
      return addressPickerStateOf(c, o);
    },
    loadMapScreen: async (signal) => {
      const [m, o] = await Promise.all([api.getMeAddress(signal), api.getOccupancy(signal)]);
      return mapScreenStateOf(m, o);
    },
  };
  return api;
}

/** 画面の部品が使う既定のモジュール。 */
export const clientApi: ClientApi = createClientApi();

export { API_CONTRACT_VERSION, API_PREFIX } from './contract.js';
export { API_PATHS } from './paths.js';
export { readCandidates, readOccupancy } from './addresses.js';
export type { OccupancyHouse } from './addresses.js';
export { readMeAddress } from './me.js';
export { defaultFetch, failureOf, getJson, postJson } from './http.js';
export type { ApiFailure, ApiResult, FetchLike, RequestOptions } from './http.js';
export { addressPickerStateOf } from './address-picker.js';
export type { AddressPickerState } from './address-picker.js';
export { mapScreenStateOf } from './map-screen.js';
export type { MapScreenState } from './map-screen.js';
export {
  canSendRegistration,
  readAge,
  registrationTransitionOf,
  validateRegistrationInput,
} from './registrations.js';
export type {
  RegistrationBody,
  RegistrationField,
  RegistrationInput,
  RegistrationOutcome,
  RegistrationTransition,
  RegistrationValidation,
} from './registrations.js';
