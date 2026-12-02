import { afterEach, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { FakeClock, jstDateOf, systemClock } from '../src/clock.js';
import { MockMailAdapter } from '../src/adapters/mail/index.js';
import type { JobDeps, JobHandler, JobMeta } from '../src/job.js';

// TC-069（部品）: 差し替えられる時計（YGO-080）。DB もネットワークも使わない。
// 時計を使う FR の TC（TC-016・TC-017）はここでは確かめない（YGO-092）。
const HOUR = 60 * 60 * 1000;
const START = '2026-11-30T00:00:00.000Z';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

test('TC-069 偽の時計は決まった時刻を返し、advance と set で動かせる', () => {
  const clock = new FakeClock(START);
  expect(clock.now().toISOString()).toBe(START);
  expect(clock.now().toISOString()).toBe(START);

  clock.advance(23 * HOUR + 59 * 60 * 1000);
  expect(clock.now().toISOString()).toBe('2026-11-30T23:59:00.000Z');
  clock.advance(60 * 1000 + 1);
  expect(clock.now().toISOString()).toBe('2026-12-01T00:00:00.001Z');

  // 返した Date を変えても時計は変わらない
  const got = clock.now();
  got.setTime(0);
  expect(clock.now().toISOString()).toBe('2026-12-01T00:00:00.001Z');

  clock.set(new Date('2026-12-05T06:00:00.000Z'));
  expect(clock.now().toISOString()).toBe('2026-12-05T06:00:00.000Z');
  clock.set('2026-11-01T00:00:00.000Z');
  expect(clock.now().toISOString()).toBe('2026-11-01T00:00:00.000Z');
});

test('TC-069 偽の時計は負の量・NaN・Infinity・正しくない時刻を RangeError で断り、時刻を変えない', () => {
  const clock = new FakeClock(START);
  expect(() => clock.advance(-1)).toThrow(RangeError);
  expect(() => clock.advance(Number.NaN)).toThrow(RangeError);
  expect(() => clock.advance(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  expect(() => clock.set('not-a-date')).toThrow(RangeError);
  expect(() => clock.set(new Date(Number.NaN))).toThrow(RangeError);
  expect(() => new FakeClock('not-a-date')).toThrow(RangeError);
  expect(clock.now().toISOString()).toBe(START);
});

test('TC-069 本物の時計は実時間を返す', () => {
  const before = Date.now();
  const got = systemClock.now().getTime();
  const after = Date.now();
  expect(got).toBeGreaterThanOrEqual(before);
  expect(got).toBeLessThanOrEqual(after);
});

test('TC-069 JST の日付は UTC 15:00 で変わる', () => {
  expect(jstDateOf(new Date('2026-11-30T14:59:59.999Z'))).toBe('2026-11-30');
  expect(jstDateOf(new Date('2026-11-30T15:00:00.000Z'))).toBe('2026-12-01');
  expect(() => jstDateOf(new Date(Number.NaN))).toThrow(RangeError);
});

test('TC-069 web の経路は buildApp に渡した時計で時刻を読み、省くと本物の時計を使う', async () => {
  const clock = new FakeClock(START);
  app = buildApp({ clock });
  app.get('/__clock', async (request) => ({ now: request.server.clock.now().toISOString() }));
  await app.ready();
  expect(app.clock).toBe(clock);

  const first = await app.inject({ method: 'GET', url: '/__clock' });
  expect(first.json()).toEqual({ now: START });
  clock.advance(24 * HOUR);
  const second = await app.inject({ method: 'GET', url: '/__clock' });
  expect(second.json()).toEqual({ now: '2026-12-01T00:00:00.000Z' });
  await app.close();

  app = buildApp();
  await app.ready();
  expect(app.clock).toBe(systemClock);
});

test('TC-069 ジョブのハンドラは JobDeps で受け取った時計で時刻を読む', async () => {
  const clock = new FakeClock(START);
  const seen: string[] = [];
  const handler: JobHandler<{ label: string }> = async (payload, deps) => {
    seen.push(`${payload.label}@${deps.clock.now().toISOString()}`);
  };
  // 時計のほかの依存はこのテストでは読まないので、形だけの値を渡す（DB を開かない）。
  const deps = {
    clock,
    db: {} as JobDeps['db'],
    mail: new MockMailAdapter(),
    keys: {} as JobDeps['keys'],
    publicBaseUrl: 'https://town.example.invalid',
  } satisfies JobDeps;
  const job: JobMeta = { id: 'example-job', name: 'example-run', retryCount: 0, retryLimit: 0 };
  await handler({ label: 'example-run' }, deps, job);
  clock.advance(24 * HOUR + 1);
  await handler({ label: 'example-run' }, deps, job);
  expect(seen).toEqual([
    'example-run@2026-11-30T00:00:00.000Z',
    'example-run@2026-12-01T00:00:00.001Z',
  ]);
});
