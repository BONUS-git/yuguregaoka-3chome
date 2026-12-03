# YGO-127 R-084 依存の YGO-091 が open のまま YGO-094 を実装した
状態: done
M: M1
種類: 指摘の対応

## 目的
`reviews/0009-phase-evaluation-2026-12-02.md` の R-084（E-038、中）に対応する。
YGO-094（登録の受け付け、TC-018・019）は前に要るチケットに YGO-091（候補から空き家を除く、FR-007、TC-007・008）を挙げているが、YGO-091 が open のまま YGO-094 の実装が入った（G-087 の「依存が open なら実装の対象にしない」に反する）。依存の順を戻し、登録の受け付けが FR-007 の除外と合うことを確かめる。

## 依存
- YGO-091 の前に要るチケット（YGO-091 の依存の節のとおり）。

## 範囲
- YGO-091 の範囲を実装し、TC-007・TC-008 のテストを通して、YGO-091 を `状態: done` にする。
- そのあと、TC-018・TC-019 のテストと登録の受け付けの実装が FR-007 の除外（空き家（`vacant_*`）の住所を候補から除き、選ばれたら active の住所と同じ 409 にする）と合うかを確かめ、合わなければ直す。

## 直さないところと理由
- YGO-094 と YGO-106 の状態の行・`retros.md` の節: YGO-126（R-083）で。
- FR-007 の外の候補の規則: それぞれの FR のチケットで。
- 新しい OQ・要回答は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-127 R-084 依存の YGO-091 が open のまま YGO-094 を実装した`・`状態: done`・`M: M1`・`種類: 指摘の対応`。
2. `.ai/tickets/YGO-091-m1-fr-007-exclude-vacant-addresses.md` の 2 行目が `状態: done`。
3. `test-results/junit.xml` で、名前に TC-007・TC-008・TC-018・TC-019 のそれぞれを含む `testcase` が passed。
4. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。

## 確かめた結果
- YGO-091 は `状態: done`（3b20a27）で、TC-007（`test/test_TC_007_candidates_exclude_vacant.test.ts`）と TC-008（`test/test_TC_008_registration_vacant_conflict.test.ts`）のテストがある。範囲の 1 つ目は済んでいたので、実装は足さない。
- 候補（`src/domain/addresses/candidates.ts`）: `addresses` に行のある住所は状態を問わず除くので、空き家（`vacant_*`）は候補に出ない。
- 登録（`src/domain/registrations/register.ts`）: 住所の行を `ON CONFLICT (address_text) DO NOTHING` で押さえ、行があれば状態を問わず active と同じ 409 を返して ROLLBACK する。この分岐は `auth_tokens` と J18 を書くより前にある。
- 期限切れの登録の削除（`src/domain/registrations/expired.ts`）: 確認が済まない登録の住所だけを消すので、空き家の住所の行は消さない。
- TC-008 は空き家の 3 つの状態で、409 の本文が active とバイト単位で同じこと、行も J18 も増えないことを確かめる。TC-018・TC-019 の 201 と 409 の確かめは TC-008 と食い違わない。直すところはない。
- 振り返りは `.ai/retros.md` の R-084 の節。依存の順の確かめが `check.sh` にない不足は G-099 と YGO-143（TC-087）に置いた。
