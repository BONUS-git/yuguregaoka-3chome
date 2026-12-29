# WebView の殻の構成（MVP の後、YGO-150）

MVP の後の設計の文書（YGO-150 の子。M: M6 を名乗るが、M6 の範囲の外。G-112）。YGO-212 が書く。MVP と A-01〜A-21 の外（ADR-0115 の D6）。
雛形とビルドは YGO-214 が受け持つ。npm の依存（Capacitor など）は足さず、ネイティブの最小の雛形で包む。Capacitor にするかは G-140 に置く。

## 1. 置き場 `[assumed]`

- アプリの殻は `app/` に置く。iOS は `app/ios/`（XcodeGen の設定 `project.yml` と、Swift・`Info.plist` の `App/`）。Android は後で `app/android/`。
- Xcode のプロジェクト（`App.xcodeproj`）はコミットしない。`scripts/build.sh` が `project.yml` から作る。
- 同じレポジトリに置く（ADR-0115 の D5）。

## 2. 載せるもの

- `npm run build`（Vite）の出力 `dist/` をそのまま載せる。`scripts/build.sh` が `dist/` を `app/ios/App/public/` に写してアプリに同梱する（`.gitignore` 済み）。
- WKWebView が、独自の scheme `ygo-shell` の handler で同梱した `public/` を読む（`ygo-shell://localhost/index.html`）。Vite の `base` は `/` のままで、`/assets/…` の絶対のパスがそのまま解ける。handler は `public/` の外を指すパス（`..` で外に出るもの）とないファイルに 404 を返す。`ygo-shell` 以外へのページの移動は取り消す。
- 別の UI は作らない（ADR-0115 の D3・D4）。アプリの中で動くのは web プロセスが配るものと同じ SPA。
- `dist/` は `.gitignore` 済み。幅とタッチの決まりは ADR-0114 に従う。

## 3. 共有の API とのつなぎ方

- 認証はトークンだけを使う。`POST /api/v1/session-tokens` で発行し、`Authorization: Bearer` で送る（ADR-0116 の D1・D8〜D11）。
- `POST /api/v1/sessions` は呼ばず、`__Host-session` Cookie も持たない。D9 の断る条件（Cookie とトークンの両方）に当たらないようにするため。
- 契約は `.ai/api.md` §3「契約の版」に従う（今は `1.0`・`/api/v1`）。`src/client/api/` のモジュールと `API_CONTRACT_VERSION` をそのまま使い、殻だけの経路は作らない（FR-129・FR-131）。
- 殻の雛形は API につながない。つなぎ方（`Origin`・CORS・API の起点の与え方・トークンの置き場）は G-138 の暫定に置き、実装は M6 を今の M にするときに切るチケットが受け持つ。

## 4. iOS に固有のファイル

- Xcode のプロジェクト・`Info.plist`・Swift・パッケージのマニフェストは `app/ios/` の外に置かない。`src/`・`test/`・`scripts/` にも置かない。Android を足すときに `src/` を変えずに済む。
- 点検: 殻の形と署名の値（`scripts/checks/ios-shell.sh`、TC-128。YGO-214）と、置き場（iOS に固有のファイルが `app/` の外になく、`src/` が `app/` を読まないこと。`scripts/checks/app-shell-layout.sh`、TC-156。YGO-215）に分ける。どちらも `check.sh` から動き、Xcode を要らない。署名なしのビルドの台本は `scripts/build.sh`（TC-127）。Xcode がマスターの用意であることは `environment.md` の「マスターが用意するもの」の節にある（YGO-218）。
- 署名・ストアへの配布・アカウントは作らない（ADR-0115 の D5）。要るものは「マスターの用意が要る」とだけ書く。

## 5. 突き合わせの表

