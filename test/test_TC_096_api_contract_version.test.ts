// TC-096（FR-131、部品、YGO-159）: API の契約の版とクライアントのモジュール（ADR-0113 の D1）。
// - `.ai/api.md` の §3 の「契約の版」の行が 1 つだけで、主版が経路の接頭辞 `/api/v1` の `1` と同じで、
//   モジュールの版（src/client/api/contract.ts）と同じこと。
// - fetch を差し替えてモジュールの関数をすべて呼び、要求のメソッドとパスがどれも api.md の経路の表の行にあり、
//   本文のキーがその行の「本文のキーは …。」の外にないこと。
// node の環境（jsdom なし）。住所・メールアドレス・パスワードはどれも偽の値（environment.md §4.2）。DB・ネットワークは使わない。
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { ClientApi, FetchLike, RegistrationInput } from '../src/client/api/index.js';

const API_MD = readFileSync('.ai/api.md', 'utf8');

const CAND_A = '夕暮ヶ丘三丁目 4-7';
const HOME = '夕暮ヶ丘三丁目 2-5';
const FAKE_EMAIL = 'resident@example.invalid';
const FAKE_PASSWORD = 'EXAMPLE-PASSWORD-DO-NOT-USE';

const VALID_INPUT: RegistrationInput = {
  address: CAND_A,
  email: FAKE_EMAIL,
  password: FAKE_PASSWORD,
  age: '27',
  month: '04',
  day: '01',
  confirmed: true,
};

/** api.md の経路の表の行（`| \`GET\` | \`/api/v1/…\` | 説明 | …`）。 */
interface RouteRow {
  readonly method: string;
  readonly path: string;
  readonly text: string;
}

function routeRows(md: string): RouteRow[] {
  const rows: RouteRow[] = [];
  const re = /^\| `(GET|POST|PUT|PATCH|DELETE)` \| `(\/api\/[^`]+)` \| (.*)$/gm;
  for (const m of md.matchAll(re)) rows.push({ method: m[1]!, path: m[2]!, text: m[3]! });
  return rows;
}

function rowOf(method: string, path: string): RouteRow | undefined {
  return routeRows(API_MD).find((r) => r.method === method && r.path === path);
}

/** 行の「本文のキーは …。」に挙げたキー。書かれていなければ null。 */
function bodyKeysOf(row: RouteRow): string[] | null {
  const m = /本文のキーは ([^。|]*)。/.exec(row.text);
  if (!m) return null;
  return [...m[1]!.matchAll(/`([^`]+)`/g)].map((k) => k[1]!);
}

/** 決まったキーの外のキー。 */
function outsideKeys(keys: readonly string[], allowed: readonly string[]): string[] {
  return keys.filter((k) => !allowed.includes(k));
}

