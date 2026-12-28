import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { FAKE_KEY_PREFIX } from '../src/adapters/keys/index.js';
import { ConfigError, type Env } from '../src/config.js';
import { QueueInstallError, installQueues } from '../src/jobs/install.js';
import { M1_QUEUES } from '../src/jobs/queues.js';
import { startWeb } from '../src/server.js';
import { buildWorker } from '../src/worker.js';

// TC-154（FR-010, FR-091、結合）: web と worker の入口が、起動のたびに pg-boss のスキーマとキューを入れる
// （YGO-231、gaps.md G-088、async.md §5、environment.md §3.2）。何度起動しても・同時に起動しても失敗せず、
// 設定の誤りでは接続を開かず、失敗のメッセージに DB の接続の文字列を出さず、起動のコマンドで import の全体が読めること。
// ポートは開かない。DATABASE_URL は test/setup.ts がファイルごとの DB を指して組み立てる。値はどれも偽の値。

const MARKER = 'EXAMPLE_MARKER_DO_NOT_USE';
const P = 'TC-154 入口がスキーマとキューを入れる';
const url = (): string => process.env.DATABASE_URL!;

function commonEnv(): Record<string, string> {
  return {
    APP_ENV: 'test',
    DATABASE_URL: url(),
    LETTER_KEYRING: `${FAKE_KEY_PREFIX}:letter:1`,
    LETTER_KEY_CURRENT_VERSION: '1',
    EMAIL_KEYRING: `${FAKE_KEY_PREFIX}:email:1`,
    EMAIL_KEY_CURRENT_VERSION: '1',
  };
}

function webEnv(over: Record<string, string | undefined> = {}): Env {
  return {
    ...commonEnv(),
    SESSION_SIGNING_KEY: `${FAKE_KEY_PREFIX}:session`,
    RESET_TOKEN_SIGNING_KEY: `${FAKE_KEY_PREFIX}:reset`,
    RATE_LIMIT_HMAC_KEY: `${FAKE_KEY_PREFIX}:rate`,
    EMAIL_HMAC_KEYRING: `${FAKE_KEY_PREFIX}:email_hmac:1`,
    EMAIL_HMAC_KEY_CURRENT_VERSION: '1',
    ...over,
  };
}

function workerEnv(over: Record<string, string | undefined> = {}): Env {
  return { ...commonEnv(), PUBLIC_BASE_URL: 'https://town.example.invalid', ...over };
}

let client: pg.Client;

