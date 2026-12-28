# YGO-108 M1 FR-002 プールにない住所の登録の 400
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-002 の残りの TC-004（プールにない・解釈できない住所の登録が 400 `validation_failed` で、行も J18 も残らない）を受け持つ。
YGO-089 が住所のプールの静的な定義（`src/domain/addresses/pool.ts`、ADR-0110）を作り、YGO-090 が `POST /api/v1/registrations` の経路を作り、YGO-094 がその経路に J18 を積む口を足す。このチケットは、その経路がプールの判定（`parseAddress`・`isInPool`）を使って 400 を返すことを確かめる（今の M の TC を受け持つチケットを M1 のうちに切る決まり）。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-089（住所のプールの静的な定義）
  - YGO-090（`POST /api/v1/registrations` の経路）
  - YGO-094（登録の受け付け。J18 `mail.send` を積む口を経路に足す。YGO-094 は YGO-090 も待つ）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。CI が緑になるのはそのあと。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 範囲
- `POST /api/v1/registrations` で、住所がプールにない（`夕暮ヶ丘三丁目 99-1`）・解釈できない（`""`・`夕暮ヶ丘三丁目`）ときに、DB に触れる前に 400 `validation_failed` を返すこと（`api.md` §5、ADR-0082 の D3、ADR-0110 の D4）。YGO-090 の経路がすでにそうなっていれば、経路は直さずテストだけを足す。
- TC-004 のテスト（API）: 400 のあと `residents`・`credentials`・`addresses`・`tenancies` に行がない。あわせて、400 のあとに `jobs` に J18 `mail.send` の行が積まれていないことを確かめる（YGO-094 が作る積む口を通らない）。
- 値は偽の値（架空の街の住所。`.ai/environment.md` §4.2）。
- 今の状態: 経路はプールの判定（`parseRegistrationBody` の `parseAddress`）で、DB と積む口より前に 400 を返している。経路は直さず、TC-004 のテストを足した（`test/test_TC_004_registration_address_not_in_pool.test.ts`）。

## 直さないところ
- プールの範囲と正しい形: YGO-089（ADR-0110）。
- 409・201 の流れ（TC-013〜TC-015・TC-006）: YGO-090 と、その FR のチケット。
- 流量の制限・J18 を積むこと（FR-091）: YGO-093・YGO-094。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-108 M1 FR-002 プールにない住所の登録の 400`・`状態: done`・`M: M1`。
2. YGO-089・YGO-090・YGO-094 のチケットの 2 行目が `状態: done`。
3. 名前に `TC-004` を含むテストがあり、400 のあとに 4 表の行も `jobs` の J18 の行もないことを確かめ、`sh scripts/check.sh` がネットワークなしで通る（JUnit XML に `skipped` がない）。
