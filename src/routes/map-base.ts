// 地図の土台の画像を配る経路（api.md §7 F-19、FR-103、ADR-0083 の D3・ADR-0084 の D3、YGO-118）。
// 土台は C1 の静的なファイル（src/client/map/town-base.svg）で、web が同じオリジンから配る。`/api/v1/` の外に置き、
// 地図のための API は入居の一覧だけのまま。どの要求にも同じバイト列を返す（読み込みのときに 1 回だけ読む）。
// Cookie を読まず Set-Cookie を返さない。流量の制限の規則の表（security.md §3.5）は `/api/v1/*` だけを受け持つので数えない。
// DB・鍵などの依存を持たない。
// 頭 [assumed]: content-type は image/svg+xml、nosniff、CSP は default-src 'none'（`<img>` で出すので画像の中から
// 何も読ませない。security.md §7 の T-07）、キャッシュは no-cache（変えたときに古い画像を出さない）。
import { readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';

/** 土台の画像のパス。 */
export const TOWN_BASE_PATH = '/map/town-base.svg';

const TOWN_BASE_SVG: Buffer = readFileSync(new URL('../client/map/town-base.svg', import.meta.url));

export function registerMapBaseRoute(app: FastifyInstance): void {
  app.get(TOWN_BASE_PATH, async (_request, reply) => {
    return reply
      .code(200)
      .header('content-type', 'image/svg+xml')
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', "default-src 'none'")
      .header('cache-control', 'no-cache')
      .send(TOWN_BASE_SVG);
  });
}
