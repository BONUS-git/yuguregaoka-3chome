# YGO-215 Android を足せる構成の確かめを足す
状態: open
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
- [ ] 1. `scripts/checks/app-shell-layout.sh` がある
- [ ] 2. その名前が `test/sh/` のテストに挙がっていて、失敗する木と通る木の両方を確かめている
- [ ] 3. `app/` がなく、iOS に固有のファイルが外にだけある木で失敗することをテストが確かめている
- [ ] 4. テスト項目書に TC の行がある
- [ ] 5. `.ai/app-shell.md` に Android を足す手順の節がある
- [ ] 6. `sh scripts/check.sh` が `check: ok` で終わる
