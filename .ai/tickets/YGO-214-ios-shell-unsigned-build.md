# YGO-214 iOS の殻の雛形と、署名なしのビルドの台本
状態: open
M: M6
種類: 実装
担当: ジョブ
親: YGO-150
依存: YGO-213

## 目的
YGO-150 の子。iOS の殻の雛形を `app/` に置き、`scripts/build.sh` で署名なしのビルドを動かせるようにする。MVP の受け入れの後に着手する。M6 の範囲と A-01〜A-21 には入らない。

## 範囲
### やること
- `app/capacitor.config.ts` と `app/ios/` の雛形を置く。署名の値は入れない。
- `scripts/build.sh` を新しく足す。vite build、`npx cap sync ios`、`xcodebuild … CODE_SIGNING_ALLOWED=NO` の順に動かす。Xcode がなければ「マスターの用意が要る」と出して 0 以外で終わり、黙って飛ばさない。`check.sh` からは呼ばない。
- Xcode の主版を決め、`environment.md` の「マスターが用意するもの」の表への足し方（秘書の決まった形に合わせる）と §3.1 を決めて直す。
- 偽の `xcodebuild` を使う `test/sh/` のテストと、その TC の行を足す。YGO-216 が使う MC の行（担当はマスター）も足す。

### やらないこと
- `scripts/check.sh` の命令の行の変更。
- ストアへの配布・署名・アカウントの利用・デプロイ。
- Android（YGO-215）。

## 受け入れ確認
- [ ] 1. iOS に固有のファイル（`.swift`・`.xcodeproj`・`Podfile` など）が `app/` の外にない
- [ ] 2. `scripts/build.sh` に `CODE_SIGNING_ALLOWED=NO` があり、署名の ID がない
- [ ] 3. `scripts/build.sh` が、`xcodebuild` がないとき 0 以外で終わることを `test/sh/` のテストが確かめている
- [ ] 4. テスト項目書に、このテストの TC の行と、マスターが確かめる MC の行がある
- [ ] 5. `scripts/check.sh` の命令の行を変えていない
- [ ] 6. `sh scripts/check.sh` が `check: ok` で終わる
- [ ] 7. `environment.md` に Xcode の主版が書かれ、「マスターが用意するもの」の表への足し方が秘書の決まった形と合っている
