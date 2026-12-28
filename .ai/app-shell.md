# WebView の殻の構成（MVP の後、YGO-150）

M6 の設計の文書。YGO-150 の子 YGO-212 が書く。MVP と A-01〜A-21 の外（ADR-0115 の D6）。
雛形とビルドは YGO-214、依存（Capacitor）は YGO-213 が受け持つ。MVP のあいだは `app/` も依存もレポジトリに入れない。

## 1. 置き場 `[assumed]`

- アプリの殻は `app/` に置く。設定は `app/capacitor.config.ts`、iOS は `app/ios/`、Android は後で `app/android/`（`npx cap add android`）。
- 同じレポジトリに置く（ADR-0115 の D5）。`app/` は YGO-214 が置く。

## 2. 載せるもの

- `npm run build`（Vite）の出力 `dist/` をそのまま載せる。`webDir` は `../dist` `[assumed]`。
- 別の UI は作らない（ADR-0115 の D3・D4）。アプリの中で動くのは web プロセスが配るものと同じ SPA。
- `dist/` は `.gitignore` 済み。幅とタッチの決まりは ADR-0114 に従う。

## 3. 共有の API とのつなぎ方

- 認証はトークンだけを使う。`POST /api/v1/session-tokens` で発行し、`Authorization: Bearer` で送る（ADR-0116 の D1・D8〜D11）。
- `POST /api/v1/sessions` は呼ばず、`__Host-session` Cookie も持たない。D9 の断る条件（Cookie とトークンの両方）に当たらないようにするため。
- 契約は `.ai/api.md` §3「契約の版」に従う（今は `1.0`・`/api/v1`）。`src/client/api/` のモジュールと `API_CONTRACT_VERSION` をそのまま使い、殻だけの経路は作らない（FR-129・FR-131）。
- 決まっていない細部（WebView の起点からの `Origin`・CORS・API の起点の与え方・トークンの置き場）は G-138 の暫定に置く。

## 4. iOS に固有のファイル

- Xcode のプロジェクト・`Info.plist`・Swift・パッケージのマニフェストは `app/ios/` の外に置かない。`src/`・`test/`・`scripts/` にも置かない。Android を足すときに `src/` を変えずに済む。
- 受け持ち: 点検の台本は YGO-215、署名なしのビルドの台本は YGO-214。Xcode がマスターの用意であることは `environment.md` の「マスターが用意するもの」の節にある（YGO-218）。
- 署名・ストアへの配布・アカウントは作らない（ADR-0115 の D5）。要るものは「マスターの用意が要る」とだけ書く。

## 5. 突き合わせの表

| 決定 | この構成 | 合うか |
|---|---|---|
| ADR-0115 D4（Capacitor を第一候補、同じ SPA、別の UI なし） | `webDir` に Vite の出力をそのまま取り、同じ SPA を載せる（§2） | 合う |
| ADR-0115 D5（同じレポジトリ、iOS が先、Android も視野、ストアに出さない） | `app/` に置き、iOS を先に作り、Android も足せる（§1・§4）。ストアには出さない | 合う |
| ADR-0115 D6（MVP の外） | MVP のあいだは `app/` も依存も入れない | 合う |
| ADR-0113（M1 の分離・トークン・版・幅） | その上に載せ、作り直さない（§2・§3） | 合う |
| ADR-0116（トークンの認証） | トークンだけを使う（§3）。D9 の起点と CORS は G-138 の暫定（M6） | 合う |
| ADR-0076・ADR-0122 | アプリは通知を出さず、購読を作らない（§6） | 合う |

設計の上では D4〜D6 と食い違わないので、今は ADR-0115 を置き換えない。Capacitor が動くかの確かめは YGO-214・YGO-216 で行い、合わなければ D4 のとおり置き換える。

## 6. アプリの通知

アプリは通知を出さず購読を作らない。Web Push に任せる（ADR-0122）。APNs は計画だけ（G-139）。
