# YGO-127 R-084 依存の YGO-091 が open のまま YGO-094 を実装した
状態: done
M: M1
種類: 指摘の対応

## 目的
`reviews/0009-phase-evaluation-2026-12-02.md` の R-084（E-038、中）に対応する。
YGO-094（登録の受け付け、TC-018・019）は前に要るチケットに YGO-091（候補から空き家を除く、FR-007、TC-007・008）を挙げているが、YGO-091 が open のまま YGO-094 の実装が入った（G-087 の「依存が open なら実装の対象にしない」に反する）。依存の順を戻し、登録の受け付けが FR-007 の除外と合うことを確かめ、同じ順の破れを `scripts/check.sh` で止める。

## 依存
- YGO-091（`状態: done`。3b20a27 で done になり、TC-007・TC-008 のテストがある）。

## 範囲
- YGO-091 が `状態: done` で、TC-007・TC-008 のテストが通ることを確かめる（YGO-091 の実装は済んでいるので、直さない）。
- TC-018・TC-019 のテストと登録の受け付けの実装が FR-007 の除外（空き家（`vacant_*`）の住所を候補から除き、選ばれたら active の住所と同じ 409 にする）と合うかを確かめ、合わなければ直す。
- `.ai/retros.md` に R-084 の項を書く。気づけなかった理由が確かめの不足なので、`scripts/check.sh` に依存の順の段を足し、TC-084 のシェルのテスト（`test/sh/test_TC_084_check_ticket_dependency_order.sh`）で確かめる。

## 直さないところと理由
- YGO-094 と YGO-106 の状態の行・`retros.md` の R-083 の節: YGO-126（R-083）で。
- FR-007 の外の候補の規則: それぞれの FR のチケットで。
- 新しい OQ・要回答は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-127 R-084 依存の YGO-091 が open のまま YGO-094 を実装した`・`状態: done`・`M: M1`・`種類: 指摘の対応`。
2. `.ai/tickets/YGO-091-m1-fr-007-exclude-vacant-addresses.md` の 2 行目が `状態: done`。
3. `test-results/junit.xml` で、名前に TC-007・TC-008・TC-018・TC-019 のそれぞれを含む `testcase` が passed。
4. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
5. `test-results/sh/test_TC_084_check_ticket_dependency_order.xml` の TC-084 の 10 件がどれも失敗しない。

## 確かめたこと
- 登録の受け付けは FR-007 と合っている: `src/domain/registrations/register.ts` は `ON CONFLICT (address_text) DO NOTHING` で、住所の状態を問わず同じ 409 を返す。`test/test_TC_008_registration_vacant_conflict.test.ts` は、空き家の 3 つの状態について本文が active の 409 と同じこと、行も J18 も増えないことを確かめている。コードと TC-018・019 のテストは直していない。
- `sh scripts/check.sh` は終了コード 0 で `check: ok` で終わった。Vitest は 56 ファイル・280 件が passed（TC-007・TC-008・TC-018・TC-019 のファイルを含む）。TC-084 は 10 件、失敗 0 件。
- 段が止まること: YGO-091 の 2 行目を一時的に `状態: open` にして `sh scripts/check.sh` を動かすと、「依存の順（YGO-127）: YGO-094 は着手済み（状態: done）なのに、前に要る YGO-091 が「状態: done」でない」を出して終了コード 1 で止まった（そのときは roadmap §4 にまだこのチケットの行がなかった）。確かめたあと `状態: done` に戻し、`git status` でそのファイルに差がないことを見た。
- 見直し（1 回目、R1-F1）のあと、表に行が 1 つもないときの理由の文を「表に行が 1 つもない」に変え、文書（roadmap.md §4・environment.md §4.1 の 2・TC-084・retros.md）を実装に合わせた。この直しのあとの `sh scripts/check.sh` と TC-084 は、ジョブの環境でコマンドを動かす権限がなく動かせていない（秘書の検証で確かめる）。
