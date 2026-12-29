import { describe, expect, test } from 'vitest';
import {
  ConfigError,
  WEB_FOREIGN_SECRET_NAMES,
  WORKER_FOREIGN_SECRET_NAMES,
  loadWebConfig,
  loadWorkerConfig,
  type Env,
} from '../src/config.js';

// TC-090（NFR-016、単体）のテスト。web と worker の設定の読み込みが、相手のプロセスの秘密と
// staging・production の CLOCK_OFFSET を見つけたら起動を断ることを確かめる
// （environment.md §8.1・security.md §6.1・roadmap.md A-07 の (2)(3)、YGO-140・YGO-144）。
// 値はすべて偽の値（environment.md §4.2・§8.1）。env のオブジェクトを渡し、process.env は書き換えない。

const KEY = 'EXAMPLE_KEY_DO_NOT_USE';
// 鍵輪の変数は `EXAMPLE_KEY_DO_NOT_USE:<用途>:<版>` をカンマで並べた形（environment.md §3.3・§4.2）。
const LETTER_RING = `${KEY}:letter:1`;
const EMAIL_RING = `${KEY}:email:1`;
const EMAIL_HMAC_RING = `${KEY}:email_hmac:1`;
const DB_URL = 'postgres://yuguregaoka:EXAMPLE_DB_PASSWORD_DO_NOT_USE@127.0.0.1:5432/yuguregaoka_dev';
// 漏れを探す目印。エラーの文にこの値が出たら、値を出したことになる。
const MARKER = 'EXAMPLE_MARKER_DO_NOT_USE';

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

function configErrorOf(fn: () => unknown): ConfigError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ConfigError);
    return e as ConfigError;
  }
  throw new Error('ConfigError にならなかった');
}

const P = 'TC-090 相手の秘密と本番の時計のずらしで起動を断る';

describe('相手のプロセスの秘密と本番の CLOCK_OFFSET で起動を断る', () => {
  test(`${P} 相手の秘密の名前は environment.md §8.1 の箇条のとおり`, () => {
    expect([...WEB_FOREIGN_SECRET_NAMES]).toEqual([
      'LLM_API_KEY',
      'VAPID_PRIVATE_KEY',
      'NEWS_SOURCE_CREDENTIALS',
      'MAIL_SERVICE_CREDENTIALS',
    ]);
    expect([...WORKER_FOREIGN_SECRET_NAMES]).toEqual([
      'RESET_TOKEN_SIGNING_KEY',
      'RATE_LIMIT_HMAC_KEY',
      'EMAIL_HMAC_KEYRING',
    ]);
  });

  test(`${P} (a) web は worker の列の秘密が 1 つあると、名前を出し値を出さずに断る`, () => {
    for (const name of WEB_FOREIGN_SECRET_NAMES) {
      const err = configErrorOf(() => loadWebConfig(webEnv({ [name]: MARKER })));
      expect(err.problems).toHaveLength(1);
      expect(err.problems[0]).toContain(name);
      expect(err.message).toContain(name);
      expect(err.message).not.toContain(MARKER);
    }
  });

  test(`${P} (b) worker は web の列の秘密が 1 つあると、名前を出し値を出さずに断る`, () => {
    for (const name of WORKER_FOREIGN_SECRET_NAMES) {
      const err = configErrorOf(() => loadWorkerConfig(workerEnv({ [name]: MARKER })));
      expect(err.problems).toHaveLength(1);
      expect(err.problems[0]).toContain(name);
      expect(err.message).toContain(name);
      expect(err.message).not.toContain(MARKER);
    }
  });

  test(`${P} 相手の秘密が複数あると、1 つのエラーにすべての名前を出し値を出さない`, () => {
    const webAll = Object.fromEntries(WEB_FOREIGN_SECRET_NAMES.map((n) => [n, `${MARKER}_${n}`]));
    const webErr = configErrorOf(() => loadWebConfig(webEnv(webAll)));
    for (const name of WEB_FOREIGN_SECRET_NAMES) {
      expect(webErr.message).toContain(name);
    }
    expect(webErr.message).not.toContain(MARKER);

    const workerAll = Object.fromEntries(WORKER_FOREIGN_SECRET_NAMES.map((n) => [n, `${MARKER}_${n}`]));
    const workerErr = configErrorOf(() => loadWorkerConfig(workerEnv(workerAll)));
    for (const name of WORKER_FOREIGN_SECRET_NAMES) {
      expect(workerErr.message).toContain(name);
    }
    expect(workerErr.message).not.toContain(MARKER);
  });

  test(`${P} (c)(d) staging・production で CLOCK_OFFSET があると web・worker とも、名前を出し値を出さずに断る`, () => {
    const offset = '424242';
    for (const appEnv of ['staging', 'production']) {
      for (const err of [
        configErrorOf(() => loadWebConfig(webEnv({ APP_ENV: appEnv, CLOCK_OFFSET: offset }))),
        configErrorOf(() => loadWorkerConfig(workerEnv({ APP_ENV: appEnv, CLOCK_OFFSET: offset }))),
      ]) {
        expect(err.problems).toHaveLength(1);
        expect(err.problems[0]).toContain('CLOCK_OFFSET');
        expect(err.problems[0]).toContain(`APP_ENV=${appEnv}`);
        expect(err.message).not.toContain(offset);
      }
    }
  });

  test(`${P} 相手の秘密が空文字なら設定なしと同じで、断らない`, () => {
    const webEmpty = Object.fromEntries(WEB_FOREIGN_SECRET_NAMES.map((n) => [n, '']));
    const workerEmpty = Object.fromEntries(WORKER_FOREIGN_SECRET_NAMES.map((n) => [n, '']));
    expect(() => loadWebConfig(webEnv(webEmpty))).not.toThrow();
    expect(() => loadWorkerConfig(workerEnv(workerEmpty))).not.toThrow();
  });

  test(`${P} どのプロセスの秘密でもない SESSION_SIGNING_KEY が残っていても、web・worker とも断らない（ADR-0125 の D2）`, () => {
    expect(WORKER_FOREIGN_SECRET_NAMES as readonly string[]).not.toContain('SESSION_SIGNING_KEY');
    expect(WEB_FOREIGN_SECRET_NAMES as readonly string[]).not.toContain('SESSION_SIGNING_KEY');
    expect(() => loadWebConfig(webEnv({ SESSION_SIGNING_KEY: MARKER }))).not.toThrow();
    expect(() => loadWorkerConfig(workerEnv({ SESSION_SIGNING_KEY: MARKER }))).not.toThrow();
    expect(JSON.stringify(loadWebConfig(webEnv({ SESSION_SIGNING_KEY: MARKER })))).not.toContain(MARKER);
  });

  test(`${P} staging で CLOCK_OFFSET が空文字なら断らず、development では読める`, () => {
    expect(loadWebConfig(webEnv({ APP_ENV: 'staging', CLOCK_OFFSET: '' })).clockOffsetSeconds).toBeUndefined();
    expect(loadWorkerConfig(workerEnv({ APP_ENV: 'staging', CLOCK_OFFSET: '' })).clockOffsetSeconds).toBeUndefined();
    expect(loadWorkerConfig(workerEnv({ APP_ENV: 'development', CLOCK_OFFSET: '60' })).clockOffsetSeconds).toBe(60);
  });
});
