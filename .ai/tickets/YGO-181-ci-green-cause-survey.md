# YGO-181 CI が緑にならない原因をレポジトリの側から調べる
状態: done
M: M1
種類: 検討

## 目的
M1 の達成の点検で、CI（GitHub Actions）が緑の事実だけが未達。CI の定義（`check.yml`）は秘書が持つ（ADR-0109・ADR-0119。G-122 は YGO-180 で M2 に向けた）。それでも、レポジトリの中に CI を赤にする原因がないかを、ネットワークなしで読んで確かめる。

## 依存
- 前に要るチケット: —

## 範囲
- `.github/workflows/check.yml`・`scripts/prepare.sh`・`scripts/check.sh`・`package.json`・`package-lock.json`・`.gitignore`・Node の版の指定を読み、手元（ネットワークなし）では通るが CI では落ちうる点を挙げる。
- 結果を新しい文書 `.ai/ci-survey.md` に、項目ごとに「ファイル・行・CI で落ちうる理由・直すならどのチケットか」の表で書く。
- 地図 `.ai/INDEX.md`・`.ai/README.md` に `.ai/ci-survey.md` の行を、`.ai/roadmap.md` §4 の表に YGO-181 の行を足す `[assumed]`。
- レポジトリの側で直すものはなかった。その結論と根拠を `.ai/ci-survey.md` §3 に書き、CI を動かして緑を確かめるのは秘書（`check.yml` の持ち主）と書く。直しのチケット・gaps の行・TC は足さない。

## 直さないところと理由
- `check.yml` は、マスターの指示でこの調べのときだけ読む。待たず、中身を受け入れ確認に入れない。ADR-0119 の D4 の意図は守られるので、ADR は置き換えない。
- `environment.md` §5 の 2026-12-08 の事実は日付つきで残し、2026-12-17 の確かめた事実を足す（`check.yml` が入っていること、項目 1 が言葉のうえで満たされないこと）。G-122（`gaps.md`）と `deploy/readiness.md` §4 の G-079 の行も、今の状態にそろえる。`check.yml` は直さない。
- コード・`scripts/`・依存・テスト・`.github/`・`.ai/status.md`・`.ai/mvp.md` は変えない。
- 新しい OQ・ADR・gaps の行・TC は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-181 CI が緑にならない原因をレポジトリの側から調べる`・`状態: done`・`M: M1`・`種類: 検討`。
2. `.ai/ci-survey.md` に「ファイル・行・CI で落ちうる理由・直すならどのチケットか」の表があり、読んだファイルの名前が全部書かれている。
3. `.ai/INDEX.md` に `.ai/ci-survey.md` と YGO-181 の行がある。
4. 直すものがない結論と根拠が `.ai/ci-survey.md` §3 にあり、緑を確かめるのは秘書と書かれている。
5. この変更の `git diff` にコード・`scripts/`・`.github/`・`.ai/status.md`・`.ai/mvp.md` が出ない。
6. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
