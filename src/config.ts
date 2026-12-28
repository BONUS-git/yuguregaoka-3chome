// web と worker の環境変数の読み込み（YGO-082、.ai/environment.md §8.1）。
// 各プロセスは §8.1 の「読むプロセス」の列にある変数と、断るための相手のプロセスの秘密の名前だけを、
// 名前で 1 つずつ読む（env を列挙しない）。
// テストは env のオブジェクトを渡し、process.env を書き換えない。
// 必須・既定・任意の区分と値の形は [assumed]（environment.md §8.1 の箇条）。

import { isIP } from 'node:net';

export type Env =Readonly<Record<string, string | undefined>>;

export const APP_ENVS = ['development', 'test', 'staging', 'production'] as const;
export type AppEnv = (typeof APP_ENVS)[number];

// J18 mail.send が使うアダプタ（async.md §4 J18・ADR-0033）。設定がなければ mock。
export const MAIL_ADAPTERS = ['mock', 'smtp_local'] as const;
export type MailAdapterName = (typeof MAIL_ADAPTERS)[number];
export const DEFAULT_MAIL_ADAPTER: MailAdapterName = 'mock';

// ログの細かさの値 [assumed]（Fastify の pino の値）。既定は info（§8.1）。
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

// §8.1 の「読むプロセス」の列。
export const WEB_ENV_NAMES = [
  'APP_ENV',
  'DATABASE_URL',
  'SESSION_SIGNING_KEY',
  'RESET_TOKEN_SIGNING_KEY',
  'RATE_LIMIT_HMAC_KEY',
  'LETTER_KEYRING',
  'LETTER_KEY_CURRENT_VERSION',
  'EMAIL_KEYRING',
  'EMAIL_KEY_CURRENT_VERSION',
  'EMAIL_HMAC_KEYRING',
  'EMAIL_HMAC_KEY_CURRENT_VERSION',
  'KMS_KEY_ID',
  'OBJECT_STORAGE_BUCKET',
  'VAPID_PUBLIC_KEY',
  'PUSH_ALLOWED_HOSTS',
  'TRUST_PROXY',
  'CLOCK_OFFSET',
  'LOG_LEVEL',
] as const;

export const WORKER_ENV_NAMES = [
  'APP_ENV',
  'DATABASE_URL',
  'LETTER_KEYRING',
  'LETTER_KEY_CURRENT_VERSION',
  'EMAIL_KEYRING',
  'EMAIL_KEY_CURRENT_VERSION',
  'KMS_KEY_ID',
  'OBJECT_STORAGE_BUCKET',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'PUSH_ALLOWED_HOSTS',
  'MAIL_ADAPTER',
  'PUBLIC_BASE_URL',
  'SMTP_HOST',
  'SMTP_PORT',
  'LLM_API_KEY',
  'NEWS_SOURCE_CREDENTIALS',
  'MAIL_SERVICE_CREDENTIALS',
  'CLOCK_OFFSET',
  'LOG_LEVEL',
] as const;

// 相手のプロセスだけが持つ秘密。設定されていたら起動に失敗する（environment.md §8.1・security.md §6.1・roadmap.md A-07）。
export const WEB_FOREIGN_SECRET_NAMES = [
  'LLM_API_KEY',
  'VAPID_PRIVATE_KEY',
  'NEWS_SOURCE_CREDENTIALS',
  'MAIL_SERVICE_CREDENTIALS',
] as const;

export const WORKER_FOREIGN_SECRET_NAMES = [
  'SESSION_SIGNING_KEY',
  'RESET_TOKEN_SIGNING_KEY',
  'RATE_LIMIT_HMAC_KEY',
  'EMAIL_HMAC_KEYRING',
] as const;

type Proc = 'web' | 'worker';

// 相手の秘密が空でなく設定されていれば、名前だけを挙げる（値は出さない。空文字は設定なしと同じ）。
function foreignSecretProblems(env: Env, names: readonly string[], proc: Proc, other: Proc): string[] {
  const problems: string[] = [];
  for (const name of names) {
    const v = env[name];
    if (v !== undefined && v !== '') {
      problems.push(
        `${name} がある（${other} だけが持つ秘密で、${proc} には渡さない。environment.md §8.1・security.md §6.1）`,
      );
    }
  }
  return problems;
}

