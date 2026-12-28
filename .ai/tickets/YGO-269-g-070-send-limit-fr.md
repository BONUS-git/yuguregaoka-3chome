# YGO-269 G-070 手紙の 1 日の送信の上限の FR を置く
状態: open
M: M2
種類: 決定
担当: ジョブ
親: YGO-222
依存: なし

## 目的
`.ai/gaps.md` G-070。送信の上限の FR（手紙は 1 日 20 通まで、ADR-0005 の「安全機能」。ADR-0005 は `採用`）を `.ai/requirements.md` に足す。M2 の FR なので、同じ変更で `.ai/roadmap.md` の `- M2:` の行と `.ai/features.md` にも入れる（`roadmap.sh`・`fr-feature-stage.sh` が、FR が M の行と機能にあることを確かめる）。ブロックは M3、通報は M4 の最初の変更で足す。

## 範囲
### やること
- 送信の上限の FR（`[explicit]`・`[inferred]`・`[assumed]` の印つき）を `requirements.md` に足す。FR の番号は今ある最大の次。
- `roadmap.md` の `- M2:` の行（FR は番号の順に重複なく並べる）と、`features.md` の F-04 の行に FR を足す。F-08 の行をそろえる（G-007）。
- `.ai/tests/test-plan.md` に TC を足す（種類は API）。受け持つチケットの列は、1 日 20 通を実装するチケットにする。
- `.ai/mvp.md` の (b) の表の FR 列に直しが要るなら、`mvp.md` は変えず、`.ai/gaps.md` に向かう M を M2 とした行を足し、`mvp.md` の確かめ直しのチケット（G-121）が直す。

### やらないこと
- `.ai/mvp.md` の変更・コードの変更・ブロックと通報の FR。

## 依存
- 前に要るチケット: なし

## 受け入れ確認
- [ ] 1. `.ai/requirements.md` に 1 日 20 通の送信の上限の FR がある
- [ ] 2. その FR が `.ai/roadmap.md` の `- M2:` の行にあり、番号の順に並んでいる
- [ ] 3. その FR が `.ai/features.md` の F-04 の行にある
- [ ] 4. `.ai/tests/test-plan.md` にその FR の TC の行がある
- [ ] 5. `.ai/gaps.md` G-070 の理由が今の状態に書き直されている（ブロック・通報の FR は M3・M4 に残る）
- [ ] 6. 足した TC の番号が `.ai/roadmap.md` §4 の M2 の表の YGO-270 の行の TC の欄にあり、test-plan のその行の最後の列が YGO-270
- [ ] 7. `sh scripts/check.sh` が通る
