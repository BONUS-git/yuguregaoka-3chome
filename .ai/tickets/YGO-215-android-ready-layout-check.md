# YGO-215 Android を足せる構成の確かめを足す
状態: done
M: M6
種類: 実装
担当: ジョブ
親: YGO-150
依存: YGO-214

## 目的
YGO-150 の子。iOS に固有のファイルが `app/` の中に閉じていることを、`scripts/checks/` の台本で確かめる。MVP の受け入れの後に着手する。M6 の範囲と A-01〜A-21 には入らない。

## 範囲
### やること
- `scripts/checks/app-shell-layout.sh` を 1 ファイルだけ足す（足すだけなので承認は待たない）。点検は次の 2 つ。
  - `app/` の外に、iOS に固有のファイル（`.swift`・`.xcodeproj`・`Podfile` など）がない。
  - `src/` が `app/` を読まない。
- `app/` がなく、iOS に固有のファイルが外にだけある木は、飛ばさずに失敗にする。
- 理由: YGO-213（Capacitor の依存）は取り下げになり、殻は npm の依存を足さない（G-140）ので、点検は依存の有無でなく、`app/` と外の置き場で見る。
- 失敗する木と通る木を確かめる `test/sh/` のテストと、その TC の行を足す。
- `.ai/app-shell.md` に、Android を足す手順の節を書く。

### やらないこと
- `scripts/check.sh` の変更・既にある `scripts/checks/` のファイルの変更。
- Android のビルド。
- ストアへの配布・署名・アカウントの利用・デプロイ。

## 受け入れ確認
- [x] 1. `scripts/checks/app-shell-layout.sh` がある
- [x] 2. その名前が `test/sh/` のテストに挙がっていて、失敗する木と通る木の両方を確かめている（`test/sh/test_TC_156_app_shell_layout_check.sh`）
- [x] 3. `app/` がなく、iOS に固有のファイルが外にだけある木で失敗することをテストが確かめている（ケース 3）
- [x] 4. テスト項目書に TC の行がある（TC-156。`roadmap.md` §4 の「MVP の後のチケット」の表にも書いた）
- [x] 5. `.ai/app-shell.md` に Android を足す手順の節がある（§8）
- [x] 6. `sh scripts/check.sh` が `check: ok` で終わる

## 確かめた事実
- 台本は `.git`・`node_modules`・`test-results`・`app/` に入らず、何も書かない。点検は iOS に固有のファイル名の一覧 `[assumed]` と、`src/` の `./`・`../`・`/app/` の指定を解いた先で見る（`src/app.ts` と根の `app/` を取り違えない）。
- `check.sh` は `scripts/checks/` をすべて動かす既にある行で台本を動かす。`check.sh` の命令と既にある `scripts/checks/` のファイルは変えていない。
