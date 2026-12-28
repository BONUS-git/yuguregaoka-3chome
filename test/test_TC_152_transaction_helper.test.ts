import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { rollbackWith, runTransaction, withTransaction } from '../src/db/transaction.js';

// TC-152（FR-010・FR-092、結合）: トランザクションの共通の関数 `withTransaction`・`runTransaction`（YGO-228、G-124）。
// - work が値を返すと COMMIT・`rollbackWith(値)` を返すと ROLLBACK して値を返す・投げると ROLLBACK して同じ例外を投げなおす。
//   どれも接続はプールに戻る。
// - ROLLBACK に失敗した接続（DB の側で切られた接続・ROLLBACK だけが失敗する接続）は、プールに戻さず捨てる。
// - 接続が取れないときは、同じ例外を投げ、work を呼ばない。
// - BEGIN・COMMIT・ROLLBACK を書くのは src/db/transaction.ts だけで、前の 9 か所がこの関数を使う。
// DATABASE_URL は test/setup.ts がファイルごとの DB を指して組み立てる。値はどれも偽の値。

let pool: pg.Pool;
let outside: pg.Client;

beforeAll(async () => {
  outside = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await outside.connect();
  await outside.query('CREATE TABLE tc152_rows (v text NOT NULL)');
  pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
});

afterAll(async () => {
  await pool.end();
  await outside.end();
});

async function outsideHas(v: string): Promise<boolean> {
  const r = await outside.query('SELECT 1 FROM tc152_rows WHERE v = $1', [v]);
  return r.rows.length > 0;
}

async function backendPid(client: pg.Pool | pg.PoolClient): Promise<number> {
  const r = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
  return r.rows[0]!.pid;
}

describe('TC-152 transaction helper', () => {
  test('work が値を返すと COMMIT し、ほかの接続から行が見える', async () => {
    const out = await withTransaction<string>(pool, async (client) => {
      await client.query('INSERT INTO tc152_rows (v) VALUES ($1)', ['commit']);
      return 'done';
    });
    expect(out).toBe('done');
    expect(await outsideHas('commit')).toBe(true);
    expect(pool.totalCount).toBe(1);
    expect(pool.idleCount).toBe(1);
  });

  test('rollbackWith(値) を返すと値を返し、行は残らず、接続はプールに戻る', async () => {
    let pidInside = 0;
    const out = await withTransaction<string>(pool, async (client) => {
      pidInside = await backendPid(client);
      await client.query('INSERT INTO tc152_rows (v) VALUES ($1)', ['rollback-with']);
      return rollbackWith('business-failure');
    });
    expect(out).toBe('business-failure');
    expect(await outsideHas('rollback-with')).toBe(false);
    expect(pool.totalCount).toBe(1);
    expect(pool.idleCount).toBe(1);
    expect(await backendPid(pool)).toBe(pidInside);
  });

  test('work が投げると同じ例外を投げなおし、行は残らず、接続はプールに戻る', async () => {
    const boom = new Error('work failed');
    let pidInside = 0;
    await expect(
      withTransaction<void>(pool, async (client) => {
        pidInside = await backendPid(client);
        await client.query('INSERT INTO tc152_rows (v) VALUES ($1)', ['throw']);
        throw boom;
      }),
    ).rejects.toBe(boom);
    expect(await outsideHas('throw')).toBe(false);
    expect(pool.totalCount).toBe(1);
    expect(pool.idleCount).toBe(1);
    expect(await backendPid(pool)).toBe(pidInside);
  });

  test('DB の側で切られた接続は、work の例外を投げなおし、プールに戻さず捨てる', async () => {
    let pidInside = 0;
    let workError: unknown;
    try {
      await withTransaction<void>(pool, async (client) => {
        // 切られた接続の 'error' の通知で落ちないようにする。
        client.on('error', () => {});
        pidInside = await backendPid(client);
        await client.query('INSERT INTO tc152_rows (v) VALUES ($1)', ['terminated']);
        await outside.query('SELECT pg_terminate_backend($1)', [pidInside]);
        // 切られるまでの短い間は通るので、失敗するまでくり返す。
        for (let i = 0; i < 100; i++) {
          await client.query('SELECT 1');
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        throw new Error('still alive');
      });
    } catch (e) {
      workError = e;
    }
    expect(workError).toBeInstanceOf(Error);
    expect((workError as Error).message).not.toBe('still alive');
    expect(pool.totalCount).toBe(0);
    const next = await pool.connect();
    try {
      expect(await backendPid(next)).not.toBe(pidInside);
      await next.query('SELECT 1');
    } finally {
      next.release();
    }
    expect(await outsideHas('terminated')).toBe(false);
  });

  test('rollbackWith のあとの ROLLBACK だけが失敗すると、接続を捨て、ROLLBACK の例外を投げる', async () => {
    const client = await pool.connect();
    client.on('error', () => {});
    const original = client.query.bind(client) as (...args: unknown[]) => Promise<unknown>;
    vi.spyOn(client, 'query').mockImplementation(((text: unknown, ...rest: unknown[]) =>
      text === 'ROLLBACK' ? Promise.reject(new Error('rollback boom')) : original(text, ...rest)) as never);
    const release = vi.spyOn(client, 'release');
    await expect(runTransaction<string>(client, async () => rollbackWith('x'))).rejects.toThrow('rollback boom');
    expect(release).toHaveBeenCalledTimes(1);
    expect(release.mock.calls[0]?.[0]).toBeTruthy();
    expect(pool.totalCount).toBe(0);
  });

  test('接続が取れないときは、同じ例外を投げ、work を呼ばない', async () => {
    const failure = new Error('no connection');
    const fake = { connect: () => Promise.reject(failure) } as unknown as pg.Pool;
    const work = vi.fn(async () => 'never');
    await expect(withTransaction(fake, work)).rejects.toBe(failure);
    expect(work).not.toHaveBeenCalled();
  });

  test('BEGIN・COMMIT・ROLLBACK を書くのは src/db/transaction.ts だけで、前の 9 か所の 8 ファイルがこの関数を使う', () => {
    const src = new URL('../src/', import.meta.url);
    const hits = sourceFiles(src)
      .filter((p) => p.endsWith('.ts') && /['"`]\s*(BEGIN|COMMIT|ROLLBACK)\s*['"`]/.test(readFileSync(p, 'utf8')))
      .map((p) => p.slice(src.pathname.length));
    expect(hits).toEqual(['db/transaction.ts']);
    for (const f of [
      'jobs/handlers/retention-purge.ts',
      'domain/auth/mail-token-request.ts',
      'domain/auth/password-reset.ts',
      'domain/auth/login.ts',
      'domain/auth/password-change.ts',
      'domain/auth/verify-email.ts',
      'domain/auth/email-change.ts',
      'domain/registrations/register.ts',
    ]) {
      expect(readFileSync(new URL(f, src), 'utf8'), f).toContain('db/transaction.js');
    }
  });
});

function sourceFiles(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sourceFiles(new URL(`${e.name}/`, dir)) : [new URL(e.name, dir).pathname],
  );
}
