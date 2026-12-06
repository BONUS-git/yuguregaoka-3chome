// TC-096（FR-131、部品、YGO-159）: API の契約の版と、クライアントのモジュールが契約に沿うこと（ADR-0113 の D1）。
// - `.ai/api.md` を読み、冒頭の `- 契約の版:` の行がちょうど 1 つで、主版が経路の `/api/v1` の `v1` と同じことと、
//   モジュールの API_CONTRACT_VERSION・API_PREFIX が同じ値であることを確かめる。
// - fetch を差し替えてモジュールの関数をすべて呼び、記録した要求のメソッドとパスが §7 の表の経路の行にあり、
//   本文のキーがその行の「本文の項目:」の外にないことを確かめる。
// 住所・メールアドレス・パスワードはどれも偽の値（environment.md §4.2）。DB・ネットワークは使わない。
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { FetchLike, RegistrationInput } from '../src/client/api/index.js';

// テストはレポジトリの根から動かす（TC-093 と同じ）。
const API_MD = readFileSync('.ai/api.md', 'utf8');

const FAKE_ADDRESS = '夕暮ヶ丘三丁目 4-7';
const FAKE_HOME = '夕暮ヶ丘三丁目 2-5';
const FAKE_EMAIL = 'resident@example.invalid';
const FAKE_PASSWORD = 'EXAMPLE-PASSWORD-DO-NOT-USE';

interface Route {
  readonly method: string;
  readonly path: string;
  /** 「本文の項目:」の名前。行になければ null。 */
  readonly bodyFields: readonly string[] | null;
}

