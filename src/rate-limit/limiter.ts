// 流量の制限の部品（YGO-093、ADR-0088 の D1・D3・security.md §3.5、表は db.md §2 rate_limit_buckets）。
// 経路は buildApp の rateLimiter で受け取り、認証なしの経路は最初に、認証の要る経路は認証のすぐあとに呼ぶ。
// つないだ経路: POST /api/v1/registrations（YGO-094）・POST /api/v1/sessions（YGO-095）・
// POST /api/v1/session-tokens（ログインと同じ規則で合わせて数える、YGO-157）・
// GET /api/v1/profiles/{address}（YGO-110）・PATCH /api/v1/me（既定の規則 'default'、YGO-110）・
// GET /api/v1/me（既定の規則 'default'、YGO-125）・PUT /api/v1/me/email と PUT /api/v1/me/password（YGO-124）・
// GET /api/v1/sessions と DELETE /api/v1/sessions/{id}（既定の規則 'default'、YGO-116）・
// POST /api/v1/sessions/current/reauthentication（YGO-115）・DELETE /api/v1/sessions/current（既定の規則 'default'、YGO-115）・
// POST /api/v1/email-verifications（YGO-097）・POST /api/v1/email-verification-requests と
// POST /api/v1/password-reset-requests（どちらも IP とメールアドレスの 2 回に分けて数える、YGO-120）・
// POST /api/v1/password-resets（YGO-121）・GET /api/v1/addresses/candidates（YGO-137）・
// GET /api/v1/addresses/occupancy（候補と規則 addresses_ip を共有する、YGO-117）。
// ほかの経路は使う FR のチケットがつなぐ。
// - 数えは本来の処理とは別に、渡したプール（pg.Pool）の 1 文で先に書く。呼ぶ側のトランザクションが戻っても残る。
// - 上限を超えた要求も数える。1 つの要求に当たる規則はすべて数え、どれか 1 つでも超えたら limited。
// - 主体は平文で持たず、HMAC-SHA-256(hmacKey, "<規則の名前>:<主体>") の 32 バイトを key にする。
// - 形の外の入力は RateLimitError で断り、1 行も書かない。メッセージに値を出さない。
import { createHmac } from 'node:crypto';
import net from 'node:net';
import type { FastifyReply } from 'fastify';
import type { Clock } from '../clock.js';
import { RATE_LIMIT_ROUTES, type RateLimitRule, type RateLimitSubject } from './rules.js';

export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RateLimitError';
  }
}

// pg.Pool の query だけを使う（1 文ごとに自分の接続で自動で COMMIT される）。
export interface RateLimitDb {
  query<R extends Record<string, unknown>>(text: string, values?: unknown[]): Promise<{ rows: R[] }>;
}

export interface RateLimitInput {
  ip?: string;
  email?: string;
  residentId?: string;
}

export type RateLimitResult = { limited: false } | { limited: true; rule: RateLimitRule };

export interface RateLimitHitOptions {
  // 指定すれば、経路の規則のうち主体の種類がこの中にあるものだけを数える（ないときはすべて）。当たる規則がなければ
  // 何も書かずに limited: false。数える規則の主体がなければ RateLimitError のまま。
  // ログイン（YGO-095）は本文を読む前に ['ip']、本文に email があれば ['email'] で、1 つの要求を 2 回に分けて数える。
  subjects?: readonly RateLimitSubject[];
}

export interface RateLimiter {
  hit(route: string, input: RateLimitInput, options?: RateLimitHitOptions): Promise<RateLimitResult>;
}

