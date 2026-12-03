import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { NOT_FOUND_BODY, SESSION_REQUIRED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp, postRegistration, registrationBody } from './helpers/app.js';
import { buildTestWorker, getProfile, registerVerifyLogin } from './helpers/verified.js';

// TC-010（FR-008）: 空き家・行のない住所・存在しない住所のプロフィールが、どれも同じ本文の 404。
// セッションがなければ 401（YGO-110、api.md §7 F-01・ADR-0084 の D16）。値はどれも偽物。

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
  t.clock.set(TEST_START);
  mail.clear();
});

describe('TC-010 プロフィールの 404 と 401（GET /api/v1/profiles/{address}）', () => {
  test('TC-010 空き家・行のない住所・存在しない住所・長い文字列・確認の済まない登録・退去の受付がどれも同じ本文の 404', async () => {
    const viewer = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[301]!);

    // 空き家: addresses に行があり、今の居住記録がない。
    const vacant = ADDRESS_POOL[302]!;
    await t.db.query(`INSERT INTO addresses (address_text, status, created_at) VALUES ($1, 'vacant', $2)`, [
      vacant,
      t.clock.now(),
    ]);
    // 行のない住所（プールにある）。
    const noRow = ADDRESS_POOL[303]!;
    // 退去を受け付けた住民の住所。
    const withdrawn = ADDRESS_POOL[305]!;
    await registerVerifyLogin(t, worker, mail, withdrawn);
    await t.db.query(
      `UPDATE residents SET deleted_at = $2 WHERE id = (SELECT t.resident_id FROM tenancies t
         JOIN addresses a ON a.id = t.address_id WHERE a.address_text = $1 AND t.is_current)`,
      [withdrawn, t.clock.now()],
    );
    // メールアドレスの確認が済んでいない登録の住所（確認のメールのジョブは動かさない）。
    const unverified = ADDRESS_POOL[304]!;
    expect((await postRegistration(t, registrationBody(unverified))).statusCode).toBe(201);

    const targets = [
      vacant,
      noRow,
      unverified,
      withdrawn,
      '夕暮ヶ丘三丁目 99-1', // 形は合うがプールにない
      '夕暮ヶ丘三丁目 1-121',
      '夕暮ヶ丘三丁目 01-1', // 解釈できない
      'x'.repeat(65), // 解釈の長さの上限（64）を超える
      'あ'.repeat(1000), // 符号化して 9000 文字。Fastify の既定の引数の長さ（100）を超える
      'example',
    ];
    const bodies = new Set<string>();
    for (const address of targets) {
      const res = await getProfile(t, address, viewer.cookie);
      expect(res.statusCode, address).toBe(404);
      expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
      expect(res.headers['cache-control']).toBe('no-store');
      bodies.add(res.body);
    }
    expect([...bodies]).toEqual([NOT_FOUND_BODY]);

    // 比べの相手: 確認の済んだ住民の住所は 200。
    expect((await getProfile(t, ADDRESS_POOL[301]!, viewer.cookie)).statusCode).toBe(200);
  });

  test('TC-010 セッションがない・壊れた Cookie は、住所によらず 401', async () => {
    await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[306]!);
    const fake = `__Host-session=${'A'.repeat(43)}`;
    for (const cookie of [undefined, fake, '__Host-session=short', 'other=1']) {
      for (const address of [ADDRESS_POOL[306]!, ADDRESS_POOL[307]!, '夕暮ヶ丘三丁目 99-1', 'あ'.repeat(1000)]) {
        const res = await getProfile(t, address, cookie);
        expect(res.statusCode).toBe(401);
        expect(res.body).toBe(SESSION_REQUIRED_BODY);
        expect(res.headers['cache-control']).toBe('no-store');
      }
    }
  });
});