/** 冒頭の `- 契約の版: \`x.y.z\`` の行の値をすべて返す。 */
function contractVersions(md: string): string[] {
  return [...md.matchAll(/^- 契約の版: `([^`]*)`\s*$/gm)].map((m) => m[1]!);
}

/** §7 の節（`## §7` から次の `## ` まで）の本文。 */
function section7(md: string): string {
  const start = md.search(/^## §7 /m);
  if (start < 0) throw new Error('api.md に §7 がない');
  const rest = md.slice(start + 1);
  const end = rest.search(/^## /m);
  return end < 0 ? rest : rest.slice(0, end);
}

/** 表の行の要約の「本文の項目:」の名前を読む。 */
function bodyFieldsOf(summary: string): string[] | null {
  const m = /本文の項目: ([^。]*)。/.exec(summary);
  if (!m) return null;
  return [...m[1]!.matchAll(/`([^`]+)`/g)].map((f) => f[1]!);
}

/** §7 の表の経路の行（`| \`GET\` | \`/api/…\` | 要約 | …`）を読む。 */
function routesOf(md: string): Route[] {
  const routes: Route[] = [];
  for (const line of section7(md).split('\n')) {
    const m = /^\| `(GET|POST|PUT|PATCH|DELETE)` \| `([^`]+)` \| (.*)$/.exec(line);
    if (!m) continue;
    routes.push({ method: m[1]!, path: m[2]!, bodyFields: bodyFieldsOf(m[3]!) });
  }
  return routes;
}

/** パスの `{x}` を 1 つの区切りに当たる形にして比べる。 */
function pathMatches(pattern: string, path: string): boolean {
  const re = pattern
    .split(/\{[^}]+\}/)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]+');
  return new RegExp(`^${re}$`).test(path);
}

function findRoute(routes: readonly Route[], method: string, path: string): Route | undefined {
  return routes.find((r) => r.method === method && pathMatches(r.path, path));
}

interface Call {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** 経路ごとの偽の応答を返す fetch（TC-093 と同じ形）。来た要求をすべて記録する。 */
function fakeFetch(paths: { candidates: string; occupancy: string; registrations: string; me: string }) {
  const calls: Call[] = [];
  const fetch: FetchLike = (url, init) => {
    const raw = init?.body;
    calls.push({ method: init?.method ?? 'GET', url, body: typeof raw === 'string' ? (JSON.parse(raw) as unknown) : undefined });
    if (url === paths.candidates) return Promise.resolve(json(200, { candidates: [{ address: FAKE_ADDRESS }] }));
    if (url === paths.occupancy) return Promise.resolve(json(200, { houses: [{ address: FAKE_HOME, occupied: true }] }));
    if (url === paths.me) return Promise.resolve(json(200, { address: FAKE_HOME }));
    if (url === paths.registrations) return Promise.resolve(json(201, { status: 'accepted' }));
    return Promise.resolve(json(404, { error: { code: 'not_found' } }));
  };
  return { fetch, calls };
}

const VALID_INPUT: RegistrationInput = {
  address: FAKE_ADDRESS,
  email: FAKE_EMAIL,
  password: FAKE_PASSWORD,
  age: '27',
  month: '04',
  day: '01',
  confirmed: true,
};

describe('TC-096 API の契約の版とクライアントのモジュール', () => {
  test('TC-096 api.md に契約の版がちょうど 1 つあり、主版が 1 で、§7 の経路はどれも /api/v1/ で始まる', () => {
    const versions = contractVersions(API_MD);
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatch(/^[0-9]+\.[0-9]+\.[0-9]+$/);
    expect(versions[0]!.split('.')[0]).toBe('1');
    const routes = routesOf(API_MD);
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) expect(r.path.startsWith('/api/v1/')).toBe(true);
  });

  test('TC-096 モジュールの版と接頭辞が api.md と同じで、API_PATHS はどれも接頭辞で始まる', async () => {
    const mod = await import('../src/client/api/index.js');
    const [version] = contractVersions(API_MD);
    expect(mod.API_CONTRACT_VERSION).toBe(version);
    const major = version!.split('.')[0];
    expect(mod.API_PREFIX).toBe(`/api/v${major}`);
    for (const p of Object.values(mod.API_PATHS)) expect(p.startsWith(`${mod.API_PREFIX}/`)).toBe(true);
  });

  test('TC-096 モジュールが呼ぶ経路のメソッドとパスが §7 にあり、本文の項目が §7 のその行の項目の外にない', async () => {
    const mod = await import('../src/client/api/index.js');
    const routes = routesOf(API_MD);
    const f = fakeFetch(mod.API_PATHS);
    const api = mod.createClientApi({ fetch: f.fetch });

    expect((await api.getCandidates()).kind).toBe('ok');
    expect((await api.getOccupancy()).kind).toBe('ok');
    expect((await api.getMeAddress()).kind).toBe('ok');
    expect((await api.register(VALID_INPUT)).kind).toBe('ok');
    expect((await api.loadAddressPicker()).kind).toBe('ready');
    expect((await api.loadMapScreen()).kind).toBe('ready');

    expect(f.calls.length).toBeGreaterThanOrEqual(8);
    for (const c of f.calls) {
      expect(c.url).not.toContain('?');
      const route = findRoute(routes, c.method, c.url);
      expect(route, `${c.method} ${c.url} が api.md §7 にない`).toBeDefined();
      if (c.body !== undefined) {
        expect(route!.bodyFields, `${c.method} ${c.url} の行に「本文の項目:」がない`).not.toBeNull();
        expect(typeof c.body).toBe('object');
        for (const key of Object.keys(c.body as object)) expect(route!.bodyFields).toContain(key);
      }
    }
    const called = new Set(f.calls.map((c) => c.url));
    for (const p of Object.values(mod.API_PATHS)) expect(called.has(p)).toBe(true);
    const reg = f.calls.find((c) => c.url === mod.API_PATHS.registrations);
    expect(reg?.method).toBe('POST');
    expect(reg?.body).toEqual({ address: FAKE_ADDRESS, email: FAKE_EMAIL, password: FAKE_PASSWORD, age: 27, birthday: '04-01' });
  });

  test('TC-096 読み方が働く: §7 にない経路・メソッドは当たらず、登録の行の項目に nickname はない', () => {
    const routes = routesOf(API_MD);
    expect(findRoute(routes, 'GET', '/api/v1/example-not-in-contract')).toBeUndefined();
    expect(findRoute(routes, 'DELETE', '/api/v1/registrations')).toBeUndefined();
    expect(findRoute(routes, 'GET', '/api/v2/me')).toBeUndefined();
    expect(findRoute(routes, 'GET', '/api/v1/profiles/example/extra')).toBeUndefined();
    expect(findRoute(routes, 'GET', '/api/v1/profiles/example')).toBeDefined();
    const reg = findRoute(routes, 'POST', '/api/v1/registrations');
    expect(reg?.bodyFields).toEqual(['address', 'email', 'password', 'age', 'birthday', 'interests']);
    expect(reg?.bodyFields).not.toContain('nickname');
  });
});
