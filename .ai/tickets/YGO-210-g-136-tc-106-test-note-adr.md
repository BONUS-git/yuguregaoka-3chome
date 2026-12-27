# YGO-210 G-136 TC-106 のテストの注記の ADR の番号を ADR-0121 に直す
状態: done
M: M1
種類: 実装
担当: ジョブ
親: なし
依存: なし

## 目的
G-136 を受け持つ。`test/test_TC_106_end_to_end_m1_section.test.ts` の注記は、置き換え済みの ADR-0120 を指している。今の決定の ADR-0121（REQ-011 の向かう M は M6）に直す。

## 依存
- 前に要るチケット: なし（`.ai/roadmap.md` §4 の表のこの行と同じ）

## 範囲
`test/test_TC_106_end_to_end_m1_section.test.ts` の注記にある ADR の番号の 1 行だけを直す。テストの中身は変えない。

## 受け入れ確認
1. 注記が ADR-0121 を指し、ADR-0120 を今の決定として指す参照が `test/` に残っていない。
2. テストの中身（動かす区間・確かめる内容）は変わっていない。
3. `sh scripts/check.sh` が `check: ok` で終わる。
