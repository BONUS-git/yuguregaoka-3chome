import { readFileSync } from 'node:fs';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { buildApp } from '../src/app.js';
import { formatAddress } from '../src/domain/addresses/pool.js';
import { TOWN_BASE_PATH } from '../src/routes/map-base.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp, newTestIp } from './helpers/app.js';
import { buildTestWorker, registerVerifyLogin } from './helpers/verified.js';

// TC-043（FR-103、API、YGO-118）: 地図の土台の画像（A-16 (2)(3)、ADR-0083 の D3・ADR-0084 の D3）。
// - 住民 2 人のそれぞれのセッションとセッションなし（と依存なしのアプリ）で、土台がファイルとバイト単位で同じ。
// - 経路の守り（api.md §7 F-19・security.md §3.5・§7 の T-07）: 認証なしで 200、Cookie を読まず Set-Cookie を返さない、
//   image/svg+xml・nosniff・CSP（default-src 'none'）・no-cache の頭。流量の制限に数えない（/api/v1/* の外）。
// - ルートの一覧: 地図のための API は occupancy だけで、/api/v1/ の外の経路は土台だけ。
// - DB に地図の表・位置と座標の列・PostGIS がない。
// 値はどれも偽物（example.com・偽の鍵）。住所は架空の街のもの。

const BASE_BYTES = readFileSync(new URL('../src/client/map/town-base.svg', import.meta.url));

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let bare: FastifyInstance;

beforeAll(async () => {
  t = await buildTestApp();
  ({ worker, mail } = await buildTestWorker(t));
  bare = buildApp();
  await bare.ready();
});

afterAll(async () => {
  await bare.close();
  await worker.stop();
  await t.close();
});

beforeEach(async () => {
  await t.db.query('DELETE FROM pgboss.job');
  await t.db.query('DELETE FROM sessions');
  await t.db.query('DELETE FROM auth_tokens');
  await t.db.query('DELETE FROM tenancies');
  await t.db.query('DELETE FROM addresses');
  await t.db.query('DELETE FROM credentials');
  await t.db.query('DELETE FROM residents');
  await t.db.query('DELETE FROM rate_limit_buckets');
  t.clock.set(TEST_START);
  mail.clear();
});

function getBase(app: FastifyInstance, cookie?: string, ip: string = newTestIp()): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'GET',
    url: TOWN_BASE_PATH,
    headers: cookie === undefined ? {} : { cookie },
    remoteAddress: ip,
  });
}

function expectBaseResponse(res: LightMyRequestResponse): void {
  expect(res.statusCode).toBe(200);
  expect(res.rawPayload.equals(BASE_BYTES)).toBe(true);
  expect(res.headers['content-type']).toBe('image/svg+xml');
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  expect(res.headers['content-security-policy']).toBe("default-src 'none'");
  expect(res.headers['cache-control']).toBe('no-cache');
  expect(res.headers['set-cookie']).toBeUndefined();
}

async function bucketCount(): Promise<number> {
  const r = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM rate_limit_buckets');
  return r.rows[0]!.n;
}

/** printRoutes({ commonPrefix: false }) の木から、すべての経路のパスを組み直す。 */
function routePaths(app: FastifyInstance): string[] {
  const stack: string[] = [];
  const paths = new Set<string>();
  for (const line of app.printRoutes({ commonPrefix: false }).split('\n')) {
    const m = /^((?:[│ ] {3})*)(?:├── |└── )(.*)$/.exec(line);
    if (!m) continue;
    const depth = m[1]!.length / 4;
    let key = m[2]!.replace(/ \(.*$/, '');
    if (key === '(empty root node)') key = '';
    stack.length = depth;
    stack.push(key);
    paths.add(stack.join(''));
  }
  return [...paths];
}

describe('TC-043 地図の土台はだれにも同じで、地図の経路は occupancy だけ', () => {
  test('TC-043 住民 2 人のそれぞれのセッション・Cookie なし・依存なしのアプリで、土台がファイルとバイト単位で同じ。守りの頭があり Set-Cookie なし', async () => {
    const a = await registerVerifyLogin(t, worker, mail, formatAddress(2, 5));
    const b = await registerVerifyLogin(t, worker, mail, formatAddress(88, 120));
    expect(a.cookie).not.toBe(b.cookie);
    const responses = [
      await getBase(t.app, a.cookie),
      await getBase(t.app, b.cookie),
      await getBase(t.app),
      await getBase(t.app, '__Host-session=not-a-real-session-value'),
      await getBase(bare),
    ];
    for (const res of responses) expectBaseResponse(res);
  });

  test('TC-043 守り: 同じ IP から 100 回取っても 200 のままで、流量の制限に数えない（rate_limit_buckets が増えない）', async () => {
    const before = await bucketCount();
    const ip = newTestIp();
    for (let i = 0; i < 100; i++) {
      const res = await getBase(t.app, undefined, ip);
      expect(res.statusCode).toBe(200);
    }
    expectBaseResponse(await getBase(t.app, undefined, ip));
    expect(await bucketCount()).toBe(before);
  });

  test('TC-043 ルートの一覧: /api/v1/ の外は土台のパスだけで、/api/v1/ の下の地図の経路は occupancy だけ', async () => {
    for (const app of [t.app, bare]) {
      const paths = routePaths(app);
      // 組み直しが正しいこと（既知の経路が出る）。
      expect(paths).toContain('/api/v1/me');
      expect(paths).toContain('/api/v1/addresses/occupancy');
      expect(paths).toContain(TOWN_BASE_PATH);
      expect(paths.filter((p) => !p.startsWith('/api/v1/'))).toEqual([TOWN_BASE_PATH]);
      const api = paths.filter((p) => p.startsWith('/api/v1/'));
      expect(api.filter((p) => /map|geo|coord|position|layout|tile|svg|image|location/i.test(p))).toEqual([]);
    }
  });

  test('TC-043 DB に地図の表・位置と座標の列・PostGIS がない', async () => {
    const tables = await t.db.query<{ schema: string; name: string }>(
      `SELECT table_schema AS schema, table_name AS name FROM information_schema.tables
       WHERE table_schema NOT IN ('pg_catalog', 'information_schema')`,
    );
    expect(tables.rows.map((r) => r.name)).toContain('addresses');
    expect(tables.rows.filter((r) => /map|geo|coord|layout|position|tile/i.test(r.name))).toEqual([]);

    const columns = await t.db.query<{ table: string; column: string; type: string; udt: string }>(
      `SELECT table_name AS "table", column_name AS "column", data_type AS type, udt_name AS udt
       FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog', 'information_schema')`,
    );
    expect(columns.rows.length).toBeGreaterThan(0);
    const positional = columns.rows.filter(
      (r) =>
        /^(?:x|y|lat|lng|lon|latitude|longitude|coord|coords|coordinates|position|geo)$/i.test(r.column) ||
        /^(?:point|box|polygon|path|circle|line|lseg)$/.test(r.type) ||
        /^(?:geometry|geography)$/.test(r.udt),
    );
    expect(positional).toEqual([]);

    const ext = await t.db.query<{ name: string }>(`SELECT extname AS name FROM pg_extension WHERE extname LIKE 'postgis%'`);
    expect(ext.rows).toEqual([]);
  });
});
