# YGO-144 R-087 TC-072 は今も相手の秘密を持つ起動を通す
状態: open
M: M1
種類: 指摘の対応

## 目的
`reviews/0010-phase-evaluation-2026-12-04.md` の R-087（E-041、中）に対応する。
TC-072 は今も、web に `LLM_API_KEY`、worker に `SESSION_SIGNING_KEY` を渡しても読み込みが通ることを確かめている。これは `environment.md` §8.1・`security.md` §6.1 の「起動を断る」と逆。この守りは YGO-140 が受け持つが、YGO-140 はまだ open。YGO-140 の範囲を実装し、TC-072 を「断る」ことを確かめる形に直す。
このチケットは、YGO-140 を実装して done にするための入れ物。実装の中身は YGO-140 の範囲と受け入れ確認のとおりで、足すのは「断る」を確かめる新しい TC-090 だけ。TC-090 は `roadmap.md` §4 の YGO-140・YGO-144 の行の括弧の前に置く（YGO-145 で置く）。そのため、TC-090 のテストができたのに YGO-140・YGO-144 が open のまま残れば、`check.sh` の TC-088 の段で止まる。TC-072 の受け持ちは YGO-082（done）の行の括弧の前のまま変えず、YGO-140・YGO-144 の行では括弧の中に置く。

## 依存
- 前に要るチケット: YGO-082（環境変数の読み込み。done）。
- YGO-140 の依存の節のとおり（なし）。

## 範囲
- YGO-140 の範囲を実装する: `src/config.ts` の `loadWebConfig`・`loadWorkerConfig` は、`environment.md` §8.1 で相手のプロセスの列にある秘密と、`APP_ENV` が staging・production のときの `CLOCK_OFFSET` を見つけたら、起動を断る。エラーには変数の名前だけを出し、値は出さない。
- `test/test_TC_072_config_mail_adapter.test.ts` から、相手の秘密を渡して読み込みが通ることを確かめている箇所を除く（TC-072 のほかの確かめは今のまま）。
- `.ai/tests/test-plan.md` に TC-090 の行を足す。中身は、相手の列の秘密と、staging・production の `CLOCK_OFFSET` を見つけたら、変数の名前を出し、値は出さずに起動を断ること。対応は `environment.md` §8.1・`security.md` §6.1 の守り、種類は単体。土台の列挙の文に「TC-090 は YGO-140」を足す。TC-090 の番号がその時点で使われていれば、次の空いた番号にする。そのときは、このチケット・YGO-140・`roadmap.md` §4 の行もその番号にそろえる。ほかの文書と食い違うなら、同じ変更で直す。
- 断ることの確かめは、新しいテスト `test/test_TC_090_config_refuse_foreign_secrets.test.ts` に書く。
- YGO-140 とこのチケットを `状態: done` にする。

## 直さないところと理由
- YGO-141（使用中のメールアドレスでの登録の知らせ）: 機能の実装なので、1 枚に 1 つの決まりに合わせてこのチケットに入れない。YGO-141 は今のチケットのまま、YGO-122（YGO-146）のあとに行う。
- `roadmap.md` §4 の行: YGO-145（R-088）で置く。TC-090 はこのチケットと YGO-140 の行の括弧の前に置く。TC-072 は括弧の中に置き、受け持ちは YGO-082 のまま。
- 新しい OQ・要回答は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-144 R-087 TC-072 は今も相手の秘密を持つ起動を通す`・`状態: done`・`M: M1`・`種類: 指摘の対応`。
2. `.ai/tickets/YGO-140-config-refuse-foreign-secrets.md` の 2 行目が `状態: done`。
3. `.ai/tests/test-plan.md` に TC-090 の行がある。`test-results/junit.xml` で、名前に `TC-090` を含む `testcase` と、名前に `TC-072` を含む `testcase` がどれも passed で、`skipped` がない。TC-090 のテストは次を確かめる: (a) web に `environment.md` §8.1 の worker の列の秘密（`LLM_API_KEY` など）が 1 つあると、読み込みが失敗する。(b) worker に web の列の秘密（`SESSION_SIGNING_KEY` など）が 1 つあると、読み込みが失敗する。(c) `APP_ENV` が staging・production で `CLOCK_OFFSET` があると、読み込みが失敗する。(d) どの失敗のエラーにも変数の名前が出て、値は出ない。
4. `test/test_TC_072_config_mail_adapter.test.ts` に、相手の秘密を渡して読み込みが通ることを確かめる箇所がない。
5. テストの値はどれも偽の値。
6. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
