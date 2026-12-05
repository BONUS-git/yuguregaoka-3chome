// UI から独立したクライアントのモジュールの入口（FR-129 の TC-093、ADR-0113、YGO-158）。
// 画面の部品は fetch を直接呼ばず、ここの clientApi（または createClientApi で fetch を差し替えたもの）を使う。
// 画面の状態の移り変わり（登録の結果から次の状態を決めること・地図の画面の loading/error/ready）も、ここ
// （registrations.ts・map-screen.ts）で決め、画面の部品はその状態を置いて描くだけにする。
import { readCandidates, readOccupancy } from './addresses.js';
import type { OccupancyHouse } from './addresses.js';
import { defaultFetch, getJson, postJson } from './http.js';
import type { ApiResult, FetchLike, RequestOptions } from './http.js';
import { readMeAddress } from './me.js';
import { validateRegistrationInput } from './registrations.js';
import type { RegistrationInput } from './registrations.js';
import { API_PATHS } from './paths.js';

export { API_PATHS } from './paths.js';
export { readCandidates, readOccupancy } from './addresses.js';
export type { OccupancyHouse } from './addresses.js';
export { readMeAddress } from './me.js';
export {
  canSendRegistration,
  readAge,
  registrationOutcomeOf,
  registrationTransitionOf,
  validateRegistrationInput,
} from './registrations.js';
export type {
  InvalidField,
  RegistrationBody,
  RegistrationInput,
  RegistrationOutcome,
  RegistrationStatus,
  RegistrationTransition,
} from './registrations.js';
export { loadMapScreen, mapScreenStateOf, MAP_SCREEN_INITIAL } from './map-screen.js';
export type { MapScreenState } from './map-screen.js';
export type { ApiResult, FetchLike, RequestOptions } from './http.js';

export interface ClientApi {
  /** 候補の住所（GET /api/v1/addresses/candidates）。 */
  getCandidates(opts?: RequestOptions): Promise<ApiResult<string[]>>;
  /** 入居の一覧（GET /api/v1/addresses/occupancy）。 */
  getOccupancy(opts?: RequestOptions): Promise<ApiResult<OccupancyHouse[]>>;
  /** 自分の住所（GET /api/v1/me）。 */
  getMe(opts?: RequestOptions): Promise<ApiResult<{ address: string }>>;
  /** 登録（POST /api/v1/registrations）。入力が足りなければ送らずに invalid_input。成功は 201。 */
  register(input: RegistrationInput, opts?: RequestOptions): Promise<ApiResult<null>>;
}

export function createClientApi(deps: { readonly fetch?: FetchLike } = {}): ClientApi {
  const f = deps.fetch ?? defaultFetch;
  return {
    getCandidates: (opts) => getJson(f, API_PATHS.candidates, readCandidates, opts),
    getOccupancy: (opts) => getJson(f, API_PATHS.occupancy, readOccupancy, opts),
    getMe: (opts) =>
      getJson(
        f,
        API_PATHS.me,
        (body) => {
          const address = readMeAddress(body);
          return address === null ? null : { address };
        },
        opts,
      ),
    register: (input, opts) => {
      const v = validateRegistrationInput(input);
      if (!v.ok) return Promise.resolve({ kind: 'invalid_input', fields: v.fields });
      return postJson(f, API_PATHS.registrations, v.body, 201, opts);
    },
  };
}

/** 既定のモジュール（呼ぶたびに globalThis.fetch を引く）。 */
export const clientApi: ClientApi = createClientApi();
