import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import tls from 'node:tls';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createMailAdapter, MockMailAdapter, type MailMessage } from '../src/adapters/mail/index.js';
import { DEFAULT_MAIL_ADAPTER, loadWorkerConfig, type Env } from '../src/config.js';

// TC-020 が使う部品（モックのメールのアダプタ）の単体のテスト（YGO-083）。
// TC-020 の API の流れは確かめない。TC-020 が済んだかは YGO-097 の結合のテストで判断し、
// このファイルのテストは TC-020 の達成に数えない。名前に TC-020 を入れるのは、check.sh が名前に TC-NNN のないテストを失敗にするため。
// 値はどれも実行時に作る偽の値。比べるのは、送ったものと記録にあるものが同じかどうかだけ。

let counter = 0;
function nextValue(): string {
  counter += 1;
  return `v${counter}-${randomBytes(4).toString('hex')}`;
}

function fakeValue(name: string): string {
  return `example-${name}-${nextValue()}`;
}

function message(to: string): MailMessage {
  return {
    to,
    subject: `住所の確認 ${nextValue()}`,
    text: `確認のリンク: https://town.example.com/verify?v=${nextValue()}`,
  };
}

function workerEnv(over: Record<string, string | undefined> = {}): Env {
  return {
    APP_ENV: 'test',
    DATABASE_URL: 'postgres://127.0.0.1:5432/yuguregaoka_test',
    LETTER_KEYRING: fakeValue('letter'),
    LETTER_KEY_CURRENT_VERSION: '1',
    EMAIL_KEYRING: fakeValue('email'),
    EMAIL_KEY_CURRENT_VERSION: '1',
    PUBLIC_BASE_URL: 'https://town.example.com',
    ...over,
  };
}

const P = 'TC-020 の前提の単体（YGO-083・TC-020 の達成に数えない）';

afterEach(() => {
  vi.restoreAllMocks();
});

describe(P, () => {
  test(`${P}: 送った宛先・件名・本文が送った順に記録され、テストから読める`, async () => {
    const mail = new MockMailAdapter();
    const first = message('resident1@example.com');
    const second = message('resident2@example.com');
    await mail.send(first);
    await mail.send(second);
    expect(mail.sent).toEqual([first, second]);
  });

  test(`${P}: 送ったあとに元の値や sent の写しを変えても、記録は変わらない`, async () => {
    const mail = new MockMailAdapter();
    const original = message('resident1@example.com');
    const copy = { ...original };
    const mutable: { to: string; subject: string; text: string } = { ...original };
    await mail.send(mutable);
    mutable.text = `変えた本文 ${nextValue()}`;
    const view = mail.sent as MailMessage[];
    view.pop();
    expect(mail.sent).toEqual([copy]);
    expect(Object.isFrozen(mail.sent[0])).toBe(true);
  });

  test(`${P}: clear で記録が空になる`, async () => {
    const mail = new MockMailAdapter();
    await mail.send(message('resident1@example.com'));
    mail.clear();
    expect(mail.sent).toEqual([]);
  });

  test(`${P}: 送るときに外への接続を開かず、ネットワークのモジュールを import しない`, async () => {
    const socketConnect = vi.spyOn(net.Socket.prototype, 'connect');
    const tlsConnect = vi.spyOn(tls, 'connect');
    const mail = new MockMailAdapter();
    await mail.send(message('resident1@example.com'));
    expect(socketConnect).not.toHaveBeenCalled();
    expect(tlsConnect).not.toHaveBeenCalled();
    const source = readFileSync(new URL('../src/adapters/mail/mock.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/from\s+['"](node:)?(net|tls|http|https|http2|dgram|dns)['"]/);
    expect(source).not.toMatch(/import\(\s*['"](node:)?(net|tls|http|https|http2|dgram|dns)['"]/);
  });

  test(`${P}: MAIL_ADAPTER がない・mock・空文字のとき、選択がモックのアダプタを返す`, () => {
    for (const over of [{}, { MAIL_ADAPTER: 'mock' }, { MAIL_ADAPTER: '' }]) {
      const config = loadWorkerConfig(workerEnv(over));
      expect(createMailAdapter(config.mailAdapter)).toBeInstanceOf(MockMailAdapter);
    }
    expect(createMailAdapter(DEFAULT_MAIL_ADAPTER)).toBeInstanceOf(MockMailAdapter);
  });

  test(`${P}: 選ぶたびに別のアダプタになり、記録が混ざらない`, async () => {
    const a = createMailAdapter('mock') as MockMailAdapter;
    const b = createMailAdapter('mock') as MockMailAdapter;
    expect(a).not.toBe(b);
    const sent = message('resident1@example.com');
    await a.send(sent);
    expect(a.sent).toEqual([sent]);
    expect(b.sent).toEqual([]);
  });

  test(`${P}: smtp_local はまだないので選択が失敗する`, () => {
    expect(() => createMailAdapter('smtp_local')).toThrow('smtp_local のアダプタはまだない');
  });
});
