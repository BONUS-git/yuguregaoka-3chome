import { randomUUID } from 'node:crypto';
import type { LightMyRequestResponse } from 'fastify';
import { describe, expect, test } from 'vitest';
import { formatAddress } from '../src/domain/addresses/pool.js';
import { emailHmac } from '../src/domain/auth/email.js';
import { ADDRESS_CONFLICT_BODY } from '../src/http/errors.js';
import type { Enqueue } from '../src/jobs/enqueue.js';
import {
  type TestApp,
  buildTestApp,
  countRows,
  mailJobs,
  newTestIp,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { hasAddressRow, residentAt } from './helpers/registrations.js';

// TC-006（FR-003、結合）: 同じ住所への登録が同時に来ると、1 つだけが 201 で、ほかは 409（ADDRESS_CONFLICT_BODY）。
// 負けた側の residents・credentials・tenancies・auth_tokens の行も J18 `mail.send` も残らない（A-12、YGO-109）。
// 決めるのは DB の一意の制約（addresses.address_text の INSERT … ON CONFLICT DO NOTHING、ADR-0082 の D3）。
// 同時にするため、勝つ側を J18 を積む口（住所の INSERT のあと・同じトランザクションの中）で止め、負ける側が
// 住所の行のロックを待つのを pg_stat_activity で確かめてから進める [assumed]。
// 守り（security.md §3.5）: 登録の流量の制限（IP ごとに 3 回／1 時間・10 回／1 日）は同時の要求でも欠けずに数え、
// 429 は rate_limited で Retry-After を返さない。本文が正しくない要求は 400 で住所を押さえない。
// 値は偽物（架空の街の住所・example.invalid のアドレス・文書用の範囲の IP・偽の鍵）。

const TIMEOUT = 30_000;
const LOCK_WAIT_LIMIT_MS = 10_000;

function fakeEmail(): string {
  return `resident-${randomUUID()}@example.invalid`;
}

function body(address: string, over: Parameters<typeof registrationBody>[1] = {}) {
  return registrationBody(address, { email: fakeEmail(), ...over });
}

/** 最初の呼び出しだけを止める積む口。reached で止まったことを知り、release で進める。 */
function gatedEnqueue(opts: { failAfterRelease?: boolean } = {}) {
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  let entered!: () => void;
  const reached = new Promise<void>((r) => {
    entered = r;
  });
  let calls = 0;
  const wrap =
    (real: Enqueue): Enqueue =>
    async (tx, job) => {
      calls += 1;
      if (calls === 1) {
        entered();
        await gate;
        if (opts.failAfterRelease) throw new Error('積む口の偽の失敗（TC-006）');
      }
      return real(tx, job);
    };
  return { wrap, release, reached };
}

/** このファイルの DB で、住所の INSERT が行のロックを待っている接続が n 件になるまで待つ。 */
async function waitForLockWait(t: TestApp, n: number): Promise<void> {
  const deadline = Date.now() + LOCK_WAIT_LIMIT_MS;
  for (;;) {
    const r = await t.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'
         AND query LIKE 'INSERT INTO addresses%'`,
    );
    if (r.rows[0]!.n >= n) return;
    if (Date.now() > deadline) throw new Error(`住所の INSERT のロックを待つ接続が ${n} 件にならない`);
    await new Promise((r2) => setTimeout(r2, 10));
  }
}

async function snapshot(t: TestApp): Promise<{ rows: Record<string, number>; jobs: number }> {
  return { rows: await countRows(t.db), jobs: (await mailJobs(t.db)).length };
}

function plusOne(rows: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v + 1]));
}

async function credentialsOf(t: TestApp, email: string): Promise<string[]> {
  const h = emailHmac(email, t.keys.emailHmac);
  const r = await t.db.query<{ resident_id: string }>(
    'SELECT resident_id FROM credentials WHERE email_hmac_key_version = $1 AND email_hmac = $2',
    [h.version, h.value],
  );
  return r.rows.map((x) => x.resident_id);
}

function codeOf(res: LightMyRequestResponse): string {
  return (res.json() as { error: { code: string } }).error.code;
}

function expectConflict(res: LightMyRequestResponse): void {
  expect(res.statusCode).toBe(409);
  expect(res.rawPayload.equals(Buffer.from(ADDRESS_CONFLICT_BODY, 'utf8'))).toBe(true);
  expect(res.headers['set-cookie']).toBeUndefined();
}

async function withApp(opts: Parameters<typeof buildTestApp>[0], fn: (t: TestApp) => Promise<void>): Promise<void> {
  const t = await buildTestApp(opts);
  try {
    await fn(t);
  } finally {
    await t.close();
  }
}

describe('TC-006 同じ住所への同時の登録', () => {
  test(
    'TC-006 先の登録が住所を押さえている間に来た登録はロックを待ち、先が確定すると 409 で、負けた側の行も J18 も残らない',
    async () => {
      const gated = gatedEnqueue();
      await withApp({ enqueue: gated.wrap }, async (t) => {
        const address = formatAddress(2, 5);
        const a = body(address);
        const b = body(address);
        const before = await snapshot(t);

        const pa = postRegistration(t, a);
        await gated.reached;
        const pb = postRegistration(t, b);
        await waitForLockWait(t, 1);
        gated.release();
        const [ra, rb] = await Promise.all([pa, pb]);

        expect(ra.statusCode).toBe(201);
        expect(ra.json()).toEqual({ status: 'accepted' });
        expectConflict(rb);
        expect(rb.headers['cache-control']).toBe('no-store');

        const after = await snapshot(t);
        expect(after.rows).toEqual(plusOne(before.rows));
        expect(after.jobs).toBe(before.jobs + 1);

        // 負けた側のメールアドレスの credentials はなく、住所の住民も J18 が指すトークンの住民も勝った側。
        expect(await credentialsOf(t, b.email)).toEqual([]);
        const winner = await credentialsOf(t, a.email);
        expect(winner).toHaveLength(1);
        expect(await residentAt(t.db, address)).toBe(winner[0]);
        const job = (await mailJobs(t.db)).at(-1)!;
        const tok = await t.db.query<{ resident_id: string }>('SELECT resident_id FROM auth_tokens WHERE id = $1', [
          job.data.auth_token_id,
        ]);
        expect(tok.rows).toEqual([{ resident_id: winner[0] }]);
      });
    },
    TIMEOUT,
  );

  test(
    'TC-006 先の登録が住所の INSERT のあとで戻ると、待っていた登録が 201 になり住所を得る（決めるのは DB の制約）',
    async () => {
      const gated = gatedEnqueue({ failAfterRelease: true });
      await withApp({ enqueue: gated.wrap }, async (t) => {
        const address = formatAddress(2, 6);
        const a = body(address);
        const b = body(address);
        const before = await snapshot(t);

        const pa = postRegistration(t, a);
        await gated.reached;
        const pb = postRegistration(t, b);
        await waitForLockWait(t, 1);
        gated.release();
        const [ra, rb] = await Promise.all([pa, pb]);

        expect(ra.statusCode).toBe(500);
        expect(codeOf(ra)).toBe('internal');
        expect(rb.statusCode).toBe(201);

        const after = await snapshot(t);
        expect(after.rows).toEqual(plusOne(before.rows));
        expect(after.jobs).toBe(before.jobs + 1);
        expect(await credentialsOf(t, a.email)).toEqual([]);
        const winner = await credentialsOf(t, b.email);
        expect(winner).toHaveLength(1);
        expect(await residentAt(t.db, address)).toBe(winner[0]);
      });
    },
    TIMEOUT,
  );

  test(
    'TC-006 同じ住所へ別々の IP から 5 件を同時に送ると 201 は 1 件だけで、残りは同じ本文の 409 で、行も J18 も 1 つずつ',
    async () => {
      await withApp({}, async (t) => {
        const address = formatAddress(3, 7);
        const before = await snapshot(t);
        const res = await Promise.all(Array.from({ length: 5 }, () => postRegistration(t, body(address))));
        expect(res.map((r) => r.statusCode).sort()).toEqual([201, 409, 409, 409, 409]);
        for (const r of res.filter((x) => x.statusCode === 409)) expectConflict(r);
        const after = await snapshot(t);
        expect(after.rows).toEqual(plusOne(before.rows));
        expect(after.jobs).toBe(before.jobs + 1);
      });
    },
    TIMEOUT,
  );

  test(
    'TC-006 守り: 同じ IP からの同時の 4 件は流量の制限（3 回／1 時間）を欠けずに数え、4 件目は 429 で、続く要求も何も作らない',
    async () => {
      await withApp({}, async (t) => {
        const ip = newTestIp();
        const address = formatAddress(4, 9);
        const before = await snapshot(t);
        const res = await Promise.all(Array.from({ length: 4 }, () => postRegistration(t, body(address), ip)));
        expect(res.map((r) => r.statusCode).sort()).toEqual([201, 409, 409, 429]);
        const limited = res.find((r) => r.statusCode === 429)!;
        expect(codeOf(limited)).toBe('rate_limited');
        expect(limited.headers['retry-after']).toBeUndefined();
        const afterBurst = await snapshot(t);
        expect(afterBurst.rows).toEqual(plusOne(before.rows));
        expect(afterBurst.jobs).toBe(before.jobs + 1);

        // 同じ IP から別の空いた住所へ送っても 429 で、何も作らず住所も押さえない。
        const other = formatAddress(4, 10);
        const next = await postRegistration(t, body(other), ip);
        expect(next.statusCode).toBe(429);
        expect(codeOf(next)).toBe('rate_limited');
        expect(await hasAddressRow(t.db, other)).toBe(false);
        expect(await snapshot(t)).toEqual(afterBurst);
      });
    },
    TIMEOUT,
  );

  test(
    'TC-006 守り: 偽の時計で 1 時間の窓を進めながら同じ IP から送ると、11 回目は流量の制限（10 回／1 日）で 429 で、何も作らない',
    async () => {
      await withApp({}, async (t) => {
        const ip = newTestIp();
        // TEST_START は UTC の 0 時で、1 日の窓の頭。3 時間進めても同じ 1 日の窓に入る。
        const hour = 60 * 60 * 1000;
        const before = await snapshot(t);
        let gou = 1;
        for (let h = 0; h < 4; h++) {
          if (h > 0) t.clock.advance(hour);
          const n = h < 3 ? 3 : 1; // 3+3+3+1 = 10 回。どの 1 時間の窓も 3 回を超えない。
          for (let i = 0; i < n; i++) {
            const res = await postRegistration(t, body(formatAddress(6, gou++)), ip);
            expect(res.statusCode).toBe(201);
          }
        }
        const afterTen = await snapshot(t);
        expect(afterTen.jobs).toBe(before.jobs + 10);

        // 11 回目: 今の 1 時間の窓では 2 回目（3 回／1 時間の内）だが、1 日では 11 回目なので 429。
        const address = formatAddress(6, gou);
        const eleventh = await postRegistration(t, body(address), ip);
        expect(eleventh.statusCode).toBe(429);
        expect(codeOf(eleventh)).toBe('rate_limited');
        expect(eleventh.headers['retry-after']).toBeUndefined();
        expect(await hasAddressRow(t.db, address)).toBe(false);
        expect(await snapshot(t)).toEqual(afterTen);

        // 別の IP からは同じ住所へ登録できる（押さえていない）。
        const other = await postRegistration(t, body(address), newTestIp());
        expect(other.statusCode).toBe(201);
      });
    },
    TIMEOUT,
  );

  test(
    'TC-006 断る条件: 本文が正しくない要求と正しい要求が同時に来ると 400 と 201 で、400 の要求は住所を押さえない',
    async () => {
      await withApp({}, async (t) => {
        const address = formatAddress(5, 11);
        const before = await snapshot(t);
        const bad = body(address, { birthday: '02-30' });
        const good = body(address);
        const [rBad, rGood] = await Promise.all([postRegistration(t, bad), postRegistration(t, good)]);
        expect(rBad.statusCode).toBe(400);
        expect(codeOf(rBad)).toBe('validation_failed');
        expect(rGood.statusCode).toBe(201);
        expect(await credentialsOf(t, bad.email)).toEqual([]);
        const winner = await credentialsOf(t, good.email);
        expect(await residentAt(t.db, address)).toBe(winner[0]);
        const after = await snapshot(t);
        expect(after.rows).toEqual(plusOne(before.rows));
        expect(after.jobs).toBe(before.jobs + 1);
      });
    },
    TIMEOUT,
  );
});