| 決定 | この構成 | 合うか |
|---|---|---|
| ADR-0115 D4（WebView の最小の殻、Capacitor は G-140、同じ SPA、別の UI なし） | WKWebView に Vite の出力をそのまま同梱し、同じ SPA を載せる（§2） | 合う |
| ADR-0115 D5（同じレポジトリ、iOS が先、Android も視野、ストアに出さない） | `app/` に置き、iOS を先に作り、Android も足せる（§1・§4・§8、TC-156）。ストアには出さない | 合う |
| ADR-0115 D6（MVP の外） | 受け入れ条件（A-01〜A-21）に入れない。`check.sh` は Xcode を要らない（§7） | 合う |
| ADR-0113（M1 の分離・トークン・版・幅） | その上に載せ、作り直さない（§2・§3） | 合う |
| ADR-0116（トークンの認証） | トークンだけを使う（§3）。D9 の起点と CORS は G-138 の暫定（M6） | 合う |
| ADR-0076・ADR-0122 | アプリは通知を出さず、購読を作らない（§6） | 合う |

設計の上では D4〜D6 と食い違わないので、今は ADR-0115 を置き換えない。Capacitor にするかの確かめは G-140 で行い、するなら G-140 を決定にし、ADR-0115 の D4 の括弧の中（今の雛形）を書き直す。依存とロックファイルは ADR-0106 に従って足す。

## 6. アプリの通知

アプリは通知を出さず購読を作らない。Web Push に任せる（ADR-0122）。APNs は計画だけ（G-139）。

## 7. 署名なしのビルド

`scripts/build.sh`（TC-127）。マスターの手元と CI の macOS で動かし、`check.sh` からは呼ばず、秘書のジョブでは動かさない。

1. Xcode の確かめ: `xcodebuild` がない・`xcodebuild -version` の主版が 26 未満・読めないときは、「マスターの用意が要る」を出して 0 以外で終わる（黙って飛ばさない）。
2. 道具: `node_modules/vite` がなければ `scripts/prepare.sh`、`xcodegen` がなければ `brew install xcodegen`（brew もなければ失敗）。XcodeGen の主版は 2。
3. `npm run build` → `dist/` を `app/ios/App/public/` に写す → `xcodegen generate` → `xcodebuild`（`-sdk iphonesimulator`・`CODE_SIGNING_ALLOWED=NO`）。署名の ID・チーム・archive・配布は書かない。
4. 出力は `app/ios/build/`。`app/ios/App/public/`・`app/ios/*.xcodeproj/`・`app/ios/build/` はコミットしない（`.gitignore`）。

Xcode はマスターの用意（`environment.md`）で、XcodeGen は build.sh が入れる。署名の値と配布の命令がないことは `ios-shell.sh`（TC-128）が確かめる。実機に近い確かめ（シミュレータでの起動）は MC-010（YGO-216）。

## 8. Android を足す手順 `[assumed]`

Android は MVP の後に足す（YGO-150）。今は作らない。足すときの手順と、足せる置き場であることの確かめ（`app-shell-layout.sh`、TC-156）を書く。

1. 置き場は `app/android/`。Gradle の設定・Kotlin（Java）・`AndroidManifest.xml` はここに閉じ、`src/`・`test/`・`scripts/` に置かない（§4）。
2. `dist/` を `app/android/` の `assets/public/` に写し、`WebViewAssetLoader` で読む（iOS の `ygo-shell` の handler に当たる）。Vite の `base` は `/` のまま。`public/` の外を指すパスとないファイルは 404 にし、同梱した起点の外へのページの移動は取り消す（§2）。
3. `scripts/build.sh` の共通の段（`npm run build`・`dist/` の用意）は分けずに使い、Android の段だけ足す。署名の設定（keystore・署名の ID）は置かず、debug のビルドだけにする。JDK と Android SDK はマスターの用意で、ないときは「マスターの用意が要る」を出して 0 以外で終わる（黙って飛ばさない。§7 の 1 と同じ）。`check.sh` は呼ばない。
4. 出力（`app/android/build/`・`app/android/.gradle/`・`app/android/app/src/main/assets/public/` など）は `.gitignore` に足す。
5. Android の形の点検（要るファイル・署名の値がない・URL の文字列がない）は、新しい `scripts/checks/android-shell.sh` として足し、TC を 1 つ置く。`ios-shell.sh` の形に合わせる。
6. Capacitor にするとき（G-140）は、2・3 を書き直す。
