// 登録の入力の検査と結果の読み分け（FR-114・FR-127・FR-129、ADR-0084 の D7、ADR-0080 の D4、YGO-158）。
// 検査は送る前の最小限（空・選んでいない・確かめていない・年齢が整数でない）だけで、パスワードの長さや
// 暦にない月日はサーバーの 400 に任せる [assumed]。
import type { ApiResult } from './http.js';

/** 入力の検査で見つかった誤り（項目の名前）。 */
export type InvalidField = 'address' | 'email' | 'password' | 'age' | 'birthday' | 'confirmed';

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

/** 年齢の入力を 0〜999 の整数に読む。読めなければ null。 */
export function readAge(value: string): number | null {
  if (!/^[0-9]{1,3}$/.test(value)) return null;
  return Number(value);
}

/** 入力を検査し、送れるなら本文を、送れないなら誤りの項目を返す。 */
export function validateRegistrationInput(
  input: RegistrationInput,
): { readonly ok: true; readonly body: RegistrationBody } | { readonly ok: false; readonly fields: InvalidField[] } {
  const fields: InvalidField[] = [];
  if (input.address === null) fields.push('address');
  if (input.email.length === 0) fields.push('email');
  if (input.password.length === 0) fields.push('password');
  const age = readAge(input.age);
  if (age === null) fields.push('age');
  if (input.month === '' || input.day === '') fields.push('birthday');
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

/** 登録の画面の状態に使う結果（FR-129）。409 だけを分け、ほかの失敗はまとめる（画面は理由を出さない）。 */
export type RegistrationOutcome = 'accepted' | 'conflict' | 'error';

export function registrationOutcomeOf(result: ApiResult<null>): RegistrationOutcome {
  if (result.kind === 'ok') return 'accepted';
  if (result.kind === 'conflict') return 'conflict';
  return 'error';
}

// ---- 登録の画面の状態の移り変わり（FR-129）。画面の部品はこの決め方に従って状態を置くだけにする ----

/** 登録の画面の状態。idle → sending → accepted・conflict・error。conflict・error からは入力を直して送り直せる。 */
export type RegistrationStatus = 'idle' | 'sending' | RegistrationOutcome;

/** 結果から決まる次の状態と、住所の選択への働き（ADR-0084 の D7）。 */
export interface RegistrationTransition {
  readonly status: RegistrationOutcome;
  /** 選んだ住所を外す（409 だけ）。 */
  readonly clearSelection: boolean;
  /** 候補と入居の一覧を 1 回ずつ取り直す（409 だけ）。 */
  readonly reloadAddresses: boolean;
}

/** 送れるか: 送っている途中・送り終えた（accepted）でなく、入力の検査を通るとき。 */
export function canSendRegistration(status: RegistrationStatus, input: RegistrationInput): boolean {
  if (status === 'sending' || status === 'accepted') return false;
  return validateRegistrationInput(input).ok;
}

/** 登録の結果から次の状態を決める。409 は選択を外して取り直し、ほかの失敗は選択を残して取り直さない。 */
export function registrationTransitionOf(result: ApiResult<null>): RegistrationTransition {
  const status = registrationOutcomeOf(result);
  const conflict = status === 'conflict';
  return { status, clearSelection: conflict, reloadAddresses: conflict };
}
