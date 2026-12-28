// TC-093（FR-129、部品、YGO-158）: UI から独立したクライアントのモジュール（src/client/api/、ADR-0113 の D1）。
// - node の環境（jsdom なし。document・window がない）で読み込み、fetch を差し替えて、要求のメソッド・パス・本文と、
//   応答の読み分け（成功・400 validation_failed・409・429 rate_limited ほか）と画面の状態の移り変わりを確かめる。
// - モジュールのファイルが react・react-dom を import せず、document・window を参照しないこと、
//   モジュールの外の src/client のファイル（画面の部品）が fetch を直接呼ばないことを、ソースを読んで確かめる。
// 住所・メールアドレス・パスワードはどれも偽の値（environment.md §4.2）。DB・ネットワークは使わない。
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { ClientApi, FetchLike, RegistrationInput } from '../src/client/api/index.js';

const CANDIDATES = '/api/v1/addresses/candidates';
const OCCUPANCY = '/api/v1/addresses/occupancy';
const REGISTRATIONS = '/api/v1/registrations';
const ME = '/api/v1/me';

const CAND_A = '夕暮ヶ丘三丁目 4-7';
const CAND_B = '夕暮ヶ丘三丁目 12-30';
const HOME = '夕暮ヶ丘三丁目 2-5';
const FAKE_EMAIL = 'resident@example.invalid';
const FAKE_PASSWORD = 'EXAMPLE-PASSWORD-DO-NOT-USE';
const MARKER = 'EXAMPLE_MARKER_DO_NOT_USE';

interface Call {
  readonly url: string;
  readonly init: RequestInit | undefined;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function errorBody(code: string): unknown {
  return { error: { code, message: MARKER, details: {} } };
}

type Route = () => Response | Promise<Response>;

/** 経路ごとの偽の応答を返す fetch。来た要求をすべて記録する。経路にない要求は 404。 */
function fakeFetch(routes: Record<string, Route>): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchLike = (url, init) => {
    calls.push({ url, init });
    const make = Object.hasOwn(routes, url) ? routes[url] : undefined;
    return Promise.resolve(make ? make() : json(404, errorBody('not_found')));
  };
  return { fetch, calls };
}

const rejectFetch: Route = () => Promise.reject(new TypeError('偽の通信の失敗'));

async function load() {
  return import('../src/client/api/index.js');
}

async function apiWith(routes: Record<string, Route>): Promise<{ api: ClientApi; calls: Call[] }> {
  const { createClientApi } = await load();
  const f = fakeFetch(routes);
  return { api: createClientApi({ fetch: f.fetch }), calls: f.calls };
}

function headersOf(c: Call): Record<string, string> {
  return Object.fromEntries(new Headers(c.init?.headers).entries());
}

function expectGet(c: Call, path: string): void {
  expect(c.url).toBe(path);
  expect(c.init?.method).toBe('GET');
  expect(c.init?.credentials).toBe('same-origin');
  expect(c.init?.body).toBeUndefined();
  expect(headersOf(c)).toEqual({ accept: 'application/json' });
}

const VALID_INPUT: RegistrationInput = {
  address: CAND_A,
  email: FAKE_EMAIL,
  password: FAKE_PASSWORD,
  age: '27',
  month: '04',
  day: '01',
  confirmed: true,
};

