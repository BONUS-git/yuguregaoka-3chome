import { describe, expect, test } from 'vitest';
import {
  ConfigError,
  DEFAULT_MAIL_ADAPTER,
  MAIL_ADAPTERS,
  WEB_ENV_NAMES,
  WEB_FOREIGN_SECRET_NAMES,
  WORKER_ENV_NAMES,
  WORKER_FOREIGN_SECRET_NAMES,
  loadWebConfig,
  loadWorkerConfig,
  type Env,
} from '../src/config.js';

// TC-072（NFR-016、部品）のテスト。web と worker の設定の読み込みと MAIL_ADAPTER の選択を確かめる（YGO-082）。
// 設定を使う API の流れは YGO-097 の結合のテストで確かめる。
// 値はすべて偽の値（environment.md §4.2・§8.1）。

const KEY = 'EXAMPLE_KEY_DO_NOT_USE';
// 鍵輪の変数は `EXAMPLE_KEY_DO_NOT_USE:<用途>:<版>` をカンマで並べた形（environment.md §3.3・§4.2）。
const LETTER_RING = `${KEY}:letter:1,${KEY}:letter:2`;
const EMAIL_RING = `${KEY}:email:1`;
const EMAIL_HMAC_RING = `${KEY}:email_hmac:1`;
const DB_URL = 'postgres://yuguregaoka:EXAMPLE_DB_PASSWORD_DO_NOT_USE@127.0.0.1:5432/yuguregaoka_dev';

function commonEnv(): Record<string, string> {
  return {
    APP_ENV: 'test',
    DATABASE_URL: DB_URL,
    LETTER_KEYRING: LETTER_RING,
    LETTER_KEY_CURRENT_VERSION: '1',
    EMAIL_KEYRING: EMAIL_RING,
    EMAIL_KEY_CURRENT_VERSION: '1',
  };
}

function webEnv(over: Record<string, string | undefined> = {}): Env {
  return {
    ...commonEnv(),
    SESSION_SIGNING_KEY: KEY,
    RESET_TOKEN_SIGNING_KEY: KEY,
    RATE_LIMIT_HMAC_KEY: KEY,
    EMAIL_HMAC_KEYRING: EMAIL_HMAC_RING,
    EMAIL_HMAC_KEY_CURRENT_VERSION: '1',
    ...over,
  };
}

function workerEnv(over: Record<string, string | undefined> = {}): Env {
  return { ...commonEnv(), PUBLIC_BASE_URL: 'https://town.example.com', ...over };
}

function problemsOf(fn: () => unknown): readonly string[] {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ConfigError);
    return (e as ConfigError).problems;
  }
  throw new Error('ConfigError にならなかった');
}

const P = 'TC-072 設定の読み込み（YGO-082、部品）';

