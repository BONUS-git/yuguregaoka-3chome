# YGO-213 Capacitor の依存を足し、Xcode をマスターの用意に載せる
状態: open
M: M6
種類: 道具の追加
担当: ジョブ
親: YGO-150
依存: YGO-212

## 目的
YGO-150 の子。iOS の殻に要る道具を足す。MVP の受け入れの後に着手する。M6 の範囲と A-01〜A-21 には入らない。

## 範囲
### やること
- `package.json` に `@capacitor/core`・`@capacitor/cli`・`@capacitor/ios` を、`^`・`~` なしの固定の版で足す。ロックファイルは ADR-0106 の D1 の手順でそろえる: ジョブが変更の中で `npm install --package-lock-only --ignore-scripts` を 1 回試す。作れなければ D2 のとおり、手で書かず、止まった段と出たエラーの行をこのチケットの「確かめた事実」に書く（秘書の準備の段階がロックファイルを作ることは当てにしない）。
- `.ai/environment.md` の最後の節「マスターが用意するもの」の表に、Xcode の行を 5 列で足す。確かめ方は `xcodebuild -version`、待つチケットは YGO-214・YGO-216。

### やらないこと
- `scripts/check.sh` の変更。
- iOS の雛形・`scripts/build.sh`（YGO-214 が受け持つ）。
- ストアへの配布・署名・アカウントの利用・デプロイ。Xcode は「マスターの用意が要る」とだけ書く。

## 受け入れ確認
- [ ] 1. `package.json` の 3 つの依存が固定の版で、ロックファイルの版と一致する
- [ ] 2. `.ai/environment.md` の「マスターが用意するもの」の表に Xcode の行が 5 列である
- [ ] 3. `scripts/check.sh` の命令の行を変えていない
- [ ] 4. `sh scripts/prepare.sh` と `sh scripts/check.sh` が 0 で終わり、後者は `check: ok` で終わる
- [ ] 5. ロックファイルを作れなかったときは、止まった段とエラーの行がこのチケットの「確かめた事実」に書かれている