describe('TC-093 UI から独立したクライアントのモジュール', () => {
  test('TC-093 document と window のない環境（jsdom なし）で読み込め、既定の fetch は呼ぶたびに globalThis.fetch を引く', async () => {
    expect(typeof (globalThis as { document?: unknown }).document).toBe('undefined');
    expect(typeof (globalThis as { window?: unknown }).window).toBe('undefined');
    const mod = await load();
    expect(typeof mod.createClientApi).toBe('function');
    expect(mod.API_PATHS).toEqual({ candidates: CANDIDATES, occupancy: OCCUPANCY, registrations: REGISTRATIONS, me: ME });
    const original = globalThis.fetch;
    const f = fakeFetch({ [ME]: () => json(200, { address: HOME }) });
    globalThis.fetch = f.fetch as typeof globalThis.fetch;
    try {
      expect(await mod.clientApi.getMeAddress()).toEqual({ kind: 'ok', value: HOME });
    } finally {
      globalThis.fetch = original;
    }
    expect(f.calls).toHaveLength(1);
  });

  test('TC-093 候補: GET・パス・要求の形と、200 の読み方（形の違う要素・重複・余分な項目を読まない）', async () => {
    const { api, calls } = await apiWith({
      [CANDIDATES]: () =>
        json(200, {
          candidates: [{ address: CAND_A, extra: MARKER }, { address: CAND_A }, { address: 5 }, null, { address: '' }, { address: CAND_B }],
          extra: MARKER,
        }),
    });
    expect(await api.getCandidates()).toEqual({ kind: 'ok', value: [CAND_A, CAND_B] });
    expect(calls).toHaveLength(1);
    expectGet(calls[0]!, CANDIDATES);
  });

  test('TC-093 入居の一覧: GET・パス と 200 の読み方（形の合う家だけ）', async () => {
    const { api, calls } = await apiWith({
      [OCCUPANCY]: () =>
        json(200, {
          houses: [
            { address: CAND_A, occupied: false, extra: MARKER },
            { address: HOME, occupied: true },
            { address: 5, occupied: true },
            { address: CAND_B, occupied: 'yes' },
          ],
        }),
    });
    expect(await api.getOccupancy()).toEqual({
      kind: 'ok',
      value: [
        { address: CAND_A, occupied: false },
        { address: HOME, occupied: true },
      ],
    });
    expect(calls).toHaveLength(1);
    expectGet(calls[0]!, OCCUPANCY);
  });

  test('TC-093 GET /me: 住所だけを読み、401・形の違い・読めない本文・通信の失敗を読み分ける', async () => {
    const ok = await apiWith({ [ME]: () => json(200, { address: HOME, nickname: MARKER, bio: MARKER }) });
    expect(await ok.api.getMeAddress()).toEqual({ kind: 'ok', value: HOME });
    expectGet(ok.calls[0]!, ME);

    const unauth = await apiWith({ [ME]: () => json(401, errorBody('unauthenticated')) });
    expect(await unauth.api.getMeAddress()).toEqual({ kind: 'http_error', status: 401, code: 'unauthenticated' });

    const wrong = await apiWith({ [ME]: () => json(200, { address: 5 }) });
    expect(await wrong.api.getMeAddress()).toEqual({ kind: 'malformed' });

    const notJson = await apiWith({ [ME]: () => new Response('<html>', { status: 200 }) });
    expect(await notJson.api.getMeAddress()).toEqual({ kind: 'malformed' });

    const down = await apiWith({ [ME]: rejectFetch });
    expect(await down.api.getMeAddress()).toEqual({ kind: 'network' });
  });

  test('TC-093 読み取りの失敗の読み分け: 429 rate_limited・ほかの状態・形の違い・通信の失敗。例外を外に出さない', async () => {
    const limited = await apiWith({
      [CANDIDATES]: () => json(429, errorBody('rate_limited')),
      [OCCUPANCY]: () => json(429, errorBody('rate_limited')),
    });
    expect(await limited.api.getCandidates()).toEqual({ kind: 'rate_limited' });
    expect(await limited.api.getOccupancy()).toEqual({ kind: 'rate_limited' });
    // 取り直さない（1 回ずつ）。
    expect(limited.calls.map((c) => c.url)).toEqual([CANDIDATES, OCCUPANCY]);

    const broken = await apiWith({
      [CANDIDATES]: () => json(200, { candidates: 'x' }),
      [OCCUPANCY]: () => json(500, { error: 'x' }),
    });
    expect(await broken.api.getCandidates()).toEqual({ kind: 'malformed' });
    expect(await broken.api.getOccupancy()).toEqual({ kind: 'http_error', status: 500, code: null });

    const down = await apiWith({ [CANDIDATES]: rejectFetch, [OCCUPANCY]: rejectFetch });
    expect(await down.api.getCandidates()).toEqual({ kind: 'network' });
    expect(await down.api.getOccupancy()).toEqual({ kind: 'network' });
  });

  test('TC-093 登録: POST・パス・要求の形と、本文が {address, email, password, age, birthday} の決まった形', async () => {
    const { api, calls } = await apiWith({ [REGISTRATIONS]: () => json(201, { status: 'accepted' }) });
    expect(await api.register(VALID_INPUT)).toEqual({ kind: 'ok', value: null });
    expect(calls).toHaveLength(1);
    const c = calls[0]!;
    expect(c.url).toBe(REGISTRATIONS);
    expect(c.init?.method).toBe('POST');
    expect(c.init?.credentials).toBe('same-origin');
    expect(headersOf(c)).toEqual({
      'content-type': 'application/json',
      accept: 'application/json',
      'x-requested-with': 'XMLHttpRequest',
    });
    expect(typeof c.init?.body).toBe('string');
    const sent = JSON.parse(c.init!.body as string) as Record<string, unknown>;
    expect(Object.keys(sent)).toEqual(['address', 'email', 'password', 'age', 'birthday']);
    expect(sent).toEqual({ address: CAND_A, email: FAKE_EMAIL, password: FAKE_PASSWORD, age: 27, birthday: '04-01' });
  });

  test('TC-093 登録の応答の読み分け: 201・400 validation_failed・400 ほかの code・409・429・500・通信の失敗', async () => {
    const cases: [Route, unknown][] = [
      [() => json(201, { status: 'accepted', address: MARKER }), { kind: 'ok', value: null }],
      [() => json(200, { status: 'accepted' }), { kind: 'http_error', status: 200, code: null }],
      [() => json(400, errorBody('validation_failed')), { kind: 'validation_failed' }],
      [() => json(400, errorBody('body_too_long')), { kind: 'http_error', status: 400, code: 'body_too_long' }],
      [() => new Response('not json', { status: 400 }), { kind: 'http_error', status: 400, code: null }],
      [() => json(409, errorBody('conflict')), { kind: 'conflict' }],
      [() => json(429, errorBody('rate_limited')), { kind: 'rate_limited' }],
      [() => json(500, errorBody('internal')), { kind: 'http_error', status: 500, code: 'internal' }],
      [rejectFetch, { kind: 'network' }],
    ];
    for (const [route, expected] of cases) {
      const { api, calls } = await apiWith({ [REGISTRATIONS]: route });
      expect(await api.register(VALID_INPUT)).toEqual(expected);
      expect(calls).toHaveLength(1);
    }
  });

  test('TC-093 登録の入力の検査: 落ちる入力では fetch を呼ばずに invalid_input を返し、送れるかの判断と同じ', async () => {
    const { validateRegistrationInput, canSendRegistration, readAge } = await load();
    expect(readAge('0')).toBe(0);
    expect(readAge('999')).toBe(999);
    for (const bad of ['', '-1', '1000', '1.5', 'a', ' 1']) expect(readAge(bad), bad).toBeNull();

    const bads: [Partial<RegistrationInput>, string][] = [
      [{ address: null }, 'address'],
      [{ email: '' }, 'email'],
      [{ password: '' }, 'password'],
      [{ age: '' }, 'age'],
      [{ age: '1000' }, 'age'],
      [{ month: '' }, 'birthday'],
      [{ day: '' }, 'birthday'],
      [{ confirmed: false }, 'confirmed'],
    ];
    for (const [over, field] of bads) {
      const input = { ...VALID_INPUT, ...over };
      const { api, calls } = await apiWith({ [REGISTRATIONS]: () => json(201, { status: 'accepted' }) });
      const r = await api.register(input);
      expect(r.kind, field).toBe('invalid_input');
      expect(r.kind === 'invalid_input' ? r.fields : []).toContain(field);
      expect(calls, field).toHaveLength(0);
      expect(validateRegistrationInput(input).ok, field).toBe(false);
      expect(canSendRegistration(input, false), field).toBe(false);
    }
    expect(canSendRegistration(VALID_INPUT, false)).toBe(true);
    // 送っている途中は送れない。
    expect(canSendRegistration(VALID_INPUT, true)).toBe(false);
  });

  test('TC-093 登録の結果からの状態の移り変わり: 201 は受付、409 は選択を外して取り直す、ほかは選択を残して取り直さない', async () => {
    const { registrationTransitionOf } = await load();
    expect(registrationTransitionOf({ kind: 'ok', value: null })).toEqual({
      outcome: 'accepted',
      clearSelection: false,
      reload: false,
    });
    expect(registrationTransitionOf({ kind: 'conflict' })).toEqual({ outcome: 'conflict', clearSelection: true, reload: true });
    const others = [
      { kind: 'validation_failed' },
      { kind: 'rate_limited' },
      { kind: 'http_error', status: 500, code: null },
      { kind: 'malformed' },
      { kind: 'network' },
      { kind: 'invalid_input', fields: ['age'] },
    ] as const;
    for (const r of others) {
      expect(registrationTransitionOf(r), r.kind).toEqual({ outcome: 'error', clearSelection: false, reload: false });
    }
  });

  test('TC-093 地図の画面の状態: me と occupancy を 1 回ずつ呼び、me が読めなければ error、occupancy の失敗は層なし', async () => {
    const ok = await apiWith({
      [ME]: () => json(200, { address: HOME }),
      [OCCUPANCY]: () => json(200, { houses: [{ address: HOME, occupied: true }] }),
    });
    expect(await ok.api.loadMapScreen()).toEqual({
      kind: 'ready',
      home: HOME,
      houses: [{ address: HOME, occupied: true }],
    });
    expect(ok.calls.map((c) => c.url).sort()).toEqual([ME, OCCUPANCY].sort());

    const noLayer = await apiWith({
      [ME]: () => json(200, { address: HOME }),
      [OCCUPANCY]: () => json(429, errorBody('rate_limited')),
    });
    expect(await noLayer.api.loadMapScreen()).toEqual({ kind: 'ready', home: HOME, houses: [] });
    expect(noLayer.calls).toHaveLength(2);

    for (const me of [() => json(401, errorBody('unauthenticated')), () => json(200, {}), rejectFetch]) {
      const bad = await apiWith({ [ME]: me, [OCCUPANCY]: () => json(200, { houses: [] }) });
      expect(await bad.api.loadMapScreen()).toEqual({ kind: 'error' });
      expect(bad.calls).toHaveLength(2);
    }
  });

  test('TC-093 住所の選択の状態: candidates と occupancy を 1 回ずつ呼び、候補の失敗は null、入居の失敗は空', async () => {
    const ok = await apiWith({
      [CANDIDATES]: () => json(200, { candidates: [{ address: CAND_A }] }),
      [OCCUPANCY]: () => json(200, { houses: [{ address: CAND_A, occupied: false }] }),
    });
    expect(await ok.api.loadAddressPicker()).toEqual({
      kind: 'ready',
      candidates: [CAND_A],
      houses: [{ address: CAND_A, occupied: false }],
    });
    expect(ok.calls.map((c) => c.url).sort()).toEqual([CANDIDATES, OCCUPANCY].sort());

    const fail = await apiWith({
      [CANDIDATES]: () => json(429, errorBody('rate_limited')),
      [OCCUPANCY]: rejectFetch,
    });
    expect(await fail.api.loadAddressPicker()).toEqual({ kind: 'ready', candidates: null, houses: [] });
    expect(fail.calls).toHaveLength(2);
  });
});