// 起動に失敗する理由をすべて集めて 1 回で投げる。メッセージに秘密の値は入れない。
export class ConfigError extends Error {
  readonly problems: readonly string[];
  constructor(proc: Proc, problems: readonly string[]) {
    super(`${proc} の環境変数の設定が正しくない:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

interface CommonConfig {
  appEnv: AppEnv;
  databaseUrl: string;
  letterKeyring: string;
  letterKeyCurrentVersion: number;
  emailKeyring: string;
  emailKeyCurrentVersion: number;
  kmsKeyId: string | undefined;
  objectStorageBucket: string | undefined;
  vapidPublicKey: string | undefined;
  pushAllowedHosts: readonly string[];
  clockOffsetSeconds: number | undefined;
  logLevel: LogLevel;
}

export interface WebConfig extends CommonConfig {
  sessionSigningKey: string;
  resetTokenSigningKey: string;
  rateLimitHmacKey: string;
  emailHmacKeyring: string;
  emailHmacKeyCurrentVersion: number;
  // 信じるプロキシの IP・CIDR（ADR-0124）。空なら X-Forwarded-For を信じない。
  trustProxy: readonly string[];
}

export interface WorkerConfig extends CommonConfig {
  mailAdapter: MailAdapterName;
  publicBaseUrl: string;
  vapidPrivateKey: string | undefined;
  smtpHost: string | undefined;
  smtpPort: number | undefined;
  llmApiKey: string | undefined;
  newsSourceCredentials: string | undefined;
  mailServiceCredentials: string | undefined;
}

function isTrustedProxyEntry(s: string): boolean {
  const slash = s.indexOf('/');
  if (slash === -1) return isIP(s) !== 0;
  const addr = s.slice(0, slash);
  const prefix = s.slice(slash + 1);
  const family = isIP(addr);
  if (family === 0 || !/^[0-9]+$/.test(prefix)) return false;
  // prefix 0 は全体（0.0.0.0/0・::/0）で、true と同じく誰の XFF も信じてしまうので断る。
  const n = Number(prefix);
  return n >= 1 && n <= (family === 4 ? 32 : 128);
}

class Reader<N extends string> {
  readonly problems: string[] = [];
  // 引数のプロパティは Node.js の型の除去で動かないので、フィールドを明示する（YGO-231）。
  private readonly env: Env;
  private readonly proc: Proc;
  constructor(env: Env, proc: Proc) {
    this.env = env;
    this.proc = proc;
  }

  // 空文字は設定なしと同じ。
  optional(name: N): string | undefined {
    const v = this.env[name];
    return v === undefined || v === '' ? undefined : v;
  }

  required(name: N): string {
    const v = this.optional(name);
    if (v === undefined) {
      this.problems.push(`${name} がない（${this.proc} の必須の変数、environment.md §8.1）`);
      return '';
    }
    return v;
  }

  version(name: N): number {
    const v = this.required(name);
    if (v === '') return 0;
    if (!/^[1-9][0-9]*$/.test(v)) {
      this.problems.push(`${name} は 1 以上の整数にする`);
      return 0;
    }
    return Number(v);
  }

  appEnv(name: N): AppEnv {
    const v = this.required(name);
    if (v === '') return 'test';
    if (!(APP_ENVS as readonly string[]).includes(v)) {
      this.problems.push(`${name} の値 "${v}" は受け付けない。受け付ける値: ${APP_ENVS.join(', ')}`);
      return 'test';
    }
    return v as AppEnv;
  }

  logLevel(name: N): LogLevel {
    const v = this.optional(name);
    if (v === undefined) return 'info';
    if (!(LOG_LEVELS as readonly string[]).includes(v)) {
      this.problems.push(`${name} の値 "${v}" は受け付けない。受け付ける値: ${LOG_LEVELS.join(', ')}（設定がなければ info）`);
      return 'info';
    }
    return v as LogLevel;
  }

  integer(name: N): number | undefined {
    const v = this.optional(name);
    if (v === undefined) return undefined;
    if (!/^-?[0-9]+$/.test(v)) {
      this.problems.push(`${name} は整数にする`);
      return undefined;
    }
    return Number(v);
  }

  port(name: N): number | undefined {
    const v = this.optional(name);
    if (v === undefined) return undefined;
    const n = /^[0-9]+$/.test(v) ? Number(v) : NaN;
    if (!(n >= 1 && n <= 65535)) {
      this.problems.push(`${name} は 1〜65535 の整数にする`);
      return undefined;
    }
    return n;
  }

  list(name: N): string[] {
    const v = this.optional(name);
    if (v === undefined) return [];
    return v
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== '');
  }

  // IP アドレスか CIDR のカンマ区切りだけ（ADR-0124）。true・*・ホップ数・名前は断る。
  trustProxy(name: N): string[] {
    const items = this.list(name);
    const ok: string[] = [];
    for (const item of items) {
      if (isTrustedProxyEntry(item)) ok.push(item);
      else {
        this.problems.push(
          `${name} の要素 "${item}" は受け付けない。受け付ける形: IP アドレスか CIDR（例 192.0.2.10, 198.51.100.0/24）をカンマで区切る（設定がなければ信じない。true・*・ホップの数・名前は断る）`,
        );
      }
    }
    return ok;
  }

  httpUrl(name: N): string {
    const v = this.required(name);
    if (v === '') return '';
    let ok = false;
    try {
      const u = new URL(v);
      ok = u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      ok = false;
    }
    if (!ok) {
      this.problems.push(`${name} は http か https の URL にする`);
      return '';
    }
    return v;
  }

  mailAdapter(name: N): MailAdapterName {
    const v = this.optional(name);
    if (v === undefined || v === 'mock') return DEFAULT_MAIL_ADAPTER;
    if (v === 'smtp_local') {
      this.problems.push(`${name}=smtp_local のアダプタはまだない（ADR-0033 の D3。M1 は mock を使う）`);
      return DEFAULT_MAIL_ADAPTER;
    }
    this.problems.push(
      `${name} の値 "${v}" は受け付けない。受け付ける値: ${MAIL_ADAPTERS.join(', ')}（設定がなければ ${DEFAULT_MAIL_ADAPTER}）`,
    );
    return DEFAULT_MAIL_ADAPTER;
  }
}

type WebName = (typeof WEB_ENV_NAMES)[number];
type WorkerName = (typeof WORKER_ENV_NAMES)[number];
type CommonName = Extract<WebName, WorkerName>;

// web と worker の両方の列にある変数を読む。
function readCommon(r: Reader<CommonName>): CommonConfig {
  const appEnv = r.appEnv('APP_ENV');
  // 時計のずらしは開発だけ。staging・production で設定されていたら起動に失敗する（§8.1・roadmap.md A-07）。
  if ((appEnv === 'staging' || appEnv === 'production') && r.optional('CLOCK_OFFSET') !== undefined) {
    r.problems.push(`CLOCK_OFFSET は APP_ENV=${appEnv} では設定しない（開発だけ、environment.md §8.1）`);
  }
  return {
    appEnv,
    databaseUrl: r.required('DATABASE_URL'),
    letterKeyring: r.required('LETTER_KEYRING'),
    letterKeyCurrentVersion: r.version('LETTER_KEY_CURRENT_VERSION'),
    emailKeyring: r.required('EMAIL_KEYRING'),
    emailKeyCurrentVersion: r.version('EMAIL_KEY_CURRENT_VERSION'),
    kmsKeyId: r.optional('KMS_KEY_ID'),
    objectStorageBucket: r.optional('OBJECT_STORAGE_BUCKET'),
    vapidPublicKey: r.optional('VAPID_PUBLIC_KEY'),
    pushAllowedHosts: r.list('PUSH_ALLOWED_HOSTS'),
    clockOffsetSeconds: r.integer('CLOCK_OFFSET'),
    logLevel: r.logLevel('LOG_LEVEL'),
  };
}

// web の設定を読む。問題があれば ConfigError で起動に失敗する。
export function loadWebConfig(env: Env = process.env): WebConfig {
  const r = new Reader<WebName>(env, 'web');
  const config: WebConfig = {
    ...readCommon(r),
    sessionSigningKey: r.required('SESSION_SIGNING_KEY'),
    resetTokenSigningKey: r.required('RESET_TOKEN_SIGNING_KEY'),
    rateLimitHmacKey: r.required('RATE_LIMIT_HMAC_KEY'),
    emailHmacKeyring: r.required('EMAIL_HMAC_KEYRING'),
    emailHmacKeyCurrentVersion: r.version('EMAIL_HMAC_KEY_CURRENT_VERSION'),
    trustProxy: r.trustProxy('TRUST_PROXY'),
  };
  r.problems.push(...foreignSecretProblems(env, WEB_FOREIGN_SECRET_NAMES, 'web', 'worker'));
  if (r.problems.length > 0) throw new ConfigError('web', r.problems);
  return config;
}

// worker の設定を読む。問題があれば ConfigError で起動に失敗する。
export function loadWorkerConfig(env: Env = process.env): WorkerConfig {
  const r = new Reader<WorkerName>(env, 'worker');
  const config: WorkerConfig = {
    ...readCommon(r),
    mailAdapter: r.mailAdapter('MAIL_ADAPTER'),
    publicBaseUrl: r.httpUrl('PUBLIC_BASE_URL'),
    vapidPrivateKey: r.optional('VAPID_PRIVATE_KEY'),
    smtpHost: r.optional('SMTP_HOST'),
    smtpPort: r.port('SMTP_PORT'),
    llmApiKey: r.optional('LLM_API_KEY'),
    newsSourceCredentials: r.optional('NEWS_SOURCE_CREDENTIALS'),
    mailServiceCredentials: r.optional('MAIL_SERVICE_CREDENTIALS'),
  };
  r.problems.push(...foreignSecretProblems(env, WORKER_FOREIGN_SECRET_NAMES, 'worker', 'web'));
  if (r.problems.length > 0) throw new ConfigError('worker', r.problems);
  return config;
}
