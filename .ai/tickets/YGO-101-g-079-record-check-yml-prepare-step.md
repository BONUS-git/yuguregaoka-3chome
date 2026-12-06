# YGO-101 G-079 秘書の check.yml の prepare.sh の段を確かめて記録する
状態: done
M: M1
種類: 指摘の対応

## 目的
`.ai/gaps.md` の G-079 を追う（ADR-0118 の D4・D6）。CI の定義（`.github/workflows/check.yml`）は秘書の CI の決まった形で、秘書が入れる（ADR-0118 の D2）。
レポジトリの CI の定義を読み、`sh scripts/prepare.sh` の段と `sh scripts/check.sh` の段の有無と順を確かめ、確かめた事実を記録し、`check.yml` を読んでいないことを前提にした文書を今の状態に書き直す。

## 依存
- 前に要るチケット: —
- このチケットは `.github/` を書かない・変えない（CLAUDE.md・NFR-091）。読むだけにする。CI の定義に段があることは、このチケットの受け入れ確認に入れない（ADR-0118 の D4）。受け入れ確認は、`.ai/` の中の記録と書き直しだけを見る。

## 確かめた事実（2026-12-07）
- レポジトリに `.github/` のディレクトリがない。`git ls-files` に `.github/workflows/` の下のファイルがなく、`git log --all -- .github` もどのブランチでも空。
- そのため CI の定義がなく、`sh scripts/prepare.sh` の段も `sh scripts/check.sh` の段もない。2 つの段の順は、レポジトリを読むだけでは確かめられない。推測で G-079 を閉じない。
- 確かめられない項目（秘書が `check.yml` を入れたあとで読み直し、段の順を確かめて G-079 を閉じる）は G-079（向かう M: M1）に残し、題に G-079 を付けた YGO-168 で追う（ADR-0118 の D4）。G-079 は同じ論点の行なので、新しい G の行は足さない。
- 前の ADR-0109 の D4 は、YGO-101 が `check.yml` を待つ（入るまで実装の変更は出さない）としていた。今できる記録と書き直しを待ちに止めないよう、ADR-0118 で ADR-0109 を丸ごと置き換え、待つ仕事を YGO-168 に分けた。

## 範囲
- レポジトリの `.github/` を読み、CI の定義と 2 つの段の有無と順を確かめる（上の節）。
- `.ai/gaps.md` の G-079 の行を、確かめた事実（`check.yml` がなく 2 つの段がどちらもない）・秘書に伝えること（段を前に置いた `check.yml` を入れる）・追うチケット YGO-168 と閉じる条件に書き直す。行は閉じない。冒頭の G-079 の担い手を YGO-168 にする。
- 題に G-079 を付けた YGO-168 を切り、`roadmap.md` §4 の M1 の土台のチケットの表に行を置き、`.ai/INDEX.md` に載せる。
- ADR-0109 を丸ごと置き換える ADR-0118 を作り（D4 を変える）、ADR-0109 の状態を `置き換え（→ 0118）` にし、`.ai/adr/README.md`・`.ai/INDEX.md` をそろえる。今の状態を表す文書と open のチケットの ADR-0109 の参照を ADR-0118 に直す。
- `.ai/environment.md` §5・準備書 `.ai/deploy/readiness.md` §4 の G-079 の箇条・`.ai/roadmap.md` の依存の順の段落の、`check.yml` を読んでいないことを前提にした文を、確かめた事実に書き直す。

## 直さないところ
- `.github/`（読むだけ）・`scripts/`・`standards/`・`.ai/status.md`・`.ai/triage.md`・`.ai/mvp.md`・`.ai/api.md`・クライアントのコード。
- done のチケット・閉じた gaps の行・`roadmap.md` の取り下げたチケットの表・見直しと振り返りの ADR-0109 の参照（経緯。取り下げを決めたのは ADR-0109）。
- CI が緑かの確かめ: M1 の達成の確認で見る（ADR-0118 の D4）。

## 見直しの指摘 R3-F1 について
- 変更 20261128-18a7ff（YGO-100 で YGO-101 を切った）の見直しで、重大 R3-F1 が YGO-101 にかかわるものとして残った。本文はレポジトリにも変更の指示にもないので、中身は推測で書かない。
- 読めば分かる食い違い（CI の定義の事実を受け入れ確認に入れる形）は、受け入れ確認を `.ai/` の中のファイルを読んで判定できる形にして直した。この直しが R3-F1 と同じ指摘かは、本文がないので確かめていない。

## 受け入れ確認
どれも `.ai/` の中のファイルを読んで判定する（ADR-0118 の D4）。
1. このチケットの 1〜4 行目が `# YGO-101 G-079 秘書の check.yml の prepare.sh の段を確かめて記録する`・`状態: done`・`M: M1`・`種類: 指摘の対応`。
2. `.ai/gaps.md` の G-079 の行が閉じておらず（理由の列が「残りはない」で終わらない）、理由の列に確かめた事実（`.github/` がなく、`sh scripts/prepare.sh` の段も `sh scripts/check.sh` の段もない）・段を前に置くことを秘書に伝えること・追うチケット YGO-168 があり、出どころの列に `（YGO-101）` がある。確かめられない段の順は G-079 で追う。
3. `.ai/tickets/YGO-168-g-079-reread-check-yml-prepare-step.md` が 2 行目 `状態: open`・3 行目 `M: M1` で、題に G-079 を付け、`.ai/roadmap.md` §4 の M1 の土台のチケットの表に YGO-168 の行（前に要るチケットの列が `—`）があり、`.ai/INDEX.md` に載っている。
4. `.ai/gaps.md` の冒頭の G-079 の担い手が YGO-168（ADR-0118 の D4）である。
5. `.ai/adr/0118-ci-definition-owner-and-check-yml-reread.md` の 3 行目が `- 状態: 採用`、`.ai/adr/0109-ci-definition-by-secretary-check-yml.md` の 3 行目が `- 状態: 置き換え（→ 0118）` で、`.ai/INDEX.md` と `.ai/adr/README.md` が同じ状態を示す。
6. `.ai/environment.md`・`.ai/deploy/readiness.md`・`.ai/open-questions.md`・`.ai/gaps.md` の冒頭と open の行・`.ai/roadmap.md` の依存の順の段落・open のチケットに、今の決定として ADR-0109 を指す参照がない。
7. `.ai/environment.md` §5 に「今はレポジトリに `.github/` がなく、`.ai/gaps.md` の G-079 を YGO-101 で追う」「`check.yml` を入れるのを待ち」の文がなく、§5 の G-079 の記述が 2 の確かめた事実と同じである。
8. 準備書 `.ai/deploy/readiness.md` §4 の G-079 の箇条に「YGO-101 は秘書が `check.yml` を入れるのを待つ」の文がなく、箇条が 2 の確かめた事実（秘書に伝えることと YGO-168）と同じである。
9. `.ai/roadmap.md` の依存の順の段落の CI が緑になる時機の文が、2 の確かめた事実と同じである。
10. 変更したファイルに `.github/`・`scripts/`・`standards/`・`.ai/status.md`・`.ai/mvp.md`・`.ai/api.md` が入っておらず、`sh scripts/check.sh` が通る。

## 変更の説明
レポジトリを読み、CI の定義（`check.yml`）がなく `prepare.sh` と `check.sh` の段がどちらもないことを G-079 に記録した。G-079 は閉じず、秘書が `check.yml` を入れたあとで読み直して閉じる YGO-168 に渡した。ADR-0109 を丸ごと置き換える ADR-0118（D4 を変える）を作り、`environment.md` §5・準備書・`roadmap.md` を今の状態に書き直した。
