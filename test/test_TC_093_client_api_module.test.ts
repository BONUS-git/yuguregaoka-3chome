// TC-093（FR-129、ADR-0113、YGO-158）: UI から独立したクライアントのモジュール（src/client/api/）。
// server の project（node の環境・jsdom なし）で動かし、モジュールが jsdom なしで読み込めることも確かめる。
// fetch を差し替えて、要求のメソッド・パス・本文と、応答の読み分け（成功・400 validation_failed・409・429 rate_limited）と、
// 画面の状態の移り変わり（登録の結果から次の状態・地図の画面の loading/error/ready）を確かめ、
// ソースを読んで、モジュールが react・react-dom を import せず、文書・窓の大域を参照しないこと、画面の部品が fetch を直接呼ばないことを確かめる。
// 値はどれも偽の値（environment.md §4.2）。
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API_PATHS,
  canSendRegistration,
  clientApi,
  createClientApi,
  loadMapScreen,
  MAP_SCREEN_INITIAL,
  mapScreenStateOf,
  registrationTransitionOf,
} from '../src/client/api/index.js';
import type { FetchLike, RegistrationInput } from '../src/client/api/index.js';

const ADDRESS = '夕暮ヶ丘三丁目 4-7';
const OTHER = '夕暮ヶ丘三丁目 1-1';
const FAKE_EMAIL = 'tc093-resident@example.test';
const FAKE_PASSWORD = 'fake-password-for-tests-only';
const MARKER = 'EXAMPLE_MARKER_DO_NOT_USE';

interface Recorded {
  readonly url: string;
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly credentials: string | undefined;
  readonly body: string | null;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function errorBody(code: string): unknown {
  return { error: { code, message: MARKER, details: { marker: MARKER } } };
}

function fakeFetch(respond: (url: string) => Response | Promise<Response>): { fetch: FetchLike; calls: Recorded[] } {
  const calls: Recorded[] = [];
  const fetch: FetchLike = (input, init) => {
    calls.push({
      url: input,
      method: (init?.method ?? 'GET').toUpperCase(),
      headers: { ...(init?.headers as Record<string, string> | undefined) },
      credentials: init?.credentials,
      body: typeof init?.body === 'string' ? init.body : null,
    });
    return Promise.resolve().then(() => respond(input));
  };
  return { fetch, calls };
}

const INPUT: RegistrationInput = {
  address: ADDRESS,
  email: FAKE_EMAIL,
  password: FAKE_PASSWORD,
  age: '30',
  month: '04',
  day: '01',
  confirmed: true,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('TC-093 候補（GET /api/v1/addresses/candidates）', () => {
  it('TC-093 要求は GET・決まったパス・same-origin・Accept: application/json で、本文を持たない', async () => {
    const { fetch, calls } = fakeFetch(() => json(200, { candidates: [] }));
    await createClientApi({ fetch }).getCandidates();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      url: '/api/v1/addresses/candidates',
      method: 'GET',
      credentials: 'same-origin',
      body: null,
    });
    expect(calls[0]!.headers).toEqual({ Accept: 'application/json' });
  });

  it('TC-093 200 は住所だけを読み、重複・形の違う要素・余分な項目を読まない', async () => {
    const { fetch } = fakeFetch(() =>
      json(200, {
        candidates: [{ address: ADDRESS, extra: MARKER }, { address: ADDRESS }, { address: 5 }, null, { address: OTHER }],
        marker: MARKER,
      }),
    );
    const r = await createClientApi({ fetch }).getCandidates();
    expect(r).toEqual({ kind: 'ok', value: [ADDRESS, OTHER] });
  });

  it('TC-093 200 で全体の形が違えば malformed', async () => {
    const { fetch } = fakeFetch(() => json(200, { candidates: 'x' }));
    expect(await createClientApi({ fetch }).getCandidates()).toEqual({ kind: 'malformed' });
  });

  it('TC-093 429 は rate_limited', async () => {
    const { fetch } = fakeFetch(() => json(429, errorBody('rate_limited')));
    expect(await createClientApi({ fetch }).getCandidates()).toEqual({ kind: 'rate_limited' });
  });

  it('TC-093 通信の失敗は network で、例外を外に出さない', async () => {
    const { fetch } = fakeFetch(() => Promise.reject(new TypeError('偽の通信の失敗')));
    expect(await createClientApi({ fetch }).getCandidates()).toEqual({ kind: 'network' });
  });
});

