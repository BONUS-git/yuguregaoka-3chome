// クライアントのモジュールの HTTP の呼び方と、応答の読み分け（FR-129 の TC-093、ADR-0113、YGO-158）。
// このディレクトリ（src/client/api/）は画面の部品から独立したモジュールで、MVP の後の WebView のアプリからも使える形にする。
// - .ts だけを置き、react・react-dom を import せず、ブラウザの文書や窓の大域のオブジェクトを参照しない（jsdom なしで読み込める）。
// - fetch は差し替えられる（createClientApi の fetch）。既定は呼ぶたびに globalThis.fetch を引く（テストの spy が効く）。
// - 要求の形: credentials は same-origin、Accept: application/json。本文のある要求は Content-Type: application/json。
// - 成功は決まった状態（GET は 200、登録は 201）だけ。誤りの本文から読むのは error.code だけで、message・details は読まない。

/** 差し替えられる fetch の形。 */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** 既定の fetch。呼ぶたびに globalThis.fetch を引く。 */
export const defaultFetch: FetchLike = (input, init) => globalThis.fetch(input, init);

/** 呼び出しの結果の読み分け。invalid_input の fields は送る前の検査で誤りの見つかった項目の名前（registrations.ts）。 */
export type ApiResult<T> =
  | { readonly kind: 'ok'; readonly value: T }
  | { readonly kind: 'validation_failed' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'rate_limited' }
  | { readonly kind: 'http_error'; readonly status: number; readonly code: string | null }
  | { readonly kind: 'malformed' }
  | { readonly kind: 'network' }
  | { readonly kind: 'invalid_input'; readonly fields: readonly string[] };

export interface RequestOptions {
  readonly signal?: AbortSignal;
}

/** 誤りの本文から error.code だけを読む。読めなければ null。 */
async function readErrorCode(res: Response): Promise<string | null> {
  try {
    const body = (await res.json()) as unknown;
    if (typeof body !== 'object' || body === null) return null;
    const error = (body as { error?: unknown }).error;
    if (typeof error !== 'object' || error === null) return null;
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  } catch {
    return null;
  }
}

/** 決まった成功の状態でない応答を読み分ける。400 は code が validation_failed のときだけ validation_failed。 */
async function failureOf(res: Response): Promise<ApiResult<never>> {
  if (res.status === 409) return { kind: 'conflict' };
  if (res.status === 429) return { kind: 'rate_limited' };
  const code = await readErrorCode(res);
  if (res.status === 400 && code === 'validation_failed') return { kind: 'validation_failed' };
  return { kind: 'http_error', status: res.status, code };
}

/** GET で JSON を 1 回読み、read で形を確かめる。200 でなければ読み分け、形が違えば malformed、通信の失敗は network。 */
export async function getJson<T>(
  fetchFn: FetchLike,
  path: string,
  read: (body: unknown) => T | null,
  opts: RequestOptions = {},
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetchFn(path, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: opts.signal,
    });
  } catch {
    return { kind: 'network' };
  }
  if (res.status !== 200) return failureOf(res);
  let body: unknown;
  try {
    body = (await res.json()) as unknown;
  } catch {
    return { kind: 'malformed' };
  }
  const value = read(body);
  return value === null ? { kind: 'malformed' } : { kind: 'ok', value };
}

/** POST で JSON の本文を 1 回送る。success の状態なら ok（応答の本文は読まない）。通信の失敗は network。 */
export async function postJson(
  fetchFn: FetchLike,
  path: string,
  body: unknown,
  success: number,
  opts: RequestOptions = {},
): Promise<ApiResult<null>> {
  let res: Response;
  try {
    res = await fetchFn(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch {
    return { kind: 'network' };
  }
  if (res.status === success) return { kind: 'ok', value: null };
  return failureOf(res);
}
