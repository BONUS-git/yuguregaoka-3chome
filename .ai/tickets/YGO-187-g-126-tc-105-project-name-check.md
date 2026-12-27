# YGO-187 G-126 TC-105 名前「夕暮ヶ丘三丁目」の確かめを check.sh の台本にする
状態: done
M: M1
種類: 実装
担当: ジョブ

## 目的
G-126 の REQ-001（名前は「夕暮ヶ丘三丁目」とする。受ける行は NFR-093）の確かめ TC-105 を動かす。原文の「昭和SNS（仮）」が、原文の引用のほかのどこにも出ず、web のどの画面の title にも「夕暮ヶ丘三丁目」が入っていることを、`sh scripts/check.sh` が毎回確かめる。

## 依存
- 前に要るチケット: なし
- 待つもの: なし

## 範囲
- `scripts/checks/` に台本を 1 ファイル足す（足すだけなので承認を待たない）。`.ai/tests/test-plan.md` の TC-105 のとおり、(1) `.ai/brief.md` を除くレポジトリのテキストのファイルで「昭和SNS」が当たる行が、その行の「」の中の引用か `.ai/brief-map.md` の表の 1 列目だけであること、(2) 最上位の `index.html`・`.ai/design/mock/` の各 HTML の `<title>`・`src/client/` が `document.title` に入れる値に「夕暮ヶ丘三丁目」が入っていることを確かめ、外れたらファイルと行を出して 0 以外で終わる。台本とテスト自身が検索のパターンを持つので、パターンは文字列を分けて組む。
- `scripts/check.sh` は変えない。台本は TC-105 のテストが今のレポジトリに向けて動かすので、`check.sh` のたびに動く。`scripts/checks/` のファイルをすべて動かす行は、この変更では足さない（G-137。足すのは YGO-211）。
- シェルのテスト `test/sh/test_TC_105_….sh` を書き、TC-105 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-105`）。引用の外に当たる木・title に名前がない木で台本が 0 以外になり、引用の中だけの木・brief-map の 1 列目だけの木で通ること。
- 今のレポジトリで当たる箇所があれば、同じ変更で文書を直す（「」の中に入れる・言い換える）。`.ai/brief.md` は変えない。
- 台本を足したら `.ai/INDEX.md` に載せる。

## 受け入れ確認
1. TC-105（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_105_….sh` が通り、上の範囲の 4 つの木で結果が分かれる。
2. `.ai/brief.md` を除いて「昭和SNS」で検索して当たる行が、「」の中の引用と `.ai/brief-map.md` の表の 1 列目だけである。
3. 最上位の `index.html` と `.ai/design/mock/` の各 HTML の title に「夕暮ヶ丘三丁目」が入っている。
4. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
5. 足したファイルが `.ai/INDEX.md` にある。
6. `scripts/checks/` のファイルをすべて動かす行を `check.sh` に足すことは、この変更では行わず、G-137 の行にした（足すチケットは YGO-211）。
