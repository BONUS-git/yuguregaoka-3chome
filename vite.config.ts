import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

// web の画面の開発のサーバー（npm run dev:client）と build（npm run build）の設定（YGO-169、G-109、.ai/environment.md §3.2）。
// Vitest の設定は vitest.config.ts で、この設定は Vitest の設定としては使わない。TC-100 は devApiTargetOf を確かめるために
// このファイルを import し、そのとき vite と @vitejs/plugin-react も読まれ、TOWN_BASE_FILE のパスの計算も走るが、
// defineConfig に関数を渡しているので、import しても環境変数の読み込みもサーバーの起動も起きない。
// main.tsx はテストから読まない。check.sh は dev:client を動かさない。build は check.sh の 1 の段の続き（vite build の段）が、
// 出力をレポジトリの外の一時ディレクトリにし、CLIENT_DEV_API_TARGET を空にして動かす（YGO-170、TC-101）。
// - 待ち受けは 127.0.0.1:5173 だけ（LAN に開かない）。
// - CLIENT_DEV_API_TARGET が空なら、web のサーバー（G-088、M2）なしで画面を描けるよう、/api/v1 の候補・入居の一覧・/me・登録と
//   /map/town-base.svg に偽の応答を返す [assumed]。住所は test/registration-picker-fixture.tsx と同じ架空の値。
// - CLIENT_DEV_API_TARGET に値があれば、/api と /map/town-base.svg をその先（動いている web）へ中継する。
//   中継先は http: のループバック（127.0.0.1・localhost・[::1]）だけを許し、ほかは値を出さずに起動を断る [assumed]。

const DEV_HOST = '127.0.0.1';
const DEV_PORT = 5173;
const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '[::1]'];

/** 中継先の値を確かめる。空なら null（偽の応答を使う）。ループバックの http: でなければ投げる（値は出さない）。 */
export function devApiTargetOf(value: string | undefined): string | null {
  if (value === undefined || value.trim() === '') return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('CLIENT_DEV_API_TARGET が URL として読めない（例: http://127.0.0.1:3000。.ai/environment.md §8.1）');
  }
  if (url.protocol !== 'http:' || !LOOPBACK_HOSTS.includes(url.hostname)) {
    throw new Error('CLIENT_DEV_API_TARGET は http: のループバック（127.0.0.1・localhost・[::1]）だけを許す（.ai/environment.md §8.1）');
  }
  return url.origin;
}

// 偽の応答の値（どれも架空の住所と名前。本物と見分けのつく値）。
const FAKE_CANDIDATES = ['夕暮ヶ丘三丁目 4-7', '夕暮ヶ丘三丁目 12-30'];
const FAKE_HOUSES = [
  { address: '夕暮ヶ丘三丁目 1-1', occupied: false },
  { address: '夕暮ヶ丘三丁目 2-5', occupied: true },
  { address: '夕暮ヶ丘三丁目 4-7', occupied: false },
  { address: '夕暮ヶ丘三丁目 12-30', occupied: false },
];
const FAKE_ME = { address: '夕暮ヶ丘三丁目 2-5', nickname: '偽の住民', bio: '' };
// URL のオブジェクトを使わず文字列から作る（jsdom の環境のテストから読んでも、読み込みの時点で失敗しない）。
const TOWN_BASE_FILE = join(dirname(fileURLToPath(import.meta.url)), 'src', 'client', 'map', 'town-base.svg');

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/** 開発のサーバーだけで偽の応答を返すプラグイン（build には入らない）。 */
function fakeApi(): Plugin {
  return {
    name: 'yuguregaoka-dev-fake-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const path = (req.url ?? '').split('?')[0];
        const method = req.method ?? 'GET';
        if (path === '/map/town-base.svg' && method === 'GET') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'image/svg+xml');
          res.end(readFileSync(TOWN_BASE_FILE));
          return;
        }
        if (!path.startsWith('/api/')) {
          next();
          return;
        }
        if (method === 'GET' && path === '/api/v1/addresses/candidates') {
          sendJson(res, 200, { candidates: FAKE_CANDIDATES.map((address) => ({ address })) });
        } else if (method === 'GET' && path === '/api/v1/addresses/occupancy') {
          sendJson(res, 200, { houses: FAKE_HOUSES });
        } else if (method === 'GET' && path === '/api/v1/me') {
          sendJson(res, 200, FAKE_ME);
        } else if (method === 'POST' && path === '/api/v1/registrations') {
          // 本文は読み捨て、記録も出力もしない。
          req.resume();
          req.on('end', () => sendJson(res, 201, { status: 'accepted' }));
        } else {
          sendJson(res, 404, { error: { code: 'not_found' } });
        }
      });
    },
  };
}

export default defineConfig(() => {
  const target = devApiTargetOf(process.env.CLIENT_DEV_API_TARGET);
  return {
    plugins: target === null ? [react(), fakeApi()] : [react()],
    server: {
      host: DEV_HOST,
      port: DEV_PORT,
      strictPort: true,
      proxy:
        target === null
          ? undefined
          : {
              '/api': { target, changeOrigin: false },
              '/map/town-base.svg': { target, changeOrigin: false },
            },
    },
  };
});