beforeAll(async () => {
  client = new pg.Client({ connectionString: url() });
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

beforeEach(async () => {
  await client.query('DROP SCHEMA IF EXISTS pgboss CASCADE');
});

interface QueueRow {
  name: string;
  policy: string;
  retry_limit: number;
  retry_delay: number | null;
  retry_backoff: boolean;
  expire_seconds: number;
}

async function queueRows(): Promise<QueueRow[]> {
  const r = await client.query<QueueRow>(
    'SELECT name, policy, retry_limit, retry_delay, retry_backoff, expire_seconds FROM pgboss.queue ORDER BY name',
  );
  return r.rows;
}

async function schemaExists(): Promise<boolean> {
  const r = await client.query(`SELECT 1 FROM information_schema.schemata WHERE schema_name = 'pgboss'`);
  return r.rowCount === 1;
}

describe('web と worker の入口でスキーマとキューを入れる', () => {
  test(`${P} スキーマを消したあとの startWeb がキューを作り、2 回目も通る`, async () => {
    const first = await startWeb({ env: webEnv() });
    await first.close();
    const rows = await queueRows();
    expect(rows.map((r) => r.name)).toEqual(Object.keys(M1_QUEUES).sort());
    for (const row of rows) {
      const s = M1_QUEUES[row.name as keyof typeof M1_QUEUES];
      expect(row.policy).toBe(s.policy);
      expect(row.retry_limit).toBe(s.retryLimit);
      expect(row.retry_backoff).toBe(s.retryBackoff);
      expect(row.retry_delay).toBe(s.retryDelay ?? null);
      expect(row.expire_seconds).toBe(s.expireInSeconds);
    }

    const second = await startWeb({ env: webEnv() });
    await second.close();
    expect((await queueRows()).map((r) => r.name)).toEqual(Object.keys(M1_QUEUES).sort());
  });

  test(`${P} web と worker を同時に起動しても、続けて起動し直しても通り、J14 を積める`, async () => {
    const [web, worker] = await Promise.all([
      startWeb({ env: webEnv() }),
      buildWorker({ env: workerEnv(), handlers: {}, supervise: false }),
    ]);
    await web.close();
    await worker.stop();

    const again = await buildWorker({ env: workerEnv(), handlers: {}, supervise: false });
    try {
      expect((await queueRows()).map((r) => r.name)).toEqual(Object.keys(M1_QUEUES).sort());
      const { createEnqueue } = await import('../src/jobs/enqueue.js');
      const { default: PgBoss } = await import('pg-boss');
      const boss = new PgBoss({ connectionString: url(), migrate: false, supervise: false, schedule: false });
      const id = await createEnqueue(boss)(client, { name: 'retention.purge', date: '2026-12-01' });
      expect(id).toEqual(expect.any(String));
    } finally {
      await again.stop();
    }
  });

  test(`${P} 相手のプロセスの秘密があると ConfigError で止まり、スキーマを作らない`, async () => {
    await expect(startWeb({ env: webEnv({ LLM_API_KEY: `${FAKE_KEY_PREFIX}:llm` }) })).rejects.toBeInstanceOf(ConfigError);
    await expect(
      buildWorker({ env: workerEnv({ SESSION_SIGNING_KEY: `${FAKE_KEY_PREFIX}:session` }), handlers: {} }),
    ).rejects.toBeInstanceOf(ConfigError);
    expect(await schemaExists()).toBe(false);
  });

  test(`${P} DB に繋げないと QueueInstallError で、メッセージに接続の文字列も目印も出ない`, async () => {
    const bad = new URL(url());
    bad.pathname = `/${MARKER.toLowerCase()}`;
    bad.password = MARKER;
    let caught: unknown;
    try {
      await installQueues(bad.toString());
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(QueueInstallError);
    const message = (caught as Error).message;
    expect(message).not.toContain(MARKER);
    expect(message).not.toContain(MARKER.toLowerCase());
    expect(message).not.toContain('postgres');
    expect(message).not.toContain(bad.host);
  });

  test(`${P} environment.md の起動のコマンドが、ある入口とフックを指す`, () => {
    const env = readFileSync('.ai/environment.md', 'utf8');
    for (const entry of ['src/server.ts', 'src/worker.ts']) {
      expect(env).toContain(`node --import ./scripts/node-ts-hooks.mjs ${entry}`);
      expect(existsSync(entry)).toBe(true);
    }
    expect(existsSync('scripts/node-ts-hooks.mjs')).toBe(true);
  });

  test(`${P} CLOCK_OFFSET の秒数だけ、入口の時計が実時間からずれる`, async () => {
    const offset = 3600;
    const before = Date.now();
    const w = await buildWorker({ env: { ...workerEnv(), CLOCK_OFFSET: String(offset) }, handlers: {}, supervise: false });
    try {
      const diff = w.deps.clock.now().getTime() - before;
      expect(diff).toBeGreaterThanOrEqual(offset * 1000);
      expect(diff).toBeLessThan(offset * 1000 + 60_000);
    } finally {
      await w.stop();
    }
  });

  test(`${P} 起動のコマンドの node で入口を import でき、import しただけでは待ち受けない`, () => {
    const code = [
      "await import('./src/server.ts');",
      "await import('./src/worker.ts');",
      "console.log('ok');",
    ].join('\n');
    const r = spawnSync(
      process.execPath,
      ['--import', './scripts/node-ts-hooks.mjs', '--input-type=module', '-e', code],
      { env: { PATH: process.env.PATH ?? '' }, encoding: 'utf8', timeout: 30_000 },
    );
    expect({ status: r.status, stdout: r.stdout.trim(), stderr: r.stderr }).toEqual({
      status: 0,
      stdout: 'ok',
      stderr: '',
    });
  });
});
