# YGO-214 iOS の殻の雛形と、署名なしのビルドの台本
状態: done
M: M6
種類: 実装
担当: ジョブ
親: YGO-150
依存: なし

## 目的
YGO-150 の子。npm の依存を足さない iOS の殻の雛形を `app/ios/` に置き、`scripts/build.sh` で署名なしのビルドを動かせるようにする。秘書のジョブの指示（AUT-106。M1 の残りが承認待ち・答え待ちで進められないため）で MVP の受け入れより前に置く。M6 の範囲と A-01〜A-21 には入らない。

## 範囲
### やること
- `app/ios/` に最小の殻を置く（`.ai/app-shell.md` §1・§2）。WKWebView が、アプリに同梱した `dist/` を独自の scheme `ygo-shell` の handler で読む。署名の値は入れない。Xcode のプロジェクトはコミットせず、XcodeGen の `project.yml` から build.sh が作る `[assumed]`。
- `scripts/build.sh` を新しく足す。Xcode の確かめ → 道具（XcodeGen は build.sh が入れる）→ `npm run build` → `dist/` を殻に写す → `xcodegen generate` → `xcodebuild … CODE_SIGNING_ALLOWED=NO` の順。Xcode がなければ「マスターの用意が要る」と出して 0 以外で終わり、黙って飛ばさない。`check.sh` からは呼ばない。秘書のジョブでは動かさない（CI の macOS とマスターが動かす）。
- `scripts/checks/ios-shell.sh` を 1 ファイル足す（殻の形と署名の値の点検。TC-128）。`check.sh` の命令は変えない（`scripts/checks/` をすべて動かす行が既にある）。
- 偽の `xcodebuild` を使う `test/sh/` のテスト（TC-127）と、`ios-shell.sh` のテスト（TC-128）、TC の行と、YGO-216 が使う MC の行（MC-010・MC-011。担当はマスター）を足す。
- Xcode の主版（26 以上）を決め、`environment.md` の「マスターが用意するもの」の本文と §3.1 を直す（表への足し方は G-141）。
- Capacitor を前提にしていた文書（`app-shell.md`・ADR-0115 の D4 と影響・G-138・YGO-150・YGO-215）を、この構成に合わせて直す。

### やらないこと
- `package.json`・ロックファイル・npm の依存の追加（YGO-213 の取り下げ。Capacitor にするかは G-140）。
- `scripts/check.sh` の命令の行の変更。
- ストアへの配布・署名・アカウントの利用・デプロイ。
- 共有の API へのつなぎ方の実装（G-138）。
- Android（YGO-215）。

## 範囲を直した理由
YGO-213（Capacitor の依存を足す）は 3 回通らず、取り下げになった。このチケットの前の範囲（`app/capacitor.config.ts`・`npx cap sync ios`）は Capacitor を前提にしていたので、秘書のジョブの指示（AUT-106。`package.json` とロックファイルを変えず、Capacitor の CLI を使わずに置ける雛形にする）に合わせて、範囲と受け入れ確認を直した。Capacitor にするかは G-140 の暫定に置いた。ADR は置き換えず、ADR-0115 の D4 と影響の行だけを今の決定に書き直した。MVP の受け入れより前に置くのも同じ指示による（M1 の残りが進められないため）。

## 受け入れ確認
- [x] 1. iOS に固有のファイル（`.swift`・`.xcodeproj`・`Podfile`・`Info.plist`・`project.yml`）が `app/` の外にない（下の「確かめた事実」。続けて確かめる点検は YGO-215）
- [x] 2. `scripts/build.sh` に `CODE_SIGNING_ALLOWED=NO` があり、署名の ID がない（TC-127 の (6)・TC-128 の (4)）
- [x] 3. `scripts/build.sh` が、`xcodebuild` がないとき 0 以外で終わり「マスターの用意が要る」を出すことを `test/sh/` のテスト（TC-127）が確かめている
- [x] 4. テスト項目書に TC-127・TC-128 の行と、マスターが確かめる MC-010・MC-011 の行がある
- [x] 5. `scripts/check.sh` の命令の行と `package.json`・ロックファイルを変えていない
- [x] 6. `sh scripts/check.sh` が `check: ok` で終わる（手元の PostgreSQL 18 で通り、`ios-shell: ok`・TC-127・TC-128 も通った。initdb の段は既知の CI の赤で、触れていない）
- [x] 7. `environment.md` の本文に主版（26 以上）と、表に行を置かない暫定があり、表への足し方は G-141 に持ち越した
- [x] 8. 持ち越しは G-140（Capacitor にするか）・G-138（共有の API へのつなぎ方）・G-141（Xcode を表にどう書くか）の行にある

## 確かめた事実
- 次の検索（`app/` の外の `.swift`・`.xcodeproj`・`Podfile`・`Info.plist`・`project.yml`）は、`app/ios/` の 5 ファイルだけを返し、`app/` の外には何も返さなかった: `**/{*.swift,*.xcodeproj,Podfile,Info.plist,project.yml}`。
- `build.sh` そのもの（実際の Xcode のビルド）は、ジョブでは動かしていない。CI の macOS とマスター（MC-010）が確かめる。
