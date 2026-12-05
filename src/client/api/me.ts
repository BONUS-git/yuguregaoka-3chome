// GET /api/v1/me の応答の読み方（FR-114、FR-129）。M1 の画面が使うのは自分の住所だけで、ほかの項目は読まない。

/** me の応答から住所だけを読む。形が違えば null。 */
export function readMeAddress(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const address = (body as { address?: unknown }).address;
  return typeof address === 'string' ? address : null;
}