// ---- 静的な確かめ ----

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...filesUnder(p));
    else out.push(relative('.', p).split(sep).join('/'));
  }
  return out;
}

/** 注意書き（`/* … *\/` と、行の頭か空白のあとの `//` から行の終わりまで）を除く。 */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

const MODULE_DIR = 'src/client/api';

describe('TC-093 モジュールと画面の部品のソース', () => {
  test('TC-093 モジュールのファイルは .ts だけで、react・react-dom を import せず、document・window を参照しない', () => {
    const files = filesUnder(MODULE_DIR);
    expect(files.length).toBeGreaterThan(0);
    expect(files).toContain(`${MODULE_DIR}/index.ts`);
    for (const f of files) {
      expect(f.endsWith('.ts') && !f.endsWith('.d.ts'), f).toBe(true);
      const code = stripComments(readFileSync(f, 'utf8'));
      expect(code, f).not.toMatch(/from\s+['"]react(-dom)?(\/[^'"]*)?['"]/);
      expect(code, f).not.toMatch(/import\s*\(\s*['"]react(-dom)?/);
      expect(code, f).not.toMatch(/require\s*\(\s*['"]react/);
      expect(code, f).not.toMatch(/(?<![\w$.])(document|window)(?![\w$])/);
      // 画面の部品のディレクトリを import しない。
      expect(code, f).not.toMatch(/from\s+['"]\.\.\/(map|registration|profile)\//);
    }
  });

  test('TC-093 モジュールの外の src/client のファイル（画面の部品）は fetch を直接呼ばない', () => {
    const files = filesUnder('src/client').filter((f) => /\.(ts|tsx)$/.test(f) && !f.startsWith(`${MODULE_DIR}/`));
    expect(files).toContain('src/client/map/ResidentMapScreen.tsx');
    expect(files).toContain('src/client/registration/RegistrationScreen.tsx');
    expect(files).toContain('src/client/registration/RegistrationAddressPicker.tsx');
    for (const f of files) {
      const code = stripComments(readFileSync(f, 'utf8'));
      expect(code, f).not.toMatch(/(?<![\w$])fetch\s*\(/);
      expect(code, f).not.toMatch(/globalThis\s*\.\s*fetch|window\s*\.\s*fetch|XMLHttpRequest/);
    }
  });
});