describe('TC-093 入居の一覧（GET /api/v1/addresses/occupancy）', () => {
  it('TC-093 200 は形の合う家だけを素の形で読む', async () => {
    const { fetch, calls } = fakeFetch(() =>
      json(200, {
        houses: [
          { address: ADDRESS, occupied: false, marker: MARKER },
          { address: OTHER, occupied: true },
          { address: 5, occupied: true },
          { address: OTHER, occupied: 'yes' },
        ],
      }),
    );
    const r = await createClientApi({ fetch }).getOccupancy();
    expect(calls[0]).toMatchObject({ url: '/api/v1/addresses/occupancy', method: 'GET' });
    expect(r).toEqual({
      kind: 'ok',
      value: [
        { address: ADDRESS, occupied: false },
        { address: OTHER, occupied: true },
      ],
    });
  });

  it('TC-093 429 は rate_limited', async () => {
    const { fetch } = fakeFetch(() => json(429, errorBody('rate_limited')));
    expect(await createClientApi({ fetch }).getOccupancy()).toEqual({ kind: 'rate_limited' });
  });
});

describe('TC-093 自分（GET /api/v1/me）', () => {
  it('TC-093 200 は住所だけを読む', async () => {
    const { fetch, calls } = fakeFetch(() => json(200, { address: ADDRESS, nickname: '偽の住民', bio: MARKER }));
    const r = await createClientApi({ fetch }).getMe();
    expect(calls[0]).toMatchObject({ url: '/api/v1/me', method: 'GET', credentials: 'same-origin' });
    expect(r).toEqual({ kind: 'ok', value: { address: ADDRESS } });
  });

  it('TC-093 401 は http_error で、error.code だけを読む', async () => {
    const { fetch } = fakeFetch(() => json(401, errorBody('unauthorized')));
    const r = await createClientApi({ fetch }).getMe();
    expect(r).toEqual({ kind: 'http_error', status: 401, code: 'unauthorized' });
    expect(JSON.stringify(r)).not.toContain(MARKER);
  });
});

describe('TC-093 登録（POST /api/v1/registrations）', () => {
  it('TC-093 要求は POST・決まったパス・JSON の本文（年齢は数、誕生日は MM-DD）', async () => {
    const { fetch, calls } = fakeFetch(() => json(201, { marker: MARKER }));
    const r = await createClientApi({ fetch }).register(INPUT);
    expect(r).toEqual({ kind: 'ok', value: null });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: '/api/v1/registrations', method: 'POST', credentials: 'same-origin' });
    expect(calls[0]!.headers).toEqual({ 'Content-Type': 'application/json', Accept: 'application/json' });
    expect(JSON.parse(calls[0]!.body ?? 'null')).toEqual({
      address: ADDRESS,
      email: FAKE_EMAIL,
      password: FAKE_PASSWORD,
      age: 30,
      birthday: '04-01',
    });
  });

  it('TC-093 応答の読み分け: 201 は ok・400 validation_failed・409 conflict・429 rate_limited・ほかは http_error', async () => {
    const cases: Array<[Response, unknown]> = [
      [json(201, {}), { kind: 'ok', value: null }],
      [json(400, errorBody('validation_failed')), { kind: 'validation_failed' }],
      [json(409, errorBody('address_unavailable')), { kind: 'conflict' }],
      [json(429, errorBody('rate_limited')), { kind: 'rate_limited' }],
      [json(400, errorBody('body_too_long')), { kind: 'http_error', status: 400, code: 'body_too_long' }],
      [json(200, {}), { kind: 'http_error', status: 200, code: null }],
      [new Response('not json', { status: 500 }), { kind: 'http_error', status: 500, code: null }],
    ];
    for (const [res, expected] of cases) {
      const { fetch } = fakeFetch(() => res);
      expect(await createClientApi({ fetch }).register(INPUT)).toEqual(expected);
    }
  });

  it('TC-093 入力が足りなければ送らずに invalid_input（fetch を呼ばない）', async () => {
    const { fetch, calls } = fakeFetch(() => json(201, {}));
    const api = createClientApi({ fetch });
    const r = await api.register({ ...INPUT, address: null, email: '', age: '1000', day: '', confirmed: false });
    expect(r).toEqual({ kind: 'invalid_input', fields: ['address', 'email', 'age', 'birthday', 'confirmed'] });
    expect(await api.register({ ...INPUT, password: '' })).toEqual({ kind: 'invalid_input', fields: ['password'] });
    expect(calls).toHaveLength(0);
  });
});

