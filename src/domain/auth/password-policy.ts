// パスワードの検査（security.md §3.2、FR-092）。パスワードを受け取る経路はどれもこの関数で確かめる。
// - 長さはコードポイントで数え、12〜1,024 文字を通す（上限は `[assumed]`、ハッシュの計算を重くしすぎないため）。
// - 漏えいの辞書（leaked-passwords.ts）とは、NFKC にそろえて小文字にした形で比べる `[assumed]`。
import { LEAKED_PASSWORDS } from './leaked-passwords.js';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 1024;

export type PasswordCheck = { ok: true } | { ok: false; reason: 'too_short' | 'too_long' | 'leaked' };

/** 辞書と比べるための形。 */
export function normalizeForDictionary(plain: string): string {
  return plain.normalize('NFKC').toLowerCase();
}

/** パスワードを確かめる。断る理由は呼び出し側で分けて返さない（経路は同じ 400 `validation_failed`）。 */
export function checkPassword(plain: string): PasswordCheck {
  const length = [...plain].length;
  if (length < PASSWORD_MIN_LENGTH) return { ok: false, reason: 'too_short' };
  if (length > PASSWORD_MAX_LENGTH) return { ok: false, reason: 'too_long' };
  if (LEAKED_PASSWORDS.has(normalizeForDictionary(plain))) return { ok: false, reason: 'leaked' };
  return { ok: true };
}
