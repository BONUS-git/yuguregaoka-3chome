# YGO-206 G-123 CI の機械に PostgreSQL 18 のサーバーの道具を prepare.sh が入れる
状態: open
M: M1
種類: 基盤構築
担当: ジョブ
親: なし
依存: YGO-207

## 目的
M1 の達成に残る事実「CI（GitHub Actions）が緑」を解く。GitHub の機械は毎回まっさらに作られ、CI の実行の環境に道具を前もって入れておくことができない。2026-12-25 の develop の最後のマージ（90ada374b466）の CI では、`prepare.sh` のあとの `check.sh` が「initdb がない: 検証の環境に PostgreSQL 18 のサーバーの道具を入れる（.ai/environment.md §3.1・§5.1）」で止まった。版（Node.js 26.15.0・`npm ci`）は原因ではない。そこで、Linux の CI に限って `scripts/prepare.sh` が PostgreSQL 18 のサーバーの道具を入れる。G-123（`.ai/ci-survey.md` の CI-01）を受け持つ。

担当をジョブにしたのは、直す場所が `scripts/prepare.sh` で、秘書の決まった形の `check.yml` ではないため（文書に「`check.yml` でしか直せない」とは書かれていない）。

依存を YGO-207 にした理由（1 つの結論）: `prepare.sh` が道具を入れると ADR-0052 の D3（CI にはマスターが入れる）と食い違うので、ADR の置き換え（YGO-207）が先に要る。道具の追加と ADR の置き換えは別のチケットにする決まりに従い、ADR を依存なしの先のチケットに出す。このチケットの `依存: なし` の指示は、この 1 つの前に要るものだけ外れる。

承認の出どころ（REQ-076・PRE-014）: 「環境に道具を入れること」はマスターの承認を待つ。承認は OQ-093（要回答）で聞き、マスターの答え（原文と日付）が `.ai/open-questions.md` に記録されてから進める。ジョブがこのチケットの中で承認を書くことはしない。答えが「入れない」なら、このチケットは閉じる（OQ-093 の「答えで変わる箇所」）。

## 依存
- 前に要るチケット: YGO-207（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ。ADR-0052 の置き換えが `状態: done` であること）

## 範囲
実装の変更で行うこと（すべて `[assumed]`）。ADR の置き換えと `environment.md`・参照の直しは YGO-207、`mvp.md` の参照の直しは YGO-208 が行い、このチケットでは行わない。

1. `scripts/prepare.sh` の `npm ci` の前に段を 1 つ足す（YGO-207 の ADR の D3 のとおり、Linux・`CI=true`・`initdb` がないときだけ。手元（macOS）と秘書のジョブの環境では何もしない）。
   - `/etc/postgresql-common/createcluster.conf` に `create_main_cluster = false` を書き、入れたときにクラスタやサービスが起きないようにする（ADR-0068）。
   - `postgresql-common` を入れ、`apt.postgresql.org.sh -y` で PGDG の取り込み元を足す（署名の鍵はこの台本が入れる）。`postgresql-18` を入れる。
   - `/usr/lib/postgresql/18/bin` を `$GITHUB_PATH` に足す。`GITHUB_PATH` がなければ理由を出して 1 で終わる。
   - 失敗は握りつぶさない。冒頭の注釈は YGO-207 の ADR に直す。
2. シェルのテスト `test/sh/test_TC_123_prepare_ci_postgresql.sh`（TC-123）を足す。偽の `uname`・`sudo`・`apt-get`・`npm`・`initdb` を置いてネットワークなしで動かし、次を確かめる: (1) Linux・CI・`initdb` なしで道具を入れ `GITHUB_PATH` にパスを書く、(2) macOS は何もしない、(3) CI でないと何もしない、(4) `initdb` があると何もしない、(5) `apt-get` が失敗したら 0 以外、(6) `GITHUB_PATH` がなければ 0 以外。
3. `.ai/environment.md` §5.1 の入れ方が、実装した `prepare.sh` と同じであることを確かめ、違えば直す。`.ai/ci-survey.md` の CI-01 と `.ai/gaps.md` の G-123 を、直したという今の状態に書き直す。

変えない: `scripts/check.sh`（命令は変えない。`initdb` を飛ばす形にしない）。`prepare.sh` の命令の版の都合の直しはしない（この変更は道具を入れるためで、版のためではない）。`.github/`・`.ai/brief.md`・`.ai/status.md`・`standards/`・`.ai/mvp.md`。

## 受け入れ確認
1. `scripts/prepare.sh` は、Linux・`CI=true`・`initdb` なしの環境で `postgresql-18` を入れ、`$GITHUB_PATH` に `/usr/lib/postgresql/18/bin` を足す。macOS・CI でない環境・`initdb` がある環境では何もしない。TC-123 が通る。
2. `scripts/check.sh` は変わっておらず、`initdb` を飛ばす形もない。
3. `.ai/environment.md` §5.1 に書かれた入れ方（条件・手順・PGDG の署名の鍵）が `prepare.sh` と同じで、§3.2 の 1 と §5 のネットワークを使う場所の列挙に apt・PGDG が入っている。
4. 前に要るチケット（YGO-207）が done で、OQ-093 にマスターの答え（「入れてよい」）が記録されている。
5. `.ai/ci-survey.md` の CI-01 と `.ai/gaps.md` の G-123 が、直した今の状態に書かれている。
6. `sh scripts/check.sh` が `check: ok` で終わる。
