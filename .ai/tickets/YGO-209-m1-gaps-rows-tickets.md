# YGO-209 G-129 REQ-011 の向かう M を M6 にした allocation.md に合わせ ADR-0120 を置き換える
状態: done
M: M1
種類: 決定
担当: ジョブ
親: なし
依存: なし

## 目的
G-129（要件の漏れ: REQ-011）の残りを解く。`.ai/allocation.md` の REQ-011 の向かう M は M6 になった（M1 の要件は 54 件）。ADR-0120 は「REQ-011 は M1 に置いたまま」と決め、「向かう M を後の M に変える」案を退けているので、`allocation.md` と食い違う。`allocation.md` を正として ADR-0120 を置き換え、文書をそろえる。

## 依存
- 前に要るチケット: なし（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ）

## 範囲
すべて `[assumed]`:

1. 新しい ADR（次の番号は、ADR を作る変更で決める。題は 40 字まで）で ADR-0120 を丸ごと置き換える。REQ-011 の向かう M は M6。TC-106 は M1 の区間を先に確かめ、M2〜M5 の区間は G-131〜G-134、A-01〜A-20 の最後の形は G-135 に置く。ADR-0120 の状態を `置き換え（→ 新しい番号）` にし、`.ai/adr/README.md` があればそろえる。
2. `.ai/requirements.md` の NFR-109・`.ai/tests/test-plan.md` の TC-106・`.ai/roadmap.md` §4 と §11・`.ai/gaps.md` の G-126・G-129・G-131〜G-135・`.ai/INDEX.md` を、その決定にそろえる。
   - NFR-109 と §11 の NFR-109 の行の向かう M を M6 にする。
   - M1 の区間を受け持つ §4 の YGO-188 の行と TC-106 は、M1 の表に残す。行の注記は「REQ-011 の向かう M は M6、M1 では M1 の区間」とする。
3. TC-106 のテストの注記にある ADR の番号は、この変更が `.ai/` の中だけなので G-136（YGO-210）が直す。

変えない: `.ai/allocation.md`・`.ai/mvp.md`・`.ai/status.md`・`scripts/`・`.ai/brief.md`。

## 受け入れ確認
1. 新しい ADR が `採用`、ADR-0120 が `置き換え（→ 新しい番号）`。
2. REQ-011 の向かう M が M6 で同じ: `.ai/allocation.md` の REQ-011 の行・`.ai/requirements.md` の NFR-109 の行・`.ai/roadmap.md` §11 の NFR-109 の行の向かう M が M6。§4 の YGO-188 の行（TC-106）は M1 の表に残り、注記に「REQ-011 の向かう M は M6、M1 では M1 の区間」と書いてある。
3. `.ai/tests/test-plan.md` の TC-106 が新しい ADR とそろっている。そのテストの注記の ADR の番号は G-136（YGO-210）。
4. `.ai/gaps.md` の G-126・G-129・G-131〜G-135 が、今の状態に書かれている。
5. ADR-0120 を今の決定として指す参照が、`.ai/mvp.md`・done のチケット・置き換え済みの ADR・テストの注記（G-136、YGO-210）を除いて残っていない。
6. `sh scripts/check.sh` が `check: ok` で終わる。
