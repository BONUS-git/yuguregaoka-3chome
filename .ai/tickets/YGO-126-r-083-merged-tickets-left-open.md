# YGO-126 R-083 マージした変更のチケットが open のまま残る失敗の再発
状態: done
M: M1
種類: 指摘の対応

## 目的
`reviews/0009-phase-evaluation-2026-12-02.md` の R-083（E-037、重大）に対応する。
YGO-106 と YGO-094 は、変更がマージされたのに `状態: open` のまま残った。YGO-106 が消すと決めた TC-020 の名前の部品テスト 2 本も `test/` に残った。11-29 の振り返り（YGO-072）と同じ失敗で、`retros.md` に 12-01 の節がなかった。チケットの状態と作業ツリーを実際の進み具合に合わせ、振り返りと再発防止を残す。

## 依存
- 前に要るチケット: YGO-062・YGO-072（`check.sh` の段とシェルのテストの土台）・YGO-127（R-084）。どれも done。
- YGO-127 を待つ理由: このチケットの範囲で YGO-094 を done にするのは、YGO-091 が done になり TC-018・019 が FR-007 の除外と合うと確かめたあと。
- YGO-106 を done にする部分と `retros.md` の節は、YGO-127 を待たない。

## 範囲
- `test/test_TC_020_config_mail_adapter.test.ts`・`test/test_TC_020_mock_mail_adapter.test.ts`（TC-072・TC-075 と中身が同じもの）を消し、YGO-106 を `状態: done` にする。
- YGO-127 のあとで、YGO-094 を `状態: done` にする。
- `.ai/retros.md` に 12-01 の節（R-083）を書く。YGO-106 と YGO-094 の 2 件について、問題・根本原因・気づけなかった理由・再発防止。
- 気づけなかった理由に確かめの不足を書いたので、同じ変更でその確かめを `scripts/check.sh` に足す。
  - 段 A（TC-088）: `roadmap.md` §4 の「M1 の土台のチケット」と「M1 の FR のチケット」の表の行で、TC の列の最初の「（」より前の TC のテストがどれもあるのに、その行のチケットの 2 行目が `状態: open` なら失敗。テストがあるのに表がない・チケットのファイルがない（または 2 つある）・2 行目が `状態:` の行でないときも失敗。表の行を取り出す部分は関数 `roadmap_m1_rows` にまとめる（同じ表を読む TC-087 の段（YGO-143）も使う）。
  - 段 B（TC-089）: `test_TC_NNN_<題>` の `<題>` が同じファイル（`.test.ts`・`.test.tsx`・`.sh`）が 2 つ以上あれば失敗。
  - どちらも `cd` の直後、`package.json` の段より前に置く（テストのある写しの木でも段に届くように `[assumed]`）。チケットの名前には依らない（R-076）。
- シェルのテスト `test/sh/test_TC_088_check_open_ticket_with_tests.sh`・`test/sh/test_TC_089_check_duplicate_test_subject.sh`。
- 文書: `.ai/tests/test-plan.md` の TC-088・TC-089 の行と土台の列挙、`.ai/roadmap.md` §4 の「M1 の FR のチケット」のこの行と TC の欄の書き方の 1 文、`.ai/environment.md` §4.1 の 0、`.ai/INDEX.md` の TC の範囲。

## 直さないところと理由
- YGO-091 の実装: YGO-127（R-084）で済んだ。
- 秘書の見直しの手順そのもの: 秘書の側のもので、ジョブは変えない。指示の順は作業ツリーから見えないので確かめない（G-087）。
- `.ai/status.md`・`.github/`・`standards/`: ジョブは書かない（CLAUDE.md）。
- 新しい OQ・要回答・gaps の行は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-126 R-083 マージした変更のチケットが open のまま残る失敗の再発`・`状態: done`・`M: M1`・`種類: 指摘の対応`。
2. `.ai/tickets/YGO-106-r-081-component-tc-for-config-test.md` と `.ai/tickets/YGO-094-m1-fr-091-registration-accept.md` の 2 行目が `状態: done`。
3. `ls test | grep TC_020` が `test_TC_020_config_mail_adapter`・`test_TC_020_mock_mail_adapter` を返さない。
4. `.ai/retros.md` に 12-01 の節があり、YGO-106 と YGO-094 の 2 件それぞれに問題・根本原因・気づけなかった理由・再発防止がある。
5. 4 の気づけなかった理由に確かめの不足を書いたなら、その確かめが `scripts/check.sh` にあり、`test/sh` に TC つきのシェルのテストがある。
6. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。

## 確かめた結果
- YGO-106 は b4d4b30（変更 20261202-f6de02）で `状態: done` になり、develop にある。古い TC_020 の 2 本もこの変更で消えていたので、`.secretary-moves.json` は要らなかった。YGO-094 は 248432a（変更 20261202-0f9405）で `状態: done` になり、develop にある。YGO-127・YGO-091 も `状態: done`。
- 1: 上のとおり。2: どちらも 2 行目が `状態: done`。3: `test/` の TC_020 は `test_TC_020_email_verification.test.ts` だけ。4: `retros.md` の「2026-12-01 — YGO-106 と YGO-094 の変更がマージされたのに、チケットが open のまま残った（R-083）」の節。5: 段 A・段 B が `scripts/check.sh` にあり、TC-088（9 件）・TC-089（3 件）のシェルのテストが失敗 0 で通る。
- この行を roadmap に置き、このチケットが `状態: open` のままだと、`sh scripts/check.sh` は段 A で「YGO-126 の TC（TC-088 TC-089）のテストがそろっているのに … 「状態: open」のまま」を出して終了コード 1 で止まった。
- 6: `done` にしたあと、`sh scripts/check.sh` はネットワークなしで終了コード 0 で `check: ok` で終わった。
