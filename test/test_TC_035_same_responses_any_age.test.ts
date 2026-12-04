import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import type { Worker } from '../src/worker.js';
import { type TestApp, buildTestApp } from './helpers/app.js';
import { type M1FlowResult, appRouteKeys, runM1Flow, shapeOf } from './helpers/m1-routes.js';
import { buildTestWorker, registerVerifyLogin } from './helpers/verified.js';

// TC-035（FR-094、API、YGO-112）: 年齢 0・15・40 の住民が、M1 の経路で同じ状態コードと同じ応答の形になる
// （ADR-0027・ADR-0041・ADR-0057 の D1・D2）。
// - 3 人で M1 の経路のすべて（app にある経路のすべて）を同じ順に呼び、段の並び・状態コード・応答の形（Content-Type・
//   Cache-Control・Set-Cookie の有無・JSON の項目のパスの集合）が同じ。
// - 本人の GET /me の age の値は比べない（項目があることだけ）[assumed]。
// - 年齢 0 と 15 の住民も、登録 201・ログイン 200・PATCH /me 200 で断られない。
// 値はどれも偽物（example.com・example.invalid・文書用の IP・住所のプールの住所）。ネットワークは使わない。

const AGES = [0, 15, 40] as const;
const NEIGHBOR = ADDRESS_POOL[1201]!;

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
const flows = new Map<number, M1FlowResult>();

beforeAll(async () => {
  t = await buildTestApp();
  ({ worker, mail } = await buildTestWorker(t));
  await registerVerifyLogin(t, worker, mail, NEIGHBOR);
  for (const [i, age] of AGES.entries()) {
    // 誕生日はどれも同じ（年齢のほかは同じ条件にする）。
    flows.set(age, await runM1Flow(t, worker, mail, { address: ADDRESS_POOL[1210 + i]!, age, birthday: '04-01', neighbor: NEIGHBOR }));
  }
});

afterAll(async () => {
  await worker.stop();
  await t.close();
});

describe('TC-035 年齢 0・15・40 の住民で M1 の経路の状態コードと応答の形が同じ', () => {
  test('TC-035 段の並びと状態コードの並びが 3 人で同じで、流れは app のすべての経路を呼んでいる', () => {
    const base = flows.get(40)!;
    for (const age of AGES) {
      const f = flows.get(age)!;
      expect(f.steps.map((s) => s.name), `age ${age}`).toEqual(base.steps.map((s) => s.name));
      expect(f.steps.map((s) => s.route), `age ${age}`).toEqual(base.steps.map((s) => s.route));
      expect(f.steps.map((s) => s.res.statusCode), `age ${age}`).toEqual(base.steps.map((s) => s.res.statusCode));
      expect([...new Set(f.steps.map((s) => s.route))].sort()).toEqual(appRouteKeys(t.app));
    }
  });

  test('TC-035 段ごとの応答の形（頭と JSON の項目のパス）が 3 人で同じ。GET /me の age は項目があることだけを確かめる', () => {
    const base = flows.get(40)!;
    for (const age of AGES) {
      const f = flows.get(age)!;
      f.steps.forEach((s, i) => {
        expect(shapeOf(s.res), `age ${age} ${s.name}`).toEqual(shapeOf(base.steps[i]!.res));
      });
      const me = f.steps.find((s) => s.name === 'me')!.res.json() as Record<string, unknown>;
      expect(Object.keys(me)).toContain('age');
      expect(typeof me.age).toBe('number');
    }
  });

  test('TC-035 年齢 0 と 15 の住民も、登録 201・ログイン 200・PATCH /me 200 で断られない', () => {
    for (const age of [0, 15]) {
      const f = flows.get(age)!;
      const status = (name: string) => f.steps.find((s) => s.name === name)!.res.statusCode;
      expect(status('registration'), `age ${age}`).toBe(201);
      expect(status('login'), `age ${age}`).toBe(200);
      expect(status('patch me'), `age ${age}`).toBe(200);
      expect(status('me'), `age ${age}`).toBe(200);
    }
  });
});
