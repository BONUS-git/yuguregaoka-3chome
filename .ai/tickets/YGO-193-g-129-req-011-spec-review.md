# YGO-193 G-129 REQ-011 の仕様の見直しを文書に反映する
状態: done
M: M1
種類: 決定
担当: ジョブ

## 目的
`.ai/gaps.md` の G-129（要件の漏れ: REQ-011）を閉じる。REQ-011 の受け入れ条件（登録から朝便の郵便受けで手紙と朝刊を開くまでの通しのテスト A-01〜A-21 が `check.sh` で通る）は M2（手紙）・M3（配達）・M5（朝刊）の FR を要り、向かう M（M1）の中では通らない。`allocation.md` の REQ-011 の行はそのままなので、これを正として ADR-0120 で M ごとの区間に分け、文書の今の状態にそろえる。

## 依存
- 前に要るチケット: なし
- 待つもの: なし。`.ai/allocation.md` の REQ-011 の行は変わっていないことを確かめ、ADR-0120 で決めた。

## 範囲
- 決めたこと（ADR-0120: REQ-011 は M1 に置いたまま、TC-106 は M1 の区間を確かめ、M2〜M6 の区間は G-131〜G-135）に合わせて、`.ai/tests/test-plan.md` の TC-106・`.ai/requirements.md` の NFR-109・`.ai/roadmap.md` §4 の通しの TC の行・`.ai/gaps.md` の G-126・G-129 の行をそろえる。
- `.ai/allocation.md` は変えない（秘書の文書）。

## 受け入れ確認
1. 見直しのあとの REQ-011 の向かう M と受け入れ条件が、`.ai/requirements.md`・`.ai/tests/test-plan.md` の TC-106・`.ai/roadmap.md` §4 と食い違わない。
2. `.ai/gaps.md` の G-129 が、このチケットが done になった変更で閉じられる。
3. 持ち越しは `.ai/gaps.md` の G-131（M2）・G-132（M3）・G-133（M4）・G-134（M5）・G-135（M6）の行にある（M2〜M6 の区間と、A-01〜A-20 の最後の形）。
4. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
