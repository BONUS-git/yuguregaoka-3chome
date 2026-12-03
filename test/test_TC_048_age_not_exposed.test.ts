import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import type { Worker } from '../src/worker.js';
import { type TestApp, buildTestApp } from './helpers/app.js';
import {
  AGE_MARKER,
  AGE_MARKER_RE,
  BIRTHDAY_MARKER,
  type ExposureResult,
  expectNowhere,
  responseText,
  runExposureFlow,
} from './helpers/exposure.js';
import { buildTestWorker, getMe, getProfile, registerVerifyLogin } from './helpers/verified.js';

// TC-048（FR-113）: 今の年齢は本人の GET /api/v1/me だけが返す（ADR-0093 の D3・D4、api.md §7 F-01・F-02、YGO-114）。
// - GET /me は age（時計で計算した今の年齢）を返し、誕生日の JST の 0 時に 1 つ上がる。
// - M1 ではほかの住民のプロフィールに age の項目がない（F-01 の見せる条件は M1 の範囲の外）。
// - 目印の年齢 987 が、GET /me のほかの応答（本文とヘッダ）・ログ・メール・ジョブのペイロードに出ない（security.md §2.5）。
// 値はどれも偽物（example.com・文書用の IP・住所のプールの住所・目印）。ネットワークは使わない。

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let flow: ExposureResult;

const SUBJECT = ADDRESS_POOL[801]!;
const OTHER = ADDRESS_POOL[802]!;

beforeAll(async () => {
  t = await buildTestApp();
  ({ worker, mail } = await buildTestWorker(t));
  flow = await runExposureFlow(t, worker, mail, SUBJECT, OTHER);
});

afterAll(async () => {
  await worker.stop();
  await t.close();
});

describe('TC-048 年齢は本人の GET /me のほかに出ない', () => {
  test('TC-048 GET /me の本文はちょうど address・nickname・bio・age・birthday で、age は目印の年齢', () => {
    expect(flow.me.headers['cache-control']).toBe('no-store');
    expect(flow.me.json()).toEqual({
      address: SUBJECT,
      nickname: null,
      bio: null,
      age: AGE_MARKER,
      birthday: BIRTHDAY_MARKER,
    });
    // 補助の目印の探し方が、GET /me の本文の年齢には当たる（探し方が空振りしていない）。
    expect(responseText(flow.me)).toMatch(AGE_MARKER_RE);
  });

  test('TC-048 ほかの住民が見るプロフィールにも、本人が見る本人の住所のプロフィールにも age の項目がない', () => {
    for (const name of ['profile seen by other 200', 'own profile 200', 'other profile seen by subject 200']) {
      const res = flow.responses.find(([n]) => n === name)![1];
      const body = res.json() as Record<string, unknown>;
      expect(Object.keys(body).sort(), name).toEqual(['address', 'bio', 'nickname']);
      expect(Object.hasOwn(body, 'age'), name).toBe(false);
    }
  });

  test('TC-048 目印の年齢が、GET /me のほかの応答・メール・ジョブのペイロード・ログに出ない', () => {
    expect(flow.responses.length).toBeGreaterThanOrEqual(20);
    expect(flow.mails.length).toBeGreaterThanOrEqual(2);
    expect(flow.jobsBefore.length).toBeGreaterThanOrEqual(1);
    expect(flow.jobsAfter.length).toBeGreaterThanOrEqual(1);
    expectNowhere(flow, AGE_MARKER_RE, `目印の年齢 ${AGE_MARKER}`);
  });

  test('TC-048 GET /me の age は誕生日の JST の 0 時に 1 つ上がる（前の日の 23:59:59 は上がらない）', async () => {
    const address = ADDRESS_POOL[803]!;
    const a = await registerVerifyLogin(t, worker, mail, address, { age: 30, birthday: '12-05' });
    t.clock.set('2026-12-04T23:59:59+09:00');
    expect((await getMe(t, a.cookie)).json()).toMatchObject({ age: 30, birthday: '12-05' });
    t.clock.set('2026-12-05T00:00:00+09:00');
    expect((await getMe(t, a.cookie)).json()).toMatchObject({ age: 31, birthday: '12-05' });
    // 上がったあとも、ほかの住民のプロフィールに age は出ない。
    const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[804]!);
    const res = await getProfile(t, address, b.cookie);
    expect(res.statusCode).toBe(200);
    expect(Object.hasOwn(res.json() as object, 'age')).toBe(false);
  });
});
