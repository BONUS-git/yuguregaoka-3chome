import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL, formatAddress } from '../src/domain/addresses/pool.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp, newTestIp } from './helpers/app.js';
import { buildTestWorker, registerVerifyLogin } from './helpers/verified.js';

// TC-056（FR-115、API、YGO-117）: 入居の一覧は認証なしで 200。全住所を番・号の数の順に並べ、項目は address・occupied だけ。
// セッションがあってもなくても同じ応答（ADR-0084 の D10・D15、api.md §7 F-19）。Cache-Control: no-store・Set-Cookie なし、
// 件数・状態の値・名前の語を返さない（ADR-0014、ADR-0084 の D18 [assumed]）。値はどれも偽物（example.com・偽の鍵）。
// 要求は呼ぶたびに別の IP にする（流量の制限は TC-059）。

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;

beforeAll(async () => {
  t = await buildTestApp();
  ({ worker, mail } = await buildTestWorker(t));
});

afterAll(async () => {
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
  t.clock.set(TEST_START);
  mail.clear();
});

function getOccupancy(cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'GET',
    url: '/api/v1/addresses/occupancy',
    headers: cookie === undefined ? {} : { cookie },
    remoteAddress: newTestIp(),
  });
}

type Houses = { address: string; occupied: boolean }[];

function housesOf(res: LightMyRequestResponse): Houses {
  expect(res.statusCode).toBe(200);
  const body = res.json() as Record<string, unknown>;
  expect(Object.keys(body)).toEqual(['houses']);
  return body.houses as Houses;
}

describe('TC-056 入居の一覧（認証なし・数の順・項目は 2 つ）', () => {
  test('TC-056 Cookie なしで 200。全住所 10,800 件を ADDRESS_POOL と同じ数の順に並べ、要素のキーは address・occupied だけ', async () => {
    const houses = housesOf(await getOccupancy());
    expect(houses).toHaveLength(ADDRESS_POOL.length);
    expect(houses).toHaveLength(10_800);
    expect(houses.map((h) => h.address)).toEqual([...ADDRESS_POOL]);
    for (const h of houses) {
      expect(Object.keys(h).sort()).toEqual(['address', 'occupied']);
      expect(typeof h.occupied).toBe('boolean');
    }
    // 文字列の順ではなく数の順（9-120 の次が 10-1、1-9 の次が 1-10）。
    const idx = houses.findIndex((h) => h.address === formatAddress(9, 120));
    expect(houses[idx + 1]!.address).toBe(formatAddress(10, 1));
    const idx2 = houses.findIndex((h) => h.address === formatAddress(1, 9));
    expect(houses[idx2 + 1]!.address).toBe(formatAddress(1, 10));
  });

  test('TC-056 番・号の逆の順に入居しても、並びは番・号の順のまま', async () => {
    const picked = [ADDRESS_POOL[10_799]!, ADDRESS_POOL[5_000]!, ADDRESS_POOL[121]!, ADDRESS_POOL[0]!];
    for (const a of picked) {
      await t.db.query(`INSERT INTO addresses (address_text, status, created_at) VALUES ($1, 'active', $2)`, [
        a,
        t.clock.now(),
      ]);
    }
    const houses = housesOf(await getOccupancy());
    expect(houses.map((h) => h.address)).toEqual([...ADDRESS_POOL]);
    expect(houses.filter((h) => h.occupied).map((h) => h.address)).toEqual([...picked].reverse());
  });

  test('TC-056 Cookie なし・正しいセッション・壊れた Cookie で本文がバイト単位で同じ。Set-Cookie なし・no-store・件数や状態の語なし', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[1234]!);
    const responses = [
      await getOccupancy(),
      await getOccupancy(a.cookie),
      await getOccupancy('__Host-session=not-a-real-session-value'),
      await getOccupancy('garbage;;=='),
    ];
    const first = responses[0]!;
    for (const res of responses) {
      expect(res.statusCode).toBe(200);
      expect(res.rawPayload.equals(first.rawPayload)).toBe(true);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.headers['cache-control']).toBe('no-store');
    }
    const houses = housesOf(first);
    expect(houses.find((h) => h.address === ADDRESS_POOL[1234])!.occupied).toBe(true);
    expect(first.body).not.toMatch(
      /total|count|page|cursor|active|dormant|vacant|status|nickname|bio|email|age|birthday|since|resident|件|人/i,
    );
  });
});
