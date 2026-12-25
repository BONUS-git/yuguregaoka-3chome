import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { EMAIL_VERIFICATION_TTL_MS } from '../src/domain/auth/tokens.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp, newTestIp, postRegistration, registrationBody } from './helpers/app.js';
import { buildTestWorker, getMe, linkToken, login, sessionCookieOf, verify } from './helpers/verified.js';

// TC-106（NFR-109・REQ-011、YGO-188、ADR-0120）: 通しのテストの M1 の区間。
// 住所の候補 → 登録 → J18 の確認のメール → 確認 → ログイン → GET /me → 入居の一覧。
// M2〜M6 の区間は G-131〜G-135 が受け持つ。時刻は偽の時計の引数で進める（ADR-0112）。
// 値はどれも偽物（example.com・example.invalid・偽の鍵）。ネットワークは使わない（メールはモックだけ）。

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

async function candidatesOf(): Promise<string[]> {
  const res = await t.app.inject({ method: 'GET', url: '/api/v1/addresses/candidates', remoteAddress: newTestIp() });
  expect(res.statusCode).toBe(200);
  return (res.json() as { candidates: { address: string }[] }).candidates.map((c) => c.address);
}

async function occupiedOf(address: string): Promise<boolean> {
  const res = await t.app.inject({ method: 'GET', url: '/api/v1/addresses/occupancy', remoteAddress: newTestIp() });
  expect(res.statusCode).toBe(200);
  const h = (res.json() as { houses: { address: string; occupied: boolean }[] }).houses.find((x) => x.address === address);
  expect(h).toBeDefined();
  return h!.occupied;
}

describe('TC-106 通しのテストの M1 の区間', () => {
  test('TC-106 通しのテストの M1 の区間（住所の候補 → 登録 → J18 → 確認 → ログイン → GET /me → 入居の一覧）', async () => {
    t.clock.set(TEST_START);
    mail.clear();

    // 住所の候補
    const offered = await candidatesOf();
    expect(offered.length).toBeGreaterThanOrEqual(1);
    const address = offered[0]!;
    expect(await occupiedOf(address)).toBe(false);

    // 登録
    t.clock.advance(60_000);
    const body = registrationBody(address);
    const registeredAt = t.clock.now().getTime();
    const registration = await postRegistration(t, body);
    expect(registration.statusCode).toBe(201);
    expect((await login(t, body)).statusCode).toBe(401);

    // J18 の確認のメール
    t.clock.advance(60_000);
    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    const sent = mail.sent.filter((m) => m.to === body.email);
    expect(sent).toHaveLength(1);
    const token = linkToken(sent[0]!.text);

    // 確認（期限の 1 分前。[assumed]）
    t.clock.set(new Date(registeredAt + EMAIL_VERIFICATION_TTL_MS - 60_000));
    expect((await verify(t, token)).statusCode).toBe(204);

    // ログイン
    t.clock.advance(60_000);
    const loggedIn = await login(t, body);
    expect(loggedIn.statusCode).toBe(200);
    const cookie = sessionCookieOf(loggedIn);

    // GET /me
    const me = await getMe(t, cookie);
    expect(me.statusCode).toBe(200);
    expect(me.headers['cache-control']).toBe('no-store');
    expect(me.json()).toMatchObject({ address, nickname: null, bio: null });

    // 入居の一覧
    expect(await occupiedOf(address)).toBe(true);
    expect(await candidatesOf()).not.toContain(address);
  });
});
