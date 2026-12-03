import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import type { Worker } from '../src/worker.js';
import { type TestApp, buildTestApp } from './helpers/app.js';
import {
  BIRTHDAY_MARKER,
  BIRTHDAY_MARKER_RE,
  type ExposureResult,
  expectNowhere,
  responseText,
  runExposureFlow,
} from './helpers/exposure.js';
import { buildTestWorker } from './helpers/verified.js';

// TC-064（FR-127）: 誕生日（`MM-DD`）を返すのは本人の GET /api/v1/me だけ（ADR-0093 の D4、api.md §7 F-01・F-02、YGO-114）。
// - 本人の住所のプロフィール・ほかの住民のプロフィール・PATCH /me の 200 に birthday がない。
// - 目印の誕生日 11-23 が、GET /me のほかの応答（本文とヘッダ）・ログ・メール・ジョブのペイロードに出ない（security.md §2.5）。
// 値はどれも偽物（example.com・文書用の IP・住所のプールの住所・目印）。ネットワークは使わない。

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let flow: ExposureResult;

const SUBJECT = ADDRESS_POOL[901]!;
const OTHER = ADDRESS_POOL[902]!;

beforeAll(async () => {
  t = await buildTestApp();
  ({ worker, mail } = await buildTestWorker(t));
  flow = await runExposureFlow(t, worker, mail, SUBJECT, OTHER);
});

afterAll(async () => {
  await worker.stop();
  await t.close();
});

function bodyOf(name: string): Record<string, unknown> {
  const hit = flow.responses.find(([n]) => n === name);
  expect(hit, name).toBeDefined();
  return hit![1].json() as Record<string, unknown>;
}

describe('TC-064 誕生日は本人の GET /me のほかに出ない', () => {
  test('TC-064 GET /me だけが birthday を MM-DD で返す', () => {
    expect((flow.me.json() as Record<string, unknown>).birthday).toBe(BIRTHDAY_MARKER);
    // 補助の目印の探し方が、GET /me の本文の誕生日には当たる（探し方が空振りしていない）。
    expect(responseText(flow.me)).toMatch(BIRTHDAY_MARKER_RE);
  });

  test('TC-064 本人の住所のプロフィール・ほかの住民が見るプロフィール・PATCH /me の 200 に birthday がない', () => {
    for (const name of ['own profile 200', 'profile seen by other 200', 'patch 200']) {
      const body = bodyOf(name);
      expect(Object.keys(body).sort(), name).toEqual(['address', 'bio', 'nickname']);
      expect(Object.hasOwn(body, 'birthday'), name).toBe(false);
    }
    expect(bodyOf('patch 200')).toEqual({ address: SUBJECT, nickname: '坂の上の住民', bio: '夕方に散歩します。' });
  });

  test('TC-064 目印の誕生日が、GET /me のほかの応答・メール・ジョブのペイロード・ログに出ない', () => {
    expect(flow.responses.length).toBeGreaterThanOrEqual(20);
    expect(flow.mails.length).toBeGreaterThanOrEqual(2);
    expect(flow.jobsBefore.length).toBeGreaterThanOrEqual(1);
    expect(flow.jobsAfter.length).toBeGreaterThanOrEqual(1);
    expectNowhere(flow, BIRTHDAY_MARKER_RE, `目印の誕生日 ${BIRTHDAY_MARKER}`);
  });
});
