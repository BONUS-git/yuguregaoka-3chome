// メールアドレスの暗号化と検索の HMAC（ADR-0080・ADR-0021、db.md §2 の credentials）。
// 鍵は KeyProvider（YGO-085）から受け取り、ここでは鍵の値を持たない。
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import type { Keyring } from '../../adapters/keys/index.js';

const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/** 検索用の HMAC-SHA-256。小文字にそろえてから計算する（db.md §2 の email_hmac [assumed]）。いま使う版で計算する。 */
export function emailHmac(email: string, ring: Keyring): { value: Buffer; version: number } {
  const version = ring.currentVersion;
  const value = createHmac('sha256', ring.key(version)).update(email.toLowerCase(), 'utf8').digest();
  return { value, version };
}

/**
 * AES-256-GCM で暗号化する。AAD は resident_id（db.md §2）。
 * 保存値の形は nonce（12 バイト）‖ 暗号文 ‖ 認証タグ（16 バイト）[assumed]。いま使う版の鍵を使う。
 */
export function encryptEmail(email: string, residentId: string, ring: Keyring): { value: Buffer; version: number } {
  const version = ring.currentVersion;
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', ring.key(version), nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(residentId, 'utf8'));
  const body = Buffer.concat([cipher.update(email, 'utf8'), cipher.final()]);
  return { value: Buffer.concat([nonce, body, cipher.getAuthTag()]), version };
}

/** 記録した版の鍵で復号する。AAD・鍵・保存値のどれかが違えば例外。 */
export function decryptEmail(stored: Buffer, version: number, residentId: string, ring: Keyring): string {
  if (stored.length < NONCE_BYTES + TAG_BYTES) throw new Error('暗号化したメールアドレスの長さが足りない');
  const nonce = stored.subarray(0, NONCE_BYTES);
  const tag = stored.subarray(stored.length - TAG_BYTES);
  const body = stored.subarray(NONCE_BYTES, stored.length - TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', ring.key(version), nonce, { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(residentId, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}