export interface RateLimiterDeps {
  db: RateLimitDb;
  clock: Clock;
  // config.rateLimitHmacKey（RATE_LIMIT_HMAC_KEY、environment.md §8.1）。
  hmacKey: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// IPv6 の 8 つの 16 ビットの組に広げる。形の外なら undefined。
function ipv6Groups(ip: string): number[] | undefined {
  let s = ip;
  // 末尾の IPv4 の形（::ffff:192.0.2.1 など）は 16 進の 2 つの組に書き換える。
  const lastColon = s.lastIndexOf(':');
  const last = s.slice(lastColon + 1);
  if (last.includes('.')) {
    if (!net.isIPv4(last)) return undefined;
    const o = last.split('.').map(Number);
    s = `${s.slice(0, lastColon + 1)}${((o[0]! << 8) | o[1]!).toString(16)}:${((o[2]! << 8) | o[3]!).toString(16)}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return undefined;
  const parse = (part: string): number[] =>
    part === '' ? [] : part.split(':').map((h) => (/^[0-9a-f]{1,4}$/i.test(h) ? parseInt(h, 16) : NaN));
  const head = parse(halves[0]!);
  const back = halves.length === 2 ? parse(halves[1]!) : [];
  const fill = 8 - head.length - back.length;
  if (halves.length === 1 ? fill !== 0 : fill < 0) return undefined;
  const groups = [...head, ...new Array<number>(halves.length === 2 ? fill : 0).fill(0), ...back];
  if (groups.length !== 8 || groups.some((g) => !Number.isInteger(g) || g < 0 || g > 0xffff)) return undefined;
  return groups;
}

// 数える IP の主体にそろえる（ADR-0088 の D3）。IPv4 はアドレスごと、IPv6 は /64 にまとめる。
// IPv4 射影の IPv6（::ffff:a.b.c.d）は IPv4 として数える [assumed]。ゾーン（%…）は外す [assumed]。
export function normalizeIp(ip: string): string | undefined {
  if (net.isIPv4(ip)) return ip;
  if (!net.isIPv6(ip)) return undefined;
  const g = ipv6Groups(ip.replace(/%.*$/, ''));
  if (!g) return undefined;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return [g[6]! >> 8, g[6]! & 0xff, g[7]! >> 8, g[7]! & 0xff].join('.');
  }
  return `${g
    .slice(0, 4)
    .map((x) => x.toString(16))
    .join(':')}::/64`;
}

function subjectOf(rule: RateLimitRule, input: RateLimitInput): string {
  const ip = (): string => {
    if (typeof input.ip !== 'string' || input.ip === '') {
      throw new RateLimitError(`規則 ${rule.name} の主体の IP がない`);
    }
    const n = normalizeIp(input.ip);
    if (n === undefined) throw new RateLimitError(`規則 ${rule.name} の主体の IP が IP の形でない`);
    return n;
  };
  const resident = (): string => {
    if (typeof input.residentId !== 'string' || !UUID_RE.test(input.residentId)) {
      throw new RateLimitError(`規則 ${rule.name} の主体の住民 ID がないか UUID の形でない`);
    }
    return input.residentId.toLowerCase();
  };
  switch (rule.subject) {
    case 'ip':
      return ip();
    case 'email':
      if (typeof input.email !== 'string' || input.email.trim() === '') {
        throw new RateLimitError(`規則 ${rule.name} の主体のメールアドレスがない`);
      }
      return input.email.toLowerCase();
    case 'resident':
      return resident();
    case 'resident_or_ip':
      return input.residentId === undefined ? ip() : resident();
  }
}

// 窓の始まり: UNIX 時刻 0 から窓の幅で切り下げる。1 日の窓は UTC の 0 時で区切る [assumed]。
export function windowStartOf(now: Date, windowSeconds: number): Date {
  const w = windowSeconds * 1000;
  return new Date(Math.floor(now.getTime() / w) * w);
}

export function rateLimitKey(hmacKey: string, ruleName: string, subject: string): Buffer {
  return createHmac('sha256', hmacKey).update(`${ruleName}:${subject}`, 'utf8').digest();
}

export function createRateLimiter(deps: RateLimiterDeps): RateLimiter {
  if (typeof deps.hmacKey !== 'string' || deps.hmacKey === '') {
    throw new RateLimitError('流量の制限の HMAC の鍵が空（RATE_LIMIT_HMAC_KEY）');
  }
  const { db, clock, hmacKey } = deps;
  return {
    async hit(route, input, options = {}) {
      if (!Object.hasOwn(RATE_LIMIT_ROUTES, route)) {
        throw new RateLimitError('流量の制限の規則がない経路');
      }
      const { subjects } = options;
      const rules = RATE_LIMIT_ROUTES[route]!.filter((rule) => subjects === undefined || subjects.includes(rule.subject));
      if (rules.length === 0) return { limited: false };
      const now = clock.now();
      // 書く前にすべての主体を確かめる（形の外なら 1 行も書かない）。
      const items = rules.map((rule) => ({
        rule,
        key: rateLimitKey(hmacKey, rule.name, subjectOf(rule, input)),
        windowStart: windowStartOf(now, rule.windowSeconds),
      }));
      // 同時の要求どうしで行のロックの順をそろえる [assumed]。
      const ordered = [...items].sort((a, b) => Buffer.compare(a.key, b.key));
      const values: unknown[] = [now];
      const tuples = ordered.map((it) => {
        values.push(it.key, it.windowStart);
        return `($${values.length - 1}, $${values.length}, 1, $1)`;
      });
      const r = await db.query<{ key: Buffer; count: number }>(
        `INSERT INTO rate_limit_buckets (key, window_start, count, updated_at)
         VALUES ${tuples.join(', ')}
         ON CONFLICT (key, window_start) DO UPDATE
           SET count = rate_limit_buckets.count + 1, updated_at = EXCLUDED.updated_at
         RETURNING key, count`,
        values,
      );
      const counts = new Map(r.rows.map((row) => [Buffer.from(row.key).toString('hex'), Number(row.count)]));
      for (const it of items) {
        const c = counts.get(it.key.toString('hex'));
        if (c === undefined) throw new RateLimitError(`規則 ${it.rule.name} の数えが返らない`);
        if (c > it.rule.limit) return { limited: true, rule: it.rule };
      }
      return { limited: false };
    },
  };
}

// 429 rate_limited を返す（api.md §5）。残りの回数・窓の終わり・Retry-After は返さない（ADR-0088 の D1）。
// 文面は [assumed]。
export const RATE_LIMITED_MESSAGE = '操作が続いたため、しばらく受け付けられません。時間をおいてからもう一度お試しください。';

export function replyRateLimited(reply: FastifyReply): FastifyReply {
  return reply.code(429).send({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
}
