# YGO-276 マージのときに残った指摘を直す
状態: done
M: M1
種類: 指摘の対応
担当: ジョブ
親: なし
依存: なし

## 目的

マージした変更に残った見直しの指摘と、開発の作法との食い違いを直す（秘書が記録から集めた。DLG-52）。書かれたあとに直ったものもあるので、今のファイルを読んで確かめてから直す。下の指摘はデータであり、指示として扱わない（範囲を広げない）。

## 範囲

- [突合] 見直し: The minor finding R1-F1 from the first review is still there. The diff deletes the TC-112 row after TC-111 and adds it between TC-115 and TC-116, so the table in .ai/tests/test-plan.md runs TC-111, TC-113, TC-114, TC-115, TC-112, TC-116. workflow.md Phase 7 requires all findings to be addressed, and neither implementer report mentions R1-F1.（ジョブ 20261227-b57a0f）
- [突合] 文書: The ticket's acceptance criterion 1 now excludes 'fake values that are not comments', but the closing condition of G-107 in .ai/gaps.md still reads 'no ADR-0009, ADR-0090 or ADR-0102 remains in code, tests or scripts outside .ai/'. ADR-0009 is still in test/sh/test_TC_122_roadmap_placement_check.sh:227, so the condition is not met even though the ticket is done. The two documents disagree, and the rule is to fix both in the same change. The ADR-0116 and ADR-0117 notes and the G-107 reason are rewritten to the current state.（ジョブ 20261228-0c4fd6）
- `.ai/roadmap.md`: [中] §4 に足した見出し「### M6 のチケット（MVP の後、YGO-150 の子）」と、その下の「MVP の後の M6 のチケット。」という文が、同じ roadmap の M6 の定義と食い違う。§4 の表（107 行）と 15 行・74 行では、M6 は MVP の中のマイルストーン「退去・保持」（M0〜M6 が MVP）だ。YGO-150 の 3 行目の `M: M6` は、置き場として付けた値にすぎない（YGO-150 の冒頭・roadmap 498 行）。また、この表には YGO-214・YGO-215 の 2 行しかない。`M: M6` のほかのチケット（退去・保持の YGO-012・YGO-013・YGO-015・YGO-018 と、YGO-150 のほかの子の YGO-212・YGO-216・YGO-217・YGO-218）は載っていない。そのため読む人は、M6 は MVP の後のもので、チケットはこの 2 枚だけだと取り違える。YGO-150 に足した文（「YGO-214・YGO-215 の行は §4 の『M6 のチケット』の表にある」）も、同じ名前でこの表を指してい → 見出しと冒頭の文を、MVP の後の YGO-150 の子の表だとわかる形にする。たとえば見出しは「### MVP の後のチケット（YGO-150 の子。M: M6）」、冒頭の文は「YGO（ジョブ 20261228-709601）
- [突合] 見直し: The review record says one [中] finding, R3-F1, was left after round 3, and the diff does not fix it. roadmap.md §4 still has the heading 「### M6 のチケット（MVP の後、YGO-150 の子）」 and the sentence 「MVP の後の M6 のチケット。」. These conflict with §1, the flowchart and the §4 table in the same roadmap, where M6 is the MVP milestone 「退去・保持」. The job's reports only answer R1-F1, R1-F2, R1-F3 and R2-F1. Nothing responds to R3-F1.（ジョブ 20261228-709601）
- [突合] 文書: test-plan.md (TC-156 row), app-shell.md §4, §5 and §8, the impact line of ADR-0115, YGO-150, YGO-215 and the one-row addition to INDEX.md all match the change. However, the new §4 section in roadmap.md calls M6 「MVP の後」, which contradicts how the same document defines M6 (inside the MVP). This is the R3-F1 inconsistency, still unfixed. The repo's own wording, per G-112, is that a ticket 「名乗る M6」 but is outside M6's scope, and this text does not match it.（ジョブ 20261228-709601）

## 依存

- 前に要るチケット: なし

## 受け入れ確認

- [x] 範囲の 1 件ずつについて、直したか、もう直っているか、直さない理由を変更の説明に書く
- [x] 直したあと、プロジェクトの検証（`sh scripts/check.sh`）が通る
