import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { VALIDATION_FAILED_BODY } from '../src/http/errors.js';
import { type TestApp, buildTestApp, countRows, mailJobs, postRegistration, registrationBody } from './helpers/app.js';
import { hasAddressRow } from './helpers/registrations.js';

// TC-004（FR-002、API）: プールにない住所・解釈できない住所の登録は 400 `validation_failed` で、
// residents・credentials・addresses・tenancies（と auth_tokens）に行がなく、J18 `mail.send` も積まれない
// （YGO-108、api.md §7 F-02・ADR-0110 の D4）。経路は本文の確かめ（parseAddress）を DB と積む口より前に行う。
// 住所以外の本文は正しい形にし、400 の原因が住所だけであることを最後の対照（201）で示す。
// 値は偽物（架空の街の住所・example.com・文書用の範囲の IP）。

let t: TestApp;
let enqueueCalls = 0;

beforeAll(async () => {
  t = await buildTestApp({
    enqueue: (real) => async (tx, job) => {
      enqueueCalls += 1;
      return real(tx, job);
    },
  });
});

afterAll(async () => {
  await t.close();
});

async function snapshot(): Promise<{ rows: Record<string, number>; jobs: number }> {
  return { rows: await countRows(t.db), jobs: (await mailJobs(t.db)).length };
}

async function expectValidationFailed(address: string): Promise<void> {
  const res = await postRegistration(t, registrationBody(address));
  expect(res.statusCode, address).toBe(400);
  expect(res.rawPayload.equals(Buffer.from(VALIDATION_FAILED_BODY, 'utf8')), address).toBe(true);
  expect((res.json() as { error: { code: string } }).error.code, address).toBe('validation_failed');
  expect(res.headers['set-cookie'], address).toBeUndefined();
}

const NOT_IN_POOL = ['夕暮ヶ丘三丁目 99-1', '夕暮ヶ丘三丁目 91-1', '夕暮ヶ丘三丁目 1-121'];
const UNPARSABLE = ['', '夕暮ヶ丘三丁目'];

describe('TC-004 プールにない住所の登録', () => {
  test('TC-004 プールにない住所（99-1・91-1・1-121）の登録は 400 validation_failed で、行も J18 もできない', async () => {
    const before = await snapshot();
    for (const address of NOT_IN_POOL) {
      await expectValidationFailed(address);
    }
    expect(await snapshot()).toEqual(before);
    for (const address of NOT_IN_POOL) {
      expect(await hasAddressRow(t.db, address)).toBe(false);
    }
    expect(enqueueCalls).toBe(0);
  });

  test('TC-004 解釈できない住所（""・夕暮ヶ丘三丁目）の登録は 400 validation_failed で、行も J18 もできない', async () => {
    const before = await snapshot();
    for (const address of UNPARSABLE) {
      await expectValidationFailed(address);
    }
    expect(await snapshot()).toEqual(before);
    expect(enqueueCalls).toBe(0);
  });

  // 1・2 の「積む口の呼び出しが 0 回」を崩さないよう、最後に置く。
  test('TC-004 対照: 同じ形の本文で住所をプールの住所（2-5）にすると 201 で、積む口が 1 回呼ばれる', async () => {
    const callsBefore = enqueueCalls;
    const res = await postRegistration(t, registrationBody('夕暮ヶ丘三丁目 2-5'));
    expect(res.statusCode).toBe(201);
    expect(enqueueCalls).toBe(callsBefore + 1);
  });
});
