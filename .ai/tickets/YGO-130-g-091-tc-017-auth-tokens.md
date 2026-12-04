# YGO-130 G-091 TC-017 で期限切れの確認のトークンが消えることを確かめる
状態: done
M: M1
種類: 持ち越しの整理

## 目的
`.ai/gaps.md` の G-091 を追う（YGO-128、R-085）。TC-017（`test/test_TC_017_retention_purge_expired_registrations.test.ts`）は、J14 の期限切れの `auth_tokens` の掃除が YGO-125 の範囲なので、B と C のトークンの行数を確かめず、`auth_tokens` の全体は「1 行以上減る」だけを確かめている。YGO-125 が J14 にトークンの掃除を足したあと、TC-017 を期限どおりの行数を確かめる形に直し、G-091 の行を閉じる。

TC-017 の時刻: A と B は `TEST_START` に、C は `TEST_START + 1h` に登録し、J14 は `TEST_START + 24h + 1min` に動かす。確認のトークンの期限は登録から 24 時間（`src/domain/auth/tokens.ts` の `EMAIL_VERIFICATION_TTL_MS`、ADR-0087 の D1）なので、その時点で B のトークンは期限を過ぎ、C のトークンは期限の中（`TEST_START + 25h` まで）にある。

## 依存
- 前に要るチケット: YGO-125（J14 が期限切れの `auth_tokens` を消すこと。TC-032）が `状態: done` になってから行う。

## 範囲
- TC-017 の 2 件目（24 時間 1 分）で:
  - B の `rowsOfResident` を `{ ...ALL_FIVE, auth_tokens: 0 }`、C を `{ ...ALL_FIVE, auth_tokens: 1 }` と確かめる（`expect.any(Number)` をやめる）。
  - 全表の行数の比べで `auth_tokens` の分岐（`toBeLessThanOrEqual`）を消し、`shrunk` に `auth_tokens: 2`（A と B の 2 行）を足して、ほかの表と同じ比べにする。
  - 全表の行数の比べで `rate_limit_buckets` の分岐（`toBeLessThanOrEqual`）も消し、J14 の前に時計の時刻の 1 日より前の窓の行数を数えて（時刻は時計から渡し、DB の `now()` を使わない。ADR-0112）、`shrunk` の `rate_limit_buckets` に入れる `[assumed]`（受け入れ確認 3 の「`toBeLessThanOrEqual` の文字がない」を満たすため）。
  - B と C の行数を確かめない理由のコメント（YGO-125・G-091 を指すもの）と、`beforeEach` の G-091 を指すコメントを今の状態に直す。
- `.ai/tests/test-plan.md` の TC-017 の行に、期限切れの確認のトークンが消え、期限の中のトークンが残ることを足す。
- `.ai/roadmap.md` §4 の表に YGO-130 の行（前に要るチケットは YGO-125）を置き、表のあとの段落に段の外に残る行として書く。
- `.ai/gaps.md` の G-091 の行を閉じる: 理由の列に TC-017 が B の 0・C の 1 を確かめることと「残りはない」を書き、出どころの列に `（YGO-130）` を足す（閉じ方は G-084 の行にそろえる `[assumed]`）。
- このチケットを `状態: done` にする。

## 直さないところと理由
- J14 のトークンの掃除そのもの（TC-032）: YGO-125。J14 は時計の時刻を引数で受けており（ADR-0112）、`src/` と async.md・db.md・security.md の J14 の記述は今の実装と合っているので直さない。
- TC-017 の 1 件目と 3 件目、YGO-142 の 4 件目と 5 件目: J14 の前の行数、2 回目の J14 で何も変わらないこと、消せない登録を飛ばすことは、トークンの掃除で変わらない。
- 新しい OQ・要回答は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-130 G-091 TC-017 で期限切れの確認のトークンが消えることを確かめる`・`状態: done`・`M: M1`・`種類: 持ち越しの整理`。
2. `.ai/tickets/YGO-125-m1-fr-092-rate-limit-rules-j14.md` の 2 行目が `状態: done`。
3. `test/test_TC_017_retention_purge_expired_registrations.test.ts` に `auth_tokens: expect.any(Number)` と `toBeLessThanOrEqual` の文字がなく、`auth_tokens: 0` を B（`ids.b`）の、`auth_tokens: 1` を C（`ids.c`）の `rowsOfResident` の期待に持ち、`shrunk` に `auth_tokens: 2` がある。
4. 同じファイルに `G-091` の文字がない。
5. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-017` を含む `testcase` の 5 件（YGO-142 の 2 件を含む `[assumed]`）が passed で、`skipped` がない。
6. `.ai/gaps.md` の G-091 の行の理由の列に「残りはない」があり、出どころの列に `（YGO-130）` がある。
7. `.ai/tickets/` で 1 行目に G-091 を含むチケットはこのチケットだけ。
