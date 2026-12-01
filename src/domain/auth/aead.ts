// AES-256-GCM の封と開封（メールアドレスと送る前のトークンで共通、ADR-0021・ADR-0102 の D7）。
// 保存値の形は nonce（12 バイト）‖ 暗号文 ‖ 認証タグ（16 バイト）[assumed]。鍵は KeyProvider の鍵輪から受け取る。
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Keyring } from '../../adapters/keys/index.js';

const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/** いま使う版の鍵で暗号化する。aad は呼び出し側が用途ごとに決める。 */
export function seal(plain: Buffer, aad: string, ring: Keyring): { value: Buffer; version: number } {
  const version = ring.currentVersion;
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', ring.key(version), nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { value: Buffer.concat([nonce, body, cipher.getAuthTag()]), version };
}

/** 記録した版の鍵で復号する。AAD・鍵・保存値のどれかが違えば例外。 */
export function open(stored: Buffer, version: number, aad: string, ring: Keyring): Buffer {
  if (stored.length < NONCE_BYTES + TAG_BYTES) throw new Error('暗号文の長さが足りない');
  const nonce = stored.subarray(0, NONCE_BYTES);
  const tag = stored.subarray(stored.length - TAG_BYTES);
  const body = stored.subarray(NONCE_BYTES, stored.length - TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', ring.key(version), nonce, { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]);
}
