# YGO-184 G-126 REQ-001・REQ-008・REQ-009・REQ-011・REQ-045〜REQ-047・REQ-049 を受ける FR とテスト項目を起こす
状態: done
M: M1
種類: 決定
担当: ジョブ

## 目的
`.ai/gaps.md` の G-126 の 8 件は M1 の要件で、仕様と受け入れ条件は `.ai/allocation.md` にある。どの FR・NFR・TC もまだ受けていない。受ける行と確かめ方を置き、作るものを M1 のチケットに切る。どの done のチケットでも済んでいない。

## 依存
- 前に要るチケット: なし

## 範囲
- 受ける行: REQ ごとに、受ける FR・NFR を決める `[assumed]`。今ある行を優先し、なければ `requirements.md` §4 に NFR を足す。M1 の FR は新しく足さない（`.ai/mvp.md` (b) が変わり確認が外れるため）。受ける行のある表に「要件」の列を足し、REQ の番号だけを書く。列があればそれを使う。
- 確かめ方: 各 REQ の `allocation.md` の受け入れ条件をすべて確かめる。機械で確かめられるものは `test-plan.md` に TC を足す（FR の列に REQ の番号）`[assumed]`。
  - REQ-001（TC）: `brief.md` の原文と、原文を引用する箇所を除いて、web の画面とレポジトリの文書を「昭和SNS」で検索しても当たらない。web のどの画面の title にも「夕暮ヶ丘三丁目」が入っている。
  - REQ-008（MC）: 秘書の仕分け（`triage.md`）とジョブの記録で、マスターの依頼が出ている日に、このプロジェクトのジョブがそれより先に回っていない（PRE-008。確かめる人は秘書）。
  - REQ-009（MC）: 秘書のジョブの記録で、土日 1 日あたりのこのプロジェクトのジョブの数が、平日 1 日あたりより多い（4 週分の平均。PRE-008。確かめる人は秘書）。
  - REQ-011（TC）: 手元で web と worker を起動し、時計を差し替えて、登録から朝便の郵便受けで手紙と朝刊を開くまでの通しのテスト（A-01〜A-21）が `check.sh` で通る。
  - REQ-045（TC）: `brief-map.md` で構想のすべての節が 1 つ以上の FR・NFR か「範囲の外」に結び付き、印のない FR・NFR が `requirements.md` に 1 行もない。
  - REQ-046（TC）: FR・NFR の番号が重ならず、各 FR に機能 F-NN と段階（`roadmap.md` §2）が対応し、`features.md` の機能が `requirements.md` の節と食い違わない。
  - REQ-047（TC）: 各 OQ に種類と状態が 1 つずつあり、決定の OQ に ADR か決定の文があり、同じ論点の OQ が 2 つない。
  - REQ-049（TC）: M1 の FR の経路・表・ジョブ・画面が、`db.md`・`api.md`・`async.md`・`design/mock/` と `features.md` のどこかで型と例外の応答まで書かれ、`m1-er.md`・`m1-registration-sequence.md` の図が文書と食い違わない。
- 受け持つチケット: 足した TC は、同じ変更で M1 の子チケットに受け持たせる（子の題に `G-126` を 1 つだけ。`roadmap.md` §4 の表に子の行と TC の番号、INDEX にも載せる）。道具（`scripts/checks/` の台本とシェルのテスト）は子が作り、このチケットは文書だけを書く。
- `.ai/mvp.md` の中身は変えない。`gaps.md` の G-126 の理由の文は今の状態に書き直す。

## 受け入れ確認
1. 8 件の REQ の番号が、どれも `requirements.md` の FR・NFR の行に 1 つ以上ある。
2. 8 件の REQ の番号が、どれも `test-plan.md` の TC か MC の行にある。MC は REQ-008・REQ-009 だけで、REQ-011 は TC である。
3. 各 TC・MC が、その REQ の `allocation.md` の受け入れ条件の項目をすべて確かめる。
4. その TC を受け持つ子チケットが `状態: open`・`M: M1` で、`roadmap.md` §4 の表にその行と TC-NNN がある。
5. 足した文書とチケットが `.ai/INDEX.md` にある。
6. `.ai/mvp.md` が変わっていない。
7. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
