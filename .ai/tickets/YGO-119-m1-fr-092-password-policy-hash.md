# YGO-119 M1 FR-092 パスワードの検査とハッシュ
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-092 の TC-021・TC-022 を受け持つ（YGO-105、R-080）。
パスワードの長さと漏えいの辞書の検査、argon2id のハッシュ、メールアドレスの平文を DB に置かないことを確かめる（`security.md` §3.2・§3.6、ADR-0111、A-10）。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-095（ログイン。TC-022 の大文字を混ぜたアドレスでのログイン）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。
- 依存を足さない。ハッシュは `node:crypto` の argon2id（ADR-0111）。

## 範囲
- 対象: FR-092（TC-021 単体・TC-022 結合）。
- 検査の関数: 11 文字を拒み 12 文字を通す。漏えいの辞書の偽の語（`example-leaked-password-0001` `[assumed]`）を拒む。辞書はレポジトリの中の偽の語の一覧で、ネットワークを使わない `[assumed]`。登録の経路がこの関数を使う。
- ハッシュが `$argon2id$` で始まる。DB のどの表と列にもメールアドレスの平文がない。大文字を混ぜたアドレスでもログインできる。
- 置いた決めごと（`security.md` §3.2 に書いた。ADR-0080 の D1・ADR-0111 の範囲の細部なので ADR は足さない）:
  - 長さはコードポイントで数え、上限は 1,024 文字 `[assumed]`。
  - 辞書は TS のモジュール `src/domain/auth/leaked-passwords.ts`（偽の語 `example-leaked-password-0001`〜`0003`）`[assumed]`。本番の中身は `gaps.md` G-097（M6）。
  - 辞書とは NFKC にそろえて小文字にした形で比べる `[assumed]`。
  - 検査は `src/domain/auth/password-policy.ts` の `checkPassword` の 1 か所。登録の経路は断る理由を分けず 400 `validation_failed` `[assumed]`。確かめる順（429 → 400 → ハッシュ）は変えない。ログインと再認証は変えない。
- テスト: `test/test_TC_021_password_policy.test.ts`（単体と登録の経路）・`test/test_TC_022_password_hash_email_plaintext.test.ts`（ハッシュの形と照合、大文字・小文字を入れ替えたログイン、`public` と `pgboss` のすべての列の平文の探索と、その探し方が見つけられることの確かめ）。

## 直さないところ
- 送り直し・再設定・変更・流量の制限・J14・J18（TC-024〜TC-032）: YGO-120〜YGO-125。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-119 M1 FR-092 パスワードの検査とハッシュ`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-095 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-021`・`TC-022` をそれぞれ含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。
