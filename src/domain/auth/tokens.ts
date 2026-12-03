// 確認と再設定のトークン（YGO-094、db.md §2 auth_tokens・ADR-0102 の D6・D7）。
// - トークンは 32 バイトの乱数。メールのリンクに載せる文字列は base64url（= なし、43 文字）[assumed]。
// - token_hash は HMAC-SHA-256(RESET_TOKEN_SIGNING_KEY, トークンの文字列)。鍵は web だけが持つ（security.md §6.1）。
// - J18 が送るまで置くトークン（mail_token_encrypted）は EMAIL_KEYRING の AES-256-GCM で暗号化し、
//   AAD は `<auth_tokens.id>:auth_token_mail`（行の id と用途）[assumed]。J18（YGO-096）は decryptMailToken で戻す。
// 平文のトークンはログ・ジョブのペイロードに出さない。
import { createHmac, randomBytes } from 'node:crypto';
import type { Keyring } from '../../adapters/keys/index.js';
import { open, seal } from './aead.js';

export const TOKEN_BYTES = 32;

/** 確認のトークンの期限（登録から 24 時間、ADR-0087 の D1）。 */
export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

/** 再設定のトークンの期限（発行から 30 分、ADR-0080 の D2）。 */
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

/** 送る前のトークンの AAD の用途。 */
export const MAIL_TOKEN_AAD_PURPOSE = 'auth_token_mail';

/** 新しいトークンの文字列（メールのリンクに載せる値）。 */
export function newToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

/** token_hash（32 バイト）。signingKey は config.resetTokenSigningKey。 */
export function tokenHash(token: string, signingKey: string): Buffer {
  if (typeof signingKey !== 'string' || signingKey === '') {
    throw new Error('トークンの署名鍵が空（RESET_TOKEN_SIGNING_KEY）');
  }
  return createHmac('sha256', signingKey).update(token, 'utf8').digest();
}

function mailTokenAad(authTokenId: string): string {
  return `${authTokenId}:${MAIL_TOKEN_AAD_PURPOSE}`;
}

/** 送る前のトークンを暗号化する（mail_token_encrypted・mail_token_key_version）。 */
export function encryptMailToken(token: string, authTokenId: string, ring: Keyring): { value: Buffer; version: number } {
  return seal(Buffer.from(token, 'utf8'), mailTokenAad(authTokenId), ring);
}

/** 送る前のトークンを戻す。行の id・鍵・保存値のどれかが違えば例外。 */
export function decryptMailToken(stored: Buffer, version: number, authTokenId: string, ring: Keyring): string {
  return open(stored, version, mailTokenAad(authTokenId), ring).toString('utf8');
}