describe('環境変数の読み込みと MAIL_ADAPTER の選択', () => {
  test(`${P} MAIL_ADAPTER がない・空文字のとき mock になる`, () => {
    expect(DEFAULT_MAIL_ADAPTER).toBe('mock');
    expect(loadWorkerConfig(workerEnv()).mailAdapter).toBe('mock');
    expect(loadWorkerConfig(workerEnv({ MAIL_ADAPTER: '' })).mailAdapter).toBe('mock');
  });

  test(`${P} MAIL_ADAPTER=mock のとき mock になる`, () => {
    expect(MAIL_ADAPTERS).toEqual(['mock', 'smtp_local']);
    expect(loadWorkerConfig(workerEnv({ MAIL_ADAPTER: 'mock' })).mailAdapter).toBe('mock');
  });

  test(`${P} 決まった値の外の MAIL_ADAPTER は変数の名前と受け付ける値を出して失敗する`, () => {
    for (const v of ['sendgrid', 'MOCK']) {
      const problems = problemsOf(() => loadWorkerConfig(workerEnv({ MAIL_ADAPTER: v })));
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('MAIL_ADAPTER');
      expect(problems[0]).toContain(`"${v}"`);
      expect(problems[0]).toContain('受け付ける値: mock, smtp_local');
    }
  });

  test(`${P} MAIL_ADAPTER=smtp_local はアダプタがまだないことを出して失敗する`, () => {
    const problems = problemsOf(() => loadWorkerConfig(workerEnv({ MAIL_ADAPTER: 'smtp_local' })));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('smtp_local のアダプタはまだない');
  });

  test(`${P} worker の必須の変数が 2 つないとき、1 つのエラーに両方の名前がある`, () => {
    const env = workerEnv({ DATABASE_URL: undefined, PUBLIC_BASE_URL: '' });
    let err: unknown;
    try {
      loadWorkerConfig(env);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ConfigError);
    const message = (err as ConfigError).message;
    expect(message).toContain('DATABASE_URL がない');
    expect(message).toContain('PUBLIC_BASE_URL がない');
    expect((err as ConfigError).problems).toHaveLength(2);
  });

  test(`${P} web の必須の変数がないとき、名前は出るが秘密の値は出ない`, () => {
    const env = webEnv({ SESSION_SIGNING_KEY: undefined, LETTER_KEY_CURRENT_VERSION: 'x' });
    let err: unknown;
    try {
      loadWebConfig(env);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ConfigError);
    const message = (err as ConfigError).message;
    expect(message).toContain('SESSION_SIGNING_KEY がない');
    expect(message).toContain('LETTER_KEY_CURRENT_VERSION');
    expect(message).not.toContain(KEY);
    expect(message).not.toContain('EXAMPLE_DB_PASSWORD_DO_NOT_USE');
  });

  test(`${P} 値の形の誤りはそれぞれの名前で失敗し、正しい値では型のある値になる`, () => {
    expect(problemsOf(() => loadWorkerConfig(workerEnv({ APP_ENV: 'prod' })))[0]).toContain('APP_ENV');
    expect(problemsOf(() => loadWorkerConfig(workerEnv({ EMAIL_KEY_CURRENT_VERSION: '0' })))[0]).toContain(
      'EMAIL_KEY_CURRENT_VERSION',
    );
    expect(problemsOf(() => loadWorkerConfig(workerEnv({ LOG_LEVEL: 'verbose' })))[0]).toContain('LOG_LEVEL');
    expect(problemsOf(() => loadWorkerConfig(workerEnv({ PUBLIC_BASE_URL: 'ftp://town.example.com' })))[0]).toContain(
      'PUBLIC_BASE_URL',
    );
    expect(problemsOf(() => loadWorkerConfig(workerEnv({ SMTP_PORT: '70000' })))[0]).toContain('SMTP_PORT');
    expect(problemsOf(() => loadWebConfig(webEnv({ CLOCK_OFFSET: '1.5' })))[0]).toContain('CLOCK_OFFSET');

    const worker = loadWorkerConfig(
      workerEnv({
        LETTER_KEY_CURRENT_VERSION: '2',
        LOG_LEVEL: 'debug',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: '1025',
        PUSH_ALLOWED_HOSTS: 'push.example.invalid, push2.example.invalid',
        CLOCK_OFFSET: '-3600',
      }),
    );
    expect(worker.appEnv).toBe('test');
    expect(worker.letterKeyCurrentVersion).toBe(2);
    expect(worker.emailKeyCurrentVersion).toBe(1);
    expect(worker.logLevel).toBe('debug');
    expect(worker.smtpPort).toBe(1025);
    expect(worker.pushAllowedHosts).toEqual(['push.example.invalid', 'push2.example.invalid']);
    expect(worker.clockOffsetSeconds).toBe(-3600);
    expect(worker.publicBaseUrl).toBe('https://town.example.com');
    expect(worker.letterKeyring).toBe(LETTER_RING);

    const web = loadWebConfig(webEnv());
    expect(web.logLevel).toBe('info');
    expect(web.pushAllowedHosts).toEqual([]);
    expect(web.clockOffsetSeconds).toBeUndefined();
    expect(web.emailHmacKeyCurrentVersion).toBe(1);
  });

  test(`${P} web と worker はそれぞれ §8.1 の自分の列の変数だけを読み、env を列挙しない`, () => {
    // environment.md §8.1 の「読むプロセス」の列。
    const both = [
      'APP_ENV',
      'DATABASE_URL',
      'LETTER_KEYRING',
      'LETTER_KEY_CURRENT_VERSION',
      'EMAIL_KEYRING',
      'EMAIL_KEY_CURRENT_VERSION',
      'KMS_KEY_ID',
      'OBJECT_STORAGE_BUCKET',
      'VAPID_PUBLIC_KEY',
      'PUSH_ALLOWED_HOSTS',
      'CLOCK_OFFSET',
      'LOG_LEVEL',
    ];
    const webOnly = [
      'SESSION_SIGNING_KEY',
      'RESET_TOKEN_SIGNING_KEY',
      'RATE_LIMIT_HMAC_KEY',
      'EMAIL_HMAC_KEYRING',
      'EMAIL_HMAC_KEY_CURRENT_VERSION',
    ];
    const workerOnly = [
      'VAPID_PRIVATE_KEY',
      'MAIL_ADAPTER',
      'PUBLIC_BASE_URL',
      'SMTP_HOST',
      'SMTP_PORT',
      'LLM_API_KEY',
      'NEWS_SOURCE_CREDENTIALS',
      'MAIL_SERVICE_CREDENTIALS',
    ];
    expect([...WEB_ENV_NAMES].sort()).toEqual([...both, ...webOnly].sort());
    expect([...WORKER_ENV_NAMES].sort()).toEqual([...both, ...workerOnly].sort());

    function recording(base: Env): { env: Env; read: Set<string>; enumerated: () => boolean } {
      const read = new Set<string>();
      let enumerated = false;
      const env = new Proxy({ ...base } as Record<string, string | undefined>, {
        get(target, prop) {
          if (typeof prop === 'string') read.add(prop);
          return target[prop as string];
        },
        ownKeys(target) {
          enumerated = true;
          return Reflect.ownKeys(target);
        },
        has(target, prop) {
          if (typeof prop === 'string') read.add(prop);
          return prop in target;
        },
      });
      return { env, read, enumerated: () => enumerated };
    }

    // 読んでよい名前は、自分の列と、断るための相手の秘密の名前（YGO-140）。
    const webMay: readonly string[] = [...WEB_ENV_NAMES, ...WEB_FOREIGN_SECRET_NAMES];
    const workerMay: readonly string[] = [...WORKER_ENV_NAMES, ...WORKER_FOREIGN_SECRET_NAMES];

    const w = recording(webEnv({ MAIL_ADAPTER: 'mock' }));
    loadWebConfig(w.env);
    expect([...w.read].filter((n) => !webMay.includes(n))).toEqual([]);
    expect(w.read.has('MAIL_ADAPTER')).toBe(false);
    expect(w.enumerated()).toBe(false);

    const k = recording(workerEnv());
    loadWorkerConfig(k.env);
    expect([...k.read].filter((n) => !workerMay.includes(n))).toEqual([]);
    expect(k.read.has('MAIL_ADAPTER')).toBe(true);
    expect(k.enumerated()).toBe(false);
  });

  const Q = 'TC-072 設定の読み込み（YGO-140、部品）';
  const FAKE_SECRET = 'EXAMPLE_MARKER_DO_NOT_USE';

  function configErrorOf(fn: () => unknown): ConfigError {
    try {
      fn();
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      return e as ConfigError;
    }
    throw new Error('ConfigError にならなかった');
  }

  test(`${Q} 相手の秘密の名前は environment.md §8.1 の箇条のとおり`, () => {
    expect([...WEB_FOREIGN_SECRET_NAMES]).toEqual([
      'LLM_API_KEY',
      'VAPID_PRIVATE_KEY',
      'NEWS_SOURCE_CREDENTIALS',
      'MAIL_SERVICE_CREDENTIALS',
    ]);
    expect([...WORKER_FOREIGN_SECRET_NAMES]).toEqual([
      'SESSION_SIGNING_KEY',
      'RESET_TOKEN_SIGNING_KEY',
      'RATE_LIMIT_HMAC_KEY',
      'EMAIL_HMAC_KEYRING',
    ]);
  });

  test(`${Q} web は worker だけの秘密が 1 つあると、名前を出し値を出さずに失敗する`, () => {
    for (const name of WEB_FOREIGN_SECRET_NAMES) {
      const err = configErrorOf(() => loadWebConfig(webEnv({ [name]: FAKE_SECRET })));
      expect(err.problems).toHaveLength(1);
      expect(err.problems[0]).toContain(name);
      expect(err.message).not.toContain(FAKE_SECRET);
    }
  });

  test(`${Q} worker は web だけの秘密が 1 つあると、名前を出し値を出さずに失敗する`, () => {
    for (const name of WORKER_FOREIGN_SECRET_NAMES) {
      const err = configErrorOf(() => loadWorkerConfig(workerEnv({ [name]: FAKE_SECRET })));
      expect(err.problems).toHaveLength(1);
      expect(err.problems[0]).toContain(name);
      expect(err.message).not.toContain(FAKE_SECRET);
    }
  });

  test(`${Q} 相手の秘密が空文字なら設定なしと同じで、失敗しない`, () => {
    const webEmpty = Object.fromEntries(WEB_FOREIGN_SECRET_NAMES.map((n) => [n, '']));
    const workerEmpty = Object.fromEntries(WORKER_FOREIGN_SECRET_NAMES.map((n) => [n, '']));
    expect(() => loadWebConfig(webEnv(webEmpty))).not.toThrow();
    expect(() => loadWorkerConfig(workerEnv(workerEmpty))).not.toThrow();
  });

  test(`${Q} staging・production で CLOCK_OFFSET があると web・worker とも失敗する`, () => {
    for (const appEnv of ['staging', 'production']) {
      for (const err of [
        configErrorOf(() => loadWebConfig(webEnv({ APP_ENV: appEnv, CLOCK_OFFSET: '60' }))),
        configErrorOf(() => loadWorkerConfig(workerEnv({ APP_ENV: appEnv, CLOCK_OFFSET: '60' }))),
      ]) {
        expect(err.problems).toHaveLength(1);
        expect(err.problems[0]).toContain('CLOCK_OFFSET');
        expect(err.problems[0]).toContain(`APP_ENV=${appEnv}`);
      }
    }
  });

  test(`${Q} staging で CLOCK_OFFSET が空文字なら失敗しない`, () => {
    expect(loadWebConfig(webEnv({ APP_ENV: 'staging', CLOCK_OFFSET: '' })).clockOffsetSeconds).toBeUndefined();
    expect(loadWorkerConfig(workerEnv({ APP_ENV: 'staging', CLOCK_OFFSET: '' })).clockOffsetSeconds).toBeUndefined();
    expect(loadWorkerConfig(workerEnv({ APP_ENV: 'development', CLOCK_OFFSET: '60' })).clockOffsetSeconds).toBe(60);
  });

  test(`${P} web は MAIL_ADAPTER を読まないので、決まった値の外でも失敗しない`, () => {
    const web = loadWebConfig(webEnv({ MAIL_ADAPTER: 'sendgrid' }));
    expect(web).not.toHaveProperty('mailAdapter');
  });
});
