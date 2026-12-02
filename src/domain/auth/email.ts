// メールアドレスの暗号化と検索の HMAC（ADR-0080・ADR-0021、db.md §2 の credentials）。
// 鍵は KeyProvider（YGO-085）から受け取り、ここでは鍵の値を持たない。
import { createHmac } from 'node:crypto';
import type { Keyring } from '../../adapters/keys/index.js';
import { open, seal } from './aead.js';

/** 検索用の HMAC-SHA-256。小文字にそろえてから計算する（db.md §2 の email_hmac [assumed]）。いま使う版で計算する。 */
export function emailHmac(email: string, ring: Keyring): { value: Buffer; version: number } {
  const version = ring.currentVersion;
  const value = createHmac('sha256', ring.key(version)).update(email.toLowerCase(), 'utf8').digest();
  return { value, version };
}

/**
 * 鍵輪のすべての版で計算した HMAC（版の小さい順）。ログインは (版, 値) の組で引き、HMAC の鍵の入れ替えの
 * あいだも新旧のどちらの版の行も見つける（db.md §2・environment.md §8.3）。
 */
export function emailHmacsAllVersions(email: string, ring: Keyring): { value: Buffer; version: number }[] {
  const normalized = email.toLowerCase();
  return ring.versions.map((version) => ({
    version,
    value: createHmac('sha256', ring.key(version)).update(normalized, 'utf8').digest(),
  }));
}

/**
 * AES-256-GCM で暗号化する。AAD は resident_id（db.md §2）。
 * 保存値の形は nonce（12 バイト）‖ 暗号文 ‖ 認証タグ（16 バイト）[assumed]（aead.ts）。いま使う版の鍵を使う。
 */
export function encryptEmail(email: string, residentId: string, ring: Keyring): { value: Buffer; version: number } {
  return seal(Buffer.from(email, 'utf8'), residentId, ring);
}

/** 記録した版の鍵で復号する。AAD・鍵・保存値のどれかが違えば例外。 */
export function decryptEmail(stored: Buffer, version: number, residentId: string, ring: Keyring): string {
  return open(stored, version, residentId, ring).toString('utf8');
}
