// POST /api/v1/registrations（api.md §7 F-02、FR-010）。認証なし。ハンドラは入力を確かめて登録の関数を呼ぶだけ。
// 受け取る項目: address・email・password・age・birthday。interests（FR-109）は M5 で足すので、まだ読まない。
// 期限切れの確認が済まない登録の削除（ADR-0087 の D5）は登録の関数の中（YGO-092）。
// 漏えいの辞書との照合（FR-092）・J18・流量の制限は、それぞれの FR のチケットで足す。
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { WebKeyProvider } from '../adapters/keys/index.js';
import { parseAddress } from '../domain/addresses/pool.js';
import { type RegistrationInput, register } from '../domain/registrations/register.js';
import { sendAddressConflict, sendInternal, sendValidationFailed } from '../http/errors.js';

// 長さの上限 [assumed]。パスワードの下限 12 文字は security.md §3.2。
const EMAIL_MAX_LENGTH = 254;
const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_LENGTH = 1024;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;
const BIRTHDAY_PATTERN = /^([0-9]{2})-([0-9]{2})$/;
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** 誕生日 `MM-DD` を月と日にする。02-29 は受け付ける（ADR-0093 の D5）。 */
export function parseBirthday(input: unknown): { month: number; day: number } | undefined {
  if (typeof input !== 'string') return undefined;
  const m = BIRTHDAY_PATTERN.exec(input);
  if (m === null) return undefined;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]!) return undefined;
  return { month, day };
}

/** 要求の本文を確かめる。どれかが違えば undefined（400 `validation_failed`）。 */
export function parseRegistrationBody(body: unknown): RegistrationInput | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const b = body as Record<string, unknown>;
  const address = parseAddress(b.address);
  if (address.kind !== 'in_pool') return undefined;
  const { email, password, age } = b;
  if (typeof email !== 'string' || email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) return undefined;
  if (typeof password !== 'string') return undefined;
  const length = [...password].length;
  if (length < PASSWORD_MIN_LENGTH || length > PASSWORD_MAX_LENGTH) return undefined;
  if (typeof age !== 'number' || !Number.isInteger(age) || age < 0 || age > 999) return undefined;
  const birthday = parseBirthday(b.birthday);
  if (birthday === undefined) return undefined;
  return {
    address: address.text,
    email,
    password,
    age,
    birthdayMonth: birthday.month,
    birthdayDay: birthday.day,
  };
}

export function registerRegistrationRoutes(
  app: FastifyInstance,
  deps: { db?: pg.Pool; keys?: WebKeyProvider },
): void {
  app.post('/api/v1/registrations', async (request, reply) => {
    const input = parseRegistrationBody(request.body);
    if (input === undefined) return sendValidationFailed(reply);
    if (!deps.db || !deps.keys) return sendInternal(reply);
    const result = await register({ db: deps.db, keys: deps.keys, clock: app.clock }, input);
    if (result.kind === 'conflict') return sendAddressConflict(reply);
    // 新しい登録も使用中のメールアドレスも同じ 201 と同じ本文（ADR-0102 の D8）。住所・ID・Set-Cookie を返さない。
    return reply.code(201).header('cache-control', 'no-store').send({ status: 'accepted' });
  });
}
