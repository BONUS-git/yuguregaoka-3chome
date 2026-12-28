// クライアントのモジュールの HTTP の呼び方と応答の読み分け（FR-129、ADR-0113 の D1、YGO-158）。
// React と DOM（document・window）に依らない。fetch は差し替えられる（既定は呼ぶたびに globalThis.fetch を引く）。
// - 要求の形は画面が使ってきた形と同じ: credentials は same-origin、Accept は JSON、本文があれば Content-Type も JSON。
// - 失敗の読み分け（api.md §2.4）: 409 → conflict、429 → rate_limited、400 で error.code が validation_failed →
//   validation_failed、それ以外の 200 でない応答 → http_error。本文から読むのは error.code だけ [assumed]。
// - 通信の失敗は network、200 でも本文が JSON として読めない・形が違えば malformed。例外を外に出さない。

/** 差し替えられる fetch の形。 */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** 既定の fetch。呼ぶたびに globalThis.fetch を引く（テストの差し替えが効くように）。 */
export const defaultFetch: FetchLike = (input, init) => globalThis.fetch(input, init);

/** 応答の読み分けの結果。 */
export type ApiFailure =
  | { readonly kind: 'validation_failed' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'rate_limited' }
  | { readonly kind: 'http_error'; readonly status: number; readonly code: string | null }
  | { readonly kind: 'malformed' }
  | { readonly kind: 'network' }
  | { readonly kind: 'invalid_input'; readonly fields: readonly string[] };

export type ApiResult<T> = { readonly kind: 'ok'; readonly value: T } | ApiFailure;

export interface RequestOptions {
  readonly fetch: FetchLike;
  readonly signal?: AbortSignal;
}

/** エラーの本文から error.code だけを読む。読めなければ null。 */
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

/** 成功でない応答を読み分ける。 */
export async function failureOf(res: Response): Promise<ApiFailure> {
  if (res.status === 409) return { kind: 'conflict' };
  if (res.status === 429) return { kind: 'rate_limited' };
  const code = await readErrorCode(res);
  if (res.status === 400 && code === 'validation_failed') return { kind: 'validation_failed' };
  return { kind: 'http_error', status: res.status, code };
}

/** GET で JSON を 1 回読み、200 なら read で形を確かめる（null なら malformed）。 */
export async function getJson<T>(
  path: string,
  read: (body: unknown) => T | null,
  opts: RequestOptions,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await opts.fetch(path, {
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

/** 状態を変える要求（POST・PATCH・PUT・DELETE）に付ける独自ヘッダ（ADR-0123 の D5。Cookie だけの経路の CSRF の検査）。 */
export const WRITE_HEADERS: Readonly<Record<string, string>> = { 'X-Requested-With': 'XMLHttpRequest' };

/** POST で JSON の本文を 1 回送る。success の状態なら ok（応答の本文は読まない）。 */
export async function postJson(
  path: string,
  body: unknown,
  success: number,
  opts: RequestOptions,
): Promise<ApiResult<null>> {
  let res: Response;
  try {
    res = await opts.fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...WRITE_HEADERS },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch {
    return { kind: 'network' };
  }
  if (res.status === success) return { kind: 'ok', value: null };
  return failureOf(res);
}
