# YGO-106 R-081 TC-020 を確かめない部品のテストに TC-020 の名
状態: done
M: M1
種類: 指摘の対応

## 目的
`reviews/0008-phase-evaluation-2026-12-01.md` の R-081（E-035、中）に対応する。
TC-020（確認の前のログインが 401、`POST /api/v1/email-verifications` が 204、そのあとログインが 200）を確かめない設定の読み込みの単体のテストに、TC-020 の名前が付いている。秘書は JUnit の名前から TC ごとの結果を読むため、TC-020 が通ったと数えられる。部品の TC をテスト項目書に足してその番号を付け、TC-020 の名前は TC-020 を確かめる YGO-097 の結合のテストだけが使う形にする。

## 依存
- なし（YGO-082 は `状態: done` で、対象のテストのファイルはある）。

## 範囲
- **テスト項目書** `.ai/tests/test-plan.md`: 部品の TC として **TC-072** を足す（TC-070 は YGO-085 の KeyProvider の偽の鍵、TC-071 は YGO-081 のジョブを積む口の部品の TC）。既定は `| TC-072 | NFR-016 | 部品 | web と worker の設定の読み込みが、要る環境変数がないと止まり、`MAIL_ADAPTER` の値を決まった一覧からだけ選び、秘密の値を既定に持たない |` `[assumed]`（NFR の番号と文は、テストの中身を読んで合わせてよい）。対応の表など、TC の数を書いた箇所があればそろえる（`.ai/INDEX.md` の `TC-001〜TC-071・TC-073・TC-074` は `TC-001〜TC-074` にする）。
- **テスト**: `test/test_TC_020_config_mail_adapter.test.ts` を `test/test_TC_072_config_mail_adapter.test.ts` に名前を変え、`describe`・`test` の名前の `TC-020` を `TC-072` にする。冒頭のコメントの「名前に TC-020 を入れるのは…」の段を消し、TC-072 を確かめる部品のテストであることを書く。テストの中身は変えない。
- **2 本目の部品のテスト** `[assumed]`: 名前に TC-020 を持ち TC-020 を確かめない部品のテストは、もう 1 本 `test/test_TC_020_mock_mail_adapter.test.ts`（YGO-083、モックのメールのアダプタ）がある。受け入れ確認 4・7 を満たすため、部品の TC として **TC-075**（NFR-061, FR-091）を足し、`test/test_TC_075_mock_mail_adapter.test.ts` に名前を変え、名前の `TC-020` を `TC-075` にする。テストの中身は変えない。`.ai/tickets/YGO-083-m1-mock-mail-adapter.md` と `.ai/roadmap.md` §4 の YGO-083 の行も TC-075 に直す。`.ai/INDEX.md` の TC の範囲は `TC-001〜TC-075` にする。
- **文書をそろえる**（同じ変更で今の状態に書き直す）:
  - `.ai/tickets/YGO-082-m1-env-loading-mail-adapter.md` の範囲・受け入れ確認で、このテストを TC-020 に対応させている箇所を TC-072 に直す。範囲の「`.ai/tests/test-plan.md` に部品だけを確かめる TC はなく、新しい TC は作らない」も、TC-072 を足した今の状態に書き直す。
  - `.ai/roadmap.md` §4 で YGO-082 を TC-020 に対応させている記述を TC-072 に直す。
  - 部品のチケット（YGO-083・YGO-096）の「直さないところ」にある「部品だけを確かめる TC は `.ai/tests/test-plan.md` にないため、このチケットはテストを足さない」の行は、部品の TC があると事実と合わなくなる。YGO-096 は YGO-080 で「この部品を確かめる TC は `.ai/tests/test-plan.md` にないため、…」に直してある。YGO-084 は `状態: done` で、部品の TC-073 をテスト `test/test_TC_073_worker_job_runner.test.ts` に付けているため、この対象に入れない。YGO-085 は `状態: done` で、部品の TC-070 を足してテスト `test/test_TC_070_keyprovider_fake_keys.test.ts` に付けているため、この対象に入れない。YGO-081 も `状態: done` で、部品の TC-071 をテスト `test/test_TC_071_jobs_enqueue.test.ts` に付けているため、この対象に入れない。2 枚とも、この行が TC-070〜TC-073 を足したあとの状態と合うかを確かめ、合わなければ書き直す。既定は「`.ai/tests/test-plan.md` に、この部品を確かめる TC はない。部品の TC を足さず、使う FR のチケットの TC（各チケットに書いてある番号のまま）で確かめるため、このチケットはテストを足さない `[assumed]`」 `[assumed]`。部品のテストを足すと決めたチケットは、代わりにテスト項目書に部品の TC を足し、その番号をテストに付ける形に書く（TC-020 の名前は付けない）。

## 直さないところと理由
- TC-020 の結合のテストそのもの: YGO-097 で。
- `scripts/check.sh` の「名前に TC-NNN のないテストを失敗にする」段: 決まりとして残す（部品の TC を付ければ満たせる）。
- `.ai/status.md` の TC の数え: 秘書が書く（CLAUDE.md）。
- 新しい OQ・要回答は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-106 R-081 TC-020 を確かめない部品のテストに TC-020 の名`・`状態: done`・`M: M1`・`種類: 指摘の対応`。
2. `.ai/tests/test-plan.md` に `| TC-072 |` で始まり、種類が `部品` の行がある。`| TC-071 |` で始まる行は YGO-081 のジョブを積む口の 1 行だけ。
3. `test/test_TC_020_config_mail_adapter.test.ts` がなく、`test/test_TC_072_config_mail_adapter.test.ts` がある。そのファイルに `TC-020` の文字列がない。
4. `test/` の中で `TC-020` を名前に持つテストは、YGO-097 のテスト（TC-020 の API の流れを確かめるもの）だけ。YGO-097 がまだ実装されていなければ 0 件。
5. `.ai/tickets/YGO-082-m1-env-loading-mail-adapter.md` と `.ai/roadmap.md` §4 に、YGO-082 のテストを TC-020 に対応させる記述がない。
6. `.ai/tickets/YGO-083-m1-mock-mail-adapter.md`・`YGO-096-m1-j18-verification-mail.md` のどちらにも「部品だけを確かめる TC は `.ai/tests/test-plan.md` にない」の文字列がない。2 枚のそれぞれが、TC-070〜TC-073 があることを前提にテストを足さない理由を書いているか、テスト項目書にある部品の TC の番号をテストに付けると書いている。
7. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` に名前に `TC-072` を含む passed の `testcase` があり、名前に `TC-020` を含む `testcase` が YGO-097 のテストのほかにない。
