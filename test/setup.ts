// テストの準備（YGO-076、.ai/environment.md §4.1 の 5・§4.2）。vitest.config.ts の setupFiles から、テストのファイルごとに動く。
// 1. テストの中から、ループバックと Unix ソケットのほかへの接続を、接続を開く前に失敗させる（roadmap.md A-07 の (4)）。
// 2. scripts/check.sh が起こした使い捨ての PostgreSQL に、ひな型の DB からファイルごとの DB を作り、DATABASE_URL を組み立てる。
// 使う依存は pg と Node.js の標準のモジュールだけ。
import { randomUUID } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import tls from 'node:tls';
import pg from 'pg';

// ---- 1. 外への接続を失敗させる（いちばん先に入れる）----

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1']);
const GUARD = Symbol.for('yuguregaoka.test.netGuard');

type Target = { path?: string; host?: string };

// connect の引数を整える。Node.js の内部の形（[options, cb] の配列）・オブジェクト・ポートの数・パスの文字列のどれでも読む。
function targetOf(args: unknown[]): Target {
  let first = args[0];
  if (Array.isArray(first)) first = first[0];
  if (first !== null && typeof first === 'object') {
    const o = first as { path?: unknown; host?: unknown };
    return {
      path: typeof o.path === 'string' ? o.path : undefined,
      host: typeof o.host === 'string' ? o.host : undefined,
    };
  }
  if (typeof first === 'number' || (typeof first === 'string' && /^\d+$/.test(first))) {
    const second = args[1];
    if (typeof second === 'string') return { host: second };
    if (second !== null && typeof second === 'object') {
      const h = (second as { host?: unknown }).host;
      return { host: typeof h === 'string' ? h : undefined };
    }
    return {};
  }
  if (typeof first === 'string') return { path: first };
  return {};
}

function assertAllowed(args: unknown[]): void {
  const t = targetOf(args);
  if (t.path) return;
  const host = (t.host ?? 'localhost').replace(/^\[(.*)\]$/, '$1');
  if (LOOPBACK.has(host)) return;
  throw new Error(`テストの中から外への接続は許していない: ${host}`);
}

const g = globalThis as Record<symbol, unknown>;
if (!g[GUARD]) {
  g[GUARD] = true;
  const socketConnect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
    assertAllowed(args);
    return (socketConnect as (...a: unknown[]) => net.Socket).apply(this, args);
  } as typeof net.Socket.prototype.connect;
  const tlsConnect = tls.connect;
  tls.connect = function (...args: unknown[]) {
    assertAllowed(args);
    return (tlsConnect as (...a: unknown[]) => tls.TLSSocket).apply(tls, args);
  } as typeof tls.connect;
  syncBuiltinESMExports();
}

// ---- 2. ファイルごとの DB ----

const socketDir = process.env.YGO_TEST_PG_SOCKET_DIR;
const template = process.env.YGO_TEST_PG_TEMPLATE;
if (!socketDir || !template) {
  throw new Error(
    'YGO_TEST_PG_SOCKET_DIR と YGO_TEST_PG_TEMPLATE がない: テストは sh scripts/check.sh から動かす',
  );
}

const dbName = `ygo_test_${randomUUID().replace(/-/g, '')}`;
const admin = new pg.Client({ host: socketDir, port: 5432, user: 'postgres', database: 'postgres' });
await admin.connect();
try {
  await admin.query(
    `CREATE DATABASE ${admin.escapeIdentifier(dbName)} TEMPLATE ${admin.escapeIdentifier(template)}`,
  );
} finally {
  await admin.end();
}

// ---- 3. DATABASE_URL（[assumed]）----
// ソケットのディレクトリを host の問い合わせの値に入れる。DB は消さない（クラスタごと check.sh の片付けで消える）。
const url = `postgresql://postgres@localhost:5432/${dbName}?host=${encodeURIComponent(socketDir)}`;
process.env.DATABASE_URL = url;

// 段が動いているかの自己確かめ（テストではない）: その URL で繋いだ先が、作った DB であること。
const self = new pg.Client({ connectionString: url });
await self.connect();
try {
  const r = await self.query<{ db: string }>('SELECT current_database() AS db');
  if (r.rows[0]?.db !== dbName) {
    throw new Error(`DATABASE_URL の繋ぎ先が ${String(r.rows[0]?.db)} で、作った ${dbName} と違う`);
  }
} finally {
  await self.end();
}
