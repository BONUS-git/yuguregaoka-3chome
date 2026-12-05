// GET /me の応答の読み方（FR-114 の地図の画面、FR-129、YGO-158）。M1 の画面は住所だけを使う。

/** me の応答から住所だけを読む。形が違えば null。 */
export function readMeAddress(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const address = (body as { address?: unknown }).address;
  return typeof address === 'string' ? address : null;
}
