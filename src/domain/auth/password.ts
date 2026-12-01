// パスワードのハッシュ（Argon2id、security.md §3.2・ADR-0111）。Node.js の組み込みの node:crypto を使い、依存を足さない。
// 保存の形は PHC の文字列: $argon2id$v=19$m=<KiB>,t=<回>,p=<並列>$<塩 b64>$<ハッシュ b64>（b64 は = なし）。
import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

// パラメータ [assumed]（ADR-0111 の D2）: m=19456 KiB・t=2・p=1、塩 16 バイト、出力 32 バイト。
export const ARGON2_MEMORY_KIB = 19456;
export const ARGON2_PASSES = 2;
export const ARGON2_PARALLELISM = 1;
const SALT_BYTES = 16;
const TAG_BYTES = 32;
const ARGON2_VERSION = 19;

function derive(
  plain: string,
  nonce: Buffer,
  memory: number,
  passes: number,
  parallelism: number,
  tagLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      'argon2id',
      { message: Buffer.from(plain, 'utf8'), nonce, memory, passes, parallelism, tagLength },
      (err, derived) => (err ? reject(err) : resolve(derived)),
    );
  });
}

const b64 = (b: Buffer): string => b.toString('base64').replace(/=+$/, '');

/** パスワードを Argon2id でハッシュにし、PHC の文字列で返す。 */
export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const tag = await derive(plain, salt, ARGON2_MEMORY_KIB, ARGON2_PASSES, ARGON2_PARALLELISM, TAG_BYTES);
  return (
    `$argon2id$v=${ARGON2_VERSION}$m=${ARGON2_MEMORY_KIB},t=${ARGON2_PASSES},p=${ARGON2_PARALLELISM}` +
    `$${b64(salt)}$${b64(tag)}`
  );
}

const PHC = /^\$argon2id\$v=19\$m=([1-9][0-9]*),t=([1-9][0-9]*),p=([1-9][0-9]*)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

/** PHC の文字列に記録したパラメータで計算し直し、一定時間で比べる。形が違えば false。 */
export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  const m = PHC.exec(stored);
  if (m === null) return false;
  const salt = Buffer.from(m[4]!, 'base64');
  const expected = Buffer.from(m[5]!, 'base64');
  if (salt.length < 8 || expected.length < 4) return false;
  const got = await derive(plain, salt, Number(m[1]), Number(m[2]), Number(m[3]), expected.length);
  return got.length === expected.length && timingSafeEqual(got, expected);
}
