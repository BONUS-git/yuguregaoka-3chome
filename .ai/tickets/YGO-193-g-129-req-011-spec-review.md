# YGO-193 G-129 REQ-011 の仕様の見直しを文書に反映する
状態: open
M: M1
種類: 決定
担当: ジョブ

## 目的
`.ai/gaps.md` の G-129（要件の漏れ: REQ-011）を閉じる。REQ-011 の受け入れ条件（登録から朝便の郵便受けで手紙と朝刊を開くまでの通しのテスト A-01〜A-21 が `check.sh` で通る）は M2（手紙）・M3（配達）・M5（朝刊）の FR を要り、向かう M（M1）の中では通らない。秘書が REQ-011 の仕様（向かう M か受け入れ条件）を見直したあと、その結果を文書の今の状態にそろえる。

## 依存
- 前に要るチケット: なし
- 待つもの: 秘書の REQ-011 の仕様の見直し（`.ai/allocation.md` の REQ-011 の行の変更）。

## 範囲
- 見直しの結果（向かう M を変える・受け入れ条件を M1 で確かめられる範囲に変える）に合わせて、`.ai/tests/test-plan.md` の TC-106・`.ai/requirements.md` の NFR-109・`.ai/roadmap.md` §4 の通しの TC の行・`.ai/gaps.md` の G-126・G-129 の行をそろえる。
- `.ai/allocation.md` は変えない（秘書の文書）。

## 受け入れ確認
1. 見直しのあとの REQ-011 の向かう M と受け入れ条件が、`.ai/requirements.md`・`.ai/tests/test-plan.md` の TC-106・`.ai/roadmap.md` §4 と食い違わない。
2. `.ai/gaps.md` の G-129 が、このチケットが done になった変更で閉じられる。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
