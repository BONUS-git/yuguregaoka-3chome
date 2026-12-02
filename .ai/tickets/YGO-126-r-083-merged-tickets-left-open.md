# YGO-126 R-083 マージした変更のチケットが open のまま残る失敗の再発
状態: open
M: M1
種類: 指摘の対応

## 目的
`reviews/0009-phase-evaluation-2026-12-02.md` の R-083（E-037、重大）に対応する。
YGO-106 と YGO-094 は、変更がマージされたのに `状態: open` のまま残っている。YGO-106 が消すと決めた TC-020 の名前の部品テスト 2 本も `test/` に残っている。11-29 の振り返り（YGO-072）と同じ失敗で、`retros.md` に 12-01 の節がない。チケットの状態と作業ツリーを実際の進み具合に合わせ、振り返りと再発防止を残す。

## 依存
- YGO-127（R-084）: YGO-094 を done にするのは、YGO-091 が done になり TC-018・019 が FR-007 の除外と合うと確かめたあと。
- YGO-106 を done にする部分と `retros.md` の節は、YGO-127 を待たない。

## 範囲
- `test/test_TC_020_config_mail_adapter.test.ts`・`test/test_TC_020_mock_mail_adapter.test.ts`（TC-072・TC-075 と中身が同じもの）を消す（`.secretary-moves.json` で）。YGO-106 の受け入れ確認を確かめて `状態: done` にする。
- YGO-127 のあとで、YGO-094 の受け入れ確認を確かめて `状態: done` にする。
- `.ai/retros.md` に 12-01 の節を書く。YGO-106 と YGO-094 の 2 件について、問題・根本原因・気づけなかった理由・再発防止。
- 気づけなかった理由に確かめの不足（例: マージした変更のチケットの状態・消すと決めたファイルの有無を確かめていない）を書いたら、同じ変更でその確かめを `scripts/check.sh` に足し、`test/sh` のシェルのテスト（TC つき）で確かめる。

## 直さないところと理由
- YGO-091 の実装: YGO-127（R-084）で。
- 秘書の見直しの手順そのもの: 秘書の側のもので、ジョブは変えない。
- `.ai/status.md`・`.github/`: ジョブは書かない（CLAUDE.md）。
- 新しい OQ・要回答は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-126 R-083 マージした変更のチケットが open のまま残る失敗の再発`・`状態: done`・`M: M1`・`種類: 指摘の対応`。
2. `.ai/tickets/YGO-106-r-081-component-tc-for-config-test.md` と `.ai/tickets/YGO-094-m1-fr-091-registration-accept.md` の 2 行目が `状態: done`。
3. `ls test | grep TC_020` が `test_TC_020_config_mail_adapter`・`test_TC_020_mock_mail_adapter` を返さない。
4. `.ai/retros.md` に 12-01 の節があり、YGO-106 と YGO-094 の 2 件それぞれに問題・根本原因・気づけなかった理由・再発防止がある。
5. 4 の気づけなかった理由に確かめの不足を書いたなら、その確かめが `scripts/check.sh` にあり、`test/sh` に TC つきのシェルのテストがある。
6. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