describe('TC-093 画面の状態の移り変わり（FR-129）', () => {
  it('TC-093 登録: 201 は accepted、409 は選択を外して取り直す conflict、ほかの失敗は選択を残して取り直さない error', async () => {
    const cases: Array<[Response | null, unknown]> = [
      [json(201, {}), { status: 'accepted', clearSelection: false, reloadAddresses: false }],
      [json(409, errorBody('address_unavailable')), { status: 'conflict', clearSelection: true, reloadAddresses: true }],
      [json(400, errorBody('validation_failed')), { status: 'error', clearSelection: false, reloadAddresses: false }],
      [json(429, errorBody('rate_limited')), { status: 'error', clearSelection: false, reloadAddresses: false }],
      [json(500, {}), { status: 'error', clearSelection: false, reloadAddresses: false }],
      [null, { status: 'error', clearSelection: false, reloadAddresses: false }],
    ];
    for (const [res, expected] of cases) {
      const { fetch } = fakeFetch(() => (res === null ? Promise.reject(new TypeError('偽の通信の失敗')) : res));
      expect(registrationTransitionOf(await createClientApi({ fetch }).register(INPUT))).toEqual(expected);
    }
  });

  it('TC-093 登録: 送れるのは、送っている途中・送り終えたでなく、入力の検査を通るときだけ', () => {
    expect(canSendRegistration('idle', INPUT)).toBe(true);
    expect(canSendRegistration('conflict', INPUT)).toBe(true);
    expect(canSendRegistration('error', INPUT)).toBe(true);
    expect(canSendRegistration('sending', INPUT)).toBe(false);
    expect(canSendRegistration('accepted', INPUT)).toBe(false);
    expect(canSendRegistration('idle', { ...INPUT, confirmed: false })).toBe(false);
    expect(canSendRegistration('conflict', { ...INPUT, address: null })).toBe(false);
  });

  it('TC-093 地図: loading から、me が 200 なら ready（入居の層を持つ）、200 でない・通信の失敗なら error', async () => {
    expect(MAP_SCREEN_INITIAL).toEqual({ kind: 'loading' });
    const houses = [{ address: OTHER }];
    const signal = new AbortController().signal;
    const run = async (me: () => Response | Promise<Response>, load: () => Promise<readonly { address: string }[]>) => {
      const { fetch } = fakeFetch(me);
      return loadMapScreen(createClientApi({ fetch }).getMe, load, signal);
    };
    expect(await run(() => json(200, { address: ADDRESS }), () => Promise.resolve(houses))).toEqual({
      kind: 'ready',
      home: ADDRESS,
      houses,
    });
    expect(await run(() => json(200, { address: ADDRESS }), () => Promise.reject(new Error('偽の失敗')))).toEqual({
      kind: 'ready',
      home: ADDRESS,
      houses: [],
    });
    expect(await run(() => json(401, errorBody('unauthorized')), () => Promise.resolve(houses))).toEqual({
      kind: 'error',
    });
    expect(await run(() => json(200, { nickname: MARKER }), () => Promise.resolve(houses))).toEqual({
      kind: 'error',
    });
    expect(await run(() => Promise.reject(new TypeError('偽の通信の失敗')), () => Promise.resolve(houses))).toEqual({
      kind: 'error',
    });
    expect(mapScreenStateOf({ kind: 'rate_limited' }, houses)).toEqual({ kind: 'error' });
  });
});

describe('TC-093 既定の fetch', () => {
  it('TC-093 既定の clientApi は呼ぶたびに globalThis.fetch を引く（作ったあとの差し替えが効く）', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(json(429, {})));
    expect(await clientApi.getOccupancy()).toEqual({ kind: 'rate_limited' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toBe(API_PATHS.occupancy);
  });
});

// ---- ソースの静的な確かめ ----

const ROOT = resolve(process.cwd());
const CLIENT = join(ROOT, 'src', 'client');
const API_DIR = join(CLIENT, 'api');

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

/** 行と塊のコメントを除く（文字列の中の // は M1 のソースにないので、簡単な除き方にする）。 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const codeFiles = (dir: string) => walk(dir).filter((p) => /\.(ts|tsx)$/.test(p));

describe('TC-093 モジュールと画面の部品のソース', () => {
  it('TC-093 モジュールは .ts だけで、react・react-dom を import せず、document・window を参照しない', () => {
    const all = walk(API_DIR);
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((p) => p.endsWith('.tsx')).map((p) => relative(ROOT, p))).toEqual([]);
    for (const p of codeFiles(API_DIR)) {
      const src = readFileSync(p, 'utf8');
      const code = stripComments(src);
      const name = relative(ROOT, p);
      expect(code, name).not.toMatch(/from\s+['"]react(-dom)?(\/[^'"]*)?['"]/);
      expect(code, name).not.toMatch(/(import|require)\s*\(\s*['"]react(-dom)?(\/[^'"]*)?['"]\s*\)/);
      expect(code, name).not.toMatch(/\bdocument\b/);
      expect(code, name).not.toMatch(/\bwindow\b/);
    }
  });

  it('TC-093 画面の部品（src/client/ の api/ の外）は fetch を直接呼ばない', () => {
    const outside = codeFiles(CLIENT).filter((p) => !p.startsWith(API_DIR + '/') && !p.startsWith(API_DIR + '\\'));
    expect(outside.some((p) => p.endsWith('.tsx'))).toBe(true);
    for (const p of outside) {
      const code = stripComments(readFileSync(p, 'utf8'));
      expect(code, relative(ROOT, p)).not.toMatch(/\bfetch\b/);
    }
  });
});
