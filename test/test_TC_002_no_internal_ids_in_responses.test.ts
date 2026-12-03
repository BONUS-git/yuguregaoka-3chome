import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import type { Worker } from '../src/worker.js';
import { type TestApp, buildTestApp, newTestIp, postRegistration, registrationBody } from './helpers/app.js';
import { buildTestWorker, getMe, registerVerifyLogin } from './helpers/verified.js';

// TC-002（FR-001）: 確認まで済ませた登録の一続きのどの応答にも、residents.id と registered_tenancy_id（居住の ID）が出ない
// （api.md §5「内部 UUID、registered_tenancy_id は返さない」、YGO-098）。
// DB から取った residents・tenancies・addresses・sessions・auth_tokens の id を、すべての応答の本文とヘッダで探す。
// 値はどれも偽物。ネットワークは使わない（メールはモックだけ）。

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;

beforeAll(async () => {
  t = await buildTestApp();
  ({ worker, mail } = await buildTestWorker(t));
  await t.db.query('DELETE FROM pgboss.job');
});

afterAll(async () => {
  await worker.stop();
  await t.close();
});

async function internalIds(): Promise<string[]> {
  const r = await t.db.query<{ id: string }>(
    `SELECT id::text AS id FROM residents
     UNION ALL SELECT id::text FROM tenancies
     UNION ALL SELECT id::text FROM addresses
     UNION ALL SELECT id::text FROM sessions
     UNION ALL SELECT id::text FROM auth_tokens`,
  );
  return r.rows.map((x) => x.id);
}

function headersText(res: LightMyRequestResponse): string {
  return JSON.stringify(res.headers);
}

describe('TC-002 どの応答にも residents.id と registered_tenancy_id が出ない', () => {
  test('TC-002 候補・登録（201・409）・確認・ログイン・GET /me（200・401）の本文とヘッダに内部の ID がない', async () => {
    const responses: Array<[string, LightMyRequestResponse]> = [];
    responses.push([
      'candidates',
      await t.app.inject({ method: 'GET', url: '/api/v1/addresses/candidates', remoteAddress: newTestIp() }),
    ]);

    const address = ADDRESS_POOL[201]!;
    const v = await registerVerifyLogin(t, worker, mail, address);
    responses.push(['registration 201', v.registration]);
    responses.push(['login before verification 401', v.loginBeforeVerification]);
    responses.push(['verification 204', v.verification]);
    responses.push(['login 200', v.login]);

    const conflict = await postRegistration(t, registrationBody(address));
    expect(conflict.statusCode).toBe(409);
    responses.push(['registration 409', conflict]);

    const me = await getMe(t, v.cookie);
    expect(me.statusCode).toBe(200);
    responses.push(['me 200', me]);
    const unauth = await getMe(t);
    expect(unauth.statusCode).toBe(401);
    responses.push(['me 401', unauth]);

    const ids = await internalIds();
    // residents・tenancies・addresses・sessions・auth_tokens が 1 行ずつはある。
    expect(ids.length).toBeGreaterThanOrEqual(5);

    for (const [name, res] of responses) {
      const texts = [res.body, headersText(res)];
      for (const id of ids) {
        for (const text of texts) expect(text.toLowerCase(), `${name} に ${id}`).not.toContain(id.toLowerCase());
      }
      expect(res.body, name).not.toMatch(UUID);
      for (const word of ['registered_tenancy_id', 'resident_id', 'tenancy']) {
        expect(res.body, `${name} に ${word}`).not.toContain(word);
      }
    }

    const meJson = me.json() as Record<string, unknown>;
    expect(Object.keys(meJson)).not.toContain('id');
    expect(Object.keys(meJson).some((k) => /id$/i.test(k))).toBe(false);
  });
});
