// TC-096（FR-131、部品、YGO-159）: api.md の契約の版とクライアントのモジュール（ADR-0113 の D1）。
// - .ai/api.md の冒頭の「- 契約の版: `x.y.z`」がちょうど 1 つで、主版が経路の接頭辞 /api/v1 の v1 と同じこと。
// - モジュールの API_CONTRACT_VERSION が api.md の版と同じで、API_PREFIX・API_PATHS が主版の接頭辞で始まること。
// - fetch を差し替えてモジュールの関数をすべて呼び、要求のメソッドとパスが §7 の表の行にあり、GET は本文もクエリも
//   持たず、送る本文のキーがその行の「本文の項目:」の外にないこと（api.md §3 の契約の版）。
// 住所・メールアドレス・パスワードはどれも偽の値（environment.md §4.2）。DB・ネットワークは使わない。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { FetchLike, RegistrationInput } from '../src/client/api/index.js';

const API_MD = readFileSync(join(process.cwd(), '.ai', 'api.md'), 'utf8');

const FAKE_ADDRESS = '夕暮ヶ丘三丁目 4-7';
const FAKE_EMAIL = 'resident@example.invalid';
const FAKE_PASSWORD = 'EXAMPLE-PASSWORD-DO-NOT-USE';

/** 「- 契約の版: `x`」の行の値をすべて読む。 */
function contractVersions(md: string): string[] {
  return [...md.matchAll(/^- 契約の版: `([^`]+)`$/gm)].map((m) => m[1] ?? '');
}

interface Route {
  readonly method: string;
  readonly path: string;
  /** 「本文の項目:」に書かれた項目。書かれていなければ null。 */
  readonly bodyKeys: readonly string[] | null;
}

/** §7 の節（「## §7」から次の「## 」の見出しの前まで）。 */
function section7(md: string): string {
  const start = md.search(/^## §7 /m);
  if (start < 0) return '';
  const rest = md.slice(start + 1);
  const end = rest.search(/^## /m);
  return end < 0 ? rest : rest.slice(0, end);
}

/** §7 の表の行から経路を読む。 */
function routesOf(md: string): Route[] {
  const out: Route[] = [];
  for (const line of section7(md).split('\n')) {
    const m = /^\| `(GET|POST|PUT|PATCH|DELETE)` \| `([^`]+)` \|(.*)$/.exec(line);
    if (!m) continue;
    const summary = (m[3] ?? '').trim();
    const b = /^本文の項目: (.+?)。/.exec(summary);
    const bodyKeys = b ? [...(b[1] ?? '').matchAll(/`([^`]+)`/g)].map((k) => k[1] ?? '') : null;
    out.push({ method: m[1] ?? '', path: m[2] ?? '', bodyKeys });
  }
  return out;
}

/** メソッドとパスに当たる §7 の行。`{address}` などは 1 つの区切りに当てる。 */
function findRoute(routes: readonly Route[], method: string, path: string): Route | undefined {
  return routes.find((r) => {
    if (r.method !== method) return false;
    const pattern = r.path
      .split(/\{[^}]+\}/)
      .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[^/]+');
    return new RegExp(`^${pattern}$`).test(path);
  });
}

interface Call {
  readonly url: string;
  readonly init: RequestInit | undefined;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** 来た要求を記録し、経路ごとに偽の 200・201 を返す fetch。 */
function recordingFetch(paths: Record<string, string>): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchLike = (url, init) => {
    calls.push({ url, init });
    if (url === paths.candidates) return Promise.resolve(json(200, { candidates: [{ address: FAKE_ADDRESS }] }));
    if (url === paths.occupancy)
      return Promise.resolve(json(200, { houses: [{ address: FAKE_ADDRESS, occupied: true }] }));
    if (url === paths.me) return Promise.resolve(json(200, { address: FAKE_ADDRESS, nickname: null, bio: null }));
    if (url === paths.registrations) return Promise.resolve(json(201, { status: 'accepted' }));
    return Promise.resolve(json(404, { error: { code: 'not_found' } }));
  };
  return { fetch, calls };
}

const VALID_INPUT: RegistrationInput = {
  address: FAKE_ADDRESS,
  email: FAKE_EMAIL,
  password: FAKE_PASSWORD,
  age: '30',
  month: '04',
  day: '01',
  confirmed: true,
};

describe('TC-096 api.md の契約の版とクライアントのモジュール（FR-131）', () => {
  test('TC-096 api.md に契約の版がちょうど 1 つあり、主版が 1 で、§7 の経路がどれも /api/v1/ で始まる', () => {
    const versions = contractVersions(API_MD);
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatch(/^[0-9]+\.[0-9]+\.[0-9]+$/);
    expect(versions[0]?.split('.')[0]).toBe('1');
    const routes = routesOf(API_MD);
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) expect(r.path.startsWith('/api/v1/'), `${r.method} ${r.path}`).toBe(true);
  });

  test('TC-096 モジュールの版が api.md の版と同じで、接頭辞と経路が主版の /api/v<主版> で始まる', async () => {
    const { API_CONTRACT_VERSION, API_PREFIX, API_PATHS } = await import('../src/client/api/index.js');
    const [version] = contractVersions(API_MD);
    expect(API_CONTRACT_VERSION).toBe(version);
    const major = API_CONTRACT_VERSION.split('.')[0];
    expect(API_PREFIX).toBe(`/api/v${major}`);
    for (const p of Object.values(API_PATHS)) expect(p.startsWith(`${API_PREFIX}/`), p).toBe(true);
  });

  test('TC-096 モジュールが送る要求のメソッドとパスが §7 にあり、GET は本文とクエリなし、本文の項目は §7 の外を含まない', async () => {
    const { API_PATHS, createClientApi } = await import('../src/client/api/index.js');
    const routes = routesOf(API_MD);
    const { fetch, calls } = recordingFetch(API_PATHS);
    const api = createClientApi({ fetch });
    await api.getCandidates();
    await api.getOccupancy();
    await api.getMeAddress();
    await api.register(VALID_INPUT);
    await api.loadAddressPicker();
    await api.loadMapScreen();

    expect(new Set(calls.map((c) => c.url))).toEqual(new Set(Object.values(API_PATHS)));
    for (const c of calls) {
      const method = c.init?.method ?? 'GET';
      expect(c.url.includes('?'), c.url).toBe(false);
      const route = findRoute(routes, method, c.url);
      expect(route, `${method} ${c.url} が §7 にない`).toBeDefined();
      if (method === 'GET') {
        expect(c.init?.body, `${c.url} の GET に本文がある`).toBeUndefined();
        continue;
      }
      expect(route?.bodyKeys, `${method} ${c.url} の §7 の行に「本文の項目:」がない`).not.toBeNull();
      const body = JSON.parse(String(c.init?.body)) as Record<string, unknown>;
      for (const key of Object.keys(body)) expect(route?.bodyKeys, `${c.url} の ${key}`).toContain(key);
    }
  });

  test('TC-096 api.md の読み方: §7 にない経路・メソッドは当たらず、{address} の経路は当たり、版の行の数を数える', () => {
    const routes = routesOf(API_MD);
    expect(findRoute(routes, 'GET', '/api/v1/example-not-in-contract')).toBeUndefined();
    expect(findRoute(routes, 'DELETE', '/api/v1/addresses/candidates')).toBeUndefined();
    expect(findRoute(routes, 'GET', '/api/v2/me')).toBeUndefined();
    expect(findRoute(routes, 'GET', `/api/v1/profiles/${encodeURIComponent(FAKE_ADDRESS)}`)).toBeDefined();
    expect(findRoute(routes, 'POST', '/api/v1/registrations')?.bodyKeys).toEqual([
      'address',
      'email',
      'password',
      'age',
      'birthday',
      'interests',
    ]);
    expect(findRoute(routes, 'GET', '/api/v1/me')?.bodyKeys).toBeNull();
    expect(contractVersions('# 偽の文書\n\n- 状態: 草案\n')).toHaveLength(0);
    expect(contractVersions('- 契約の版: `1.0.0`\n- 契約の版: `2.0.0`\n')).toHaveLength(2);
  });
});
