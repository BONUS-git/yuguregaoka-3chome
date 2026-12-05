// 登録（POST /api/v1/registrations、api.md §7 F-02）の入力の検査・送る本文・結果からの画面の状態の移り変わり
// （FR-114 の TC-054・FR-127 の TC-065・FR-129、ADR-0084 の D7・ADR-0093 の D5・ADR-0080 の D4）。
// - 送れるのは、住所を選び、メールアドレスとパスワードが空でなく、年齢が 0〜999 の整数で、誕生日の月と日を選び、
//   「年齢と誕生日はあとから変えられません」を確かめたときだけ。暦にない月日（02-30 など）はサーバーの 400 に任せる [assumed]。
// - 本文は {address, email, password, age, birthday}（birthday は `MM-DD`）。
// - 結果: 201 → accepted。409 → conflict で、選択を外して候補と入居の一覧を 1 回ずつ取り直す（D7）。
//   400・429・ほか・通信の失敗 → error で、選択を残して取り直さない。どの結果も応答の本文の数・住所・理由を画面に渡さない。
import type { ApiResult } from './http.js';

/** 画面の入力（文字列のまま）。 */
export interface RegistrationInput {
  readonly address: string | null;
  readonly email: string;
  readonly password: string;
  readonly age: string;
  readonly month: string;
  readonly day: string;
  readonly confirmed: boolean;
}

/** 送る本文（api.md §7 F-02）。 */
export interface RegistrationBody {
  readonly address: string;
  readonly email: string;
  readonly password: string;
  readonly age: number;
  readonly birthday: string;
}

/** 検査に落ちた項目の名前。 */
export type RegistrationField = 'address' | 'email' | 'password' | 'age' | 'birthday' | 'confirmed';

export type RegistrationValidation =
  | { readonly ok: true; readonly body: RegistrationBody }
  | { readonly ok: false; readonly fields: readonly RegistrationField[] };

/** 年齢の入力を 0〜999 の整数に読む。読めなければ null。 */
export function readAge(value: string): number | null {
  if (!/^[0-9]{1,3}$/.test(value)) return null;
  return Number(value);
}

const TWO_DIGITS = /^[0-9]{2}$/;

/** 入力を確かめ、通れば送る本文を作る。 */
export function validateRegistrationInput(input: RegistrationInput): RegistrationValidation {
  const fields: RegistrationField[] = [];
  if (input.address === null || input.address.length === 0) fields.push('address');
  if (input.email.length === 0) fields.push('email');
  if (input.password.length === 0) fields.push('password');
  const age = readAge(input.age);
  if (age === null) fields.push('age');
  if (!TWO_DIGITS.test(input.month) || !TWO_DIGITS.test(input.day)) fields.push('birthday');
  if (!input.confirmed) fields.push('confirmed');
  if (fields.length > 0 || input.address === null || age === null) return { ok: false, fields };
  return {
    ok: true,
    body: {
      address: input.address,
      email: input.email,
      password: input.password,
      age,
      birthday: `${input.month}-${input.day}`,
    },
  };
}

/** 送るボタンを押せるか（送っている途中は押せない）。 */
export function canSendRegistration(input: RegistrationInput, sending: boolean): boolean {
  return !sending && validateRegistrationInput(input).ok;
}

/** 登録の画面の結果。 */
export type RegistrationOutcome = 'accepted' | 'conflict' | 'error';

/** 登録の結果からの画面の状態の移り変わり。 */
export interface RegistrationTransition {
  readonly outcome: RegistrationOutcome;
  /** 選択を外すか。 */
  readonly clearSelection: boolean;
  /** 候補と入居の一覧を 1 回ずつ取り直すか。 */
  readonly reload: boolean;
}

export function registrationTransitionOf(result: ApiResult<unknown>): RegistrationTransition {
  if (result.kind === 'ok') return { outcome: 'accepted', clearSelection: false, reload: false };
  if (result.kind === 'conflict') return { outcome: 'conflict', clearSelection: true, reload: true };
  return { outcome: 'error', clearSelection: false, reload: false };
}