/** §3 の「契約の版」の行の版。 */
function contractVersionsInDoc(): string[] {
  return [...API_MD.matchAll(/^- 契約の版: `([^`]*)`$/gm)].map((m) => m[1]!);
}

/** §3 の接頭辞（「接頭辞は `/api/vN`」）。 */
function prefixInDoc(): string {
  const m = /接頭辞は `(\/api\/v[0-9]+)`/.exec(API_MD);
  expect(m, '§3 の接頭辞の行').not.toBeNull();
  return m![1]!;
}

interface Call {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** どの経路にも形の合う偽の応答を返し、来た要求を記録する fetch。 */
function recordingFetch(): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchLike = (url, init) => {
    calls.push({ method: init?.method ?? 'GET', url, body: init?.body });
    if (url.endsWith('/addresses/candidates')) return Promise.resolve(json(200, { candidates: [{ address: CAND_A }] }));
    if (url.endsWith('/addresses/occupancy'))
      return Promise.resolve(json(200, { houses: [{ address: HOME, occupied: true }] }));
    if (url.endsWith('/registrations')) return Promise.resolve(json(201, { status: 'accepted' }));
    if (url.endsWith('/me')) return Promise.resolve(json(200, { address: HOME }));
    return Promise.resolve(json(404, { error: { code: 'not_found', message: '', details: {} } }));
  };
  return { fetch, calls };
}

/** モジュールの関数をすべて呼び、呼んだ関数の名前と記録した要求を返す。 */
async function callEverything(): Promise<{ api: ClientApi; called: string[]; calls: Call[] }> {
  const { createClientApi } = await import('../src/client/api/index.js');
  const f = recordingFetch();
  const api = createClientApi({ fetch: f.fetch });
  const called: string[] = [];
  const run = async (name: keyof ClientApi, p: Promise<unknown>) => {
    called.push(name);
    await p;
  };
  await run('getCandidates', api.getCandidates());
  await run('getOccupancy', api.getOccupancy());
  await run('getMeAddress', api.getMeAddress());
  await run('register', api.register(VALID_INPUT));
  await run('loadAddressPicker', api.loadAddressPicker());
  await run('loadMapScreen', api.loadMapScreen());
  return { api, called, calls: f.calls };
}

describe('TC-096 API の契約の版とクライアントのモジュール', () => {
  test('TC-096 api.md に契約の版が 1 つだけあり、主版が §3 の接頭辞 /api/v1 の 1 と同じ', () => {
    const versions = contractVersionsInDoc();
    expect(versions).toHaveLength(1);
    const [version] = versions;
    expect(version).toMatch(/^[0-9]+\.[0-9]+$/);
    const prefix = prefixInDoc();
    expect(prefix).toBe('/api/v1');
    expect(`/api/v${version!.split('.')[0]}`).toBe(prefix);
  });

  test('TC-096 モジュールの版が api.md の版と同じで、経路の接頭辞はその主版から作られる', async () => {
    const mod = await import('../src/client/api/index.js');
    const [docVersion] = contractVersionsInDoc();
    expect(mod.API_CONTRACT_VERSION).toBe(docVersion);
    expect(mod.API_MAJOR_VERSION).toBe(docVersion!.split('.')[0]);
    expect(mod.API_PREFIX).toBe(`/api/v${mod.API_MAJOR_VERSION}`);
    expect(mod.API_PREFIX).toBe(prefixInDoc());
    const paths = Object.values(mod.API_PATHS);
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) expect(p.startsWith(`${mod.API_PREFIX}/`), p).toBe(true);
  });

  test('TC-096 モジュールの関数をすべて呼び、要求のメソッドとパスがどれも api.md の経路の表の行にある', async () => {
    const { API_PATHS } = await import('../src/client/api/index.js');
    const { api, called, calls } = await callEverything();
    // 関数が増えたら、ここで呼ぶ一覧にも足す（呼ばない関数を残さない）。
    expect(Object.keys(api).sort()).toEqual([...called].sort());
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c.url, c.url).not.toContain('?');
      expect(rowOf(c.method, c.url), `${c.method} ${c.url} が api.md の経路の表にない`).toBeDefined();
    }
    expect(new Set(calls.map((c) => c.url))).toEqual(new Set(Object.values(API_PATHS)));
  });

  test('TC-096 送る要求の項目が api.md のその経路の要求の形の外を含まない（GET は本文なし）', async () => {
    const { calls } = await callEverything();
    let checkedBodies = 0;
    for (const c of calls) {
      const row = rowOf(c.method, c.url);
      expect(row, `${c.method} ${c.url}`).toBeDefined();
      if (c.method === 'GET') {
        expect(c.body, `${c.method} ${c.url}`).toBeUndefined();
        continue;
      }
      expect(typeof c.body, `${c.method} ${c.url}`).toBe('string');
      const sent = JSON.parse(c.body as string) as Record<string, unknown>;
      const allowed = bodyKeysOf(row!);
      expect(allowed, `${c.method} ${c.url} の行に「本文のキーは …。」がない`).not.toBeNull();
      expect(allowed!.length).toBeGreaterThan(0);
      const keys = Object.keys(sent);
      expect(outsideKeys(keys, allowed!), `${c.method} ${c.url}`).toEqual([]);
      // 確かめが空振りしないこと: 行にない偽のキーを足すと外として出る。
      expect(outsideKeys([...keys, 'invite_code'], allowed!)).toEqual(['invite_code']);
      checkedBodies += 1;
    }
    expect(checkedBodies).toBe(1);
    const reg = rowOf('POST', '/api/v1/registrations');
    expect(bodyKeysOf(reg!)).toEqual(['address', 'email', 'password', 'age', 'birthday', 'interests']);
  });
});
