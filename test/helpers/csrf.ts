// Cookie だけの状態を変える要求の補助（YGO-224、ADR-0123）。値はどれも偽物（example.invalid）。

/** テストの要求の Host（偽のホスト名）。`Origin` を比べる起点は `https://town.example.invalid`。 */
export const TEST_HOST = 'town.example.invalid';
export const TEST_ORIGIN = `https://${TEST_HOST}`;

/** ブラウザーの書き込みの要求のヘッダ: Cookie・Host・同じ起点の Origin・独自ヘッダ。cookie を省くと Cookie なし。 */
export function browserHeaders(cookie?: string): Record<string, string> {
  return {
    ...(cookie === undefined ? {} : { cookie }),
    host: TEST_HOST,
    origin: TEST_ORIGIN,
    'x-requested-with': 'XMLHttpRequest',
  };
}
