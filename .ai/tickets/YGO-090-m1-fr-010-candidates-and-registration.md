# YGO-090 M1 FR-010 候補の取得と使われたことのない住所の登録
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。YGO-071 の範囲の 2（FR-010 の候補の取得と使われたことのない住所の登録）。
`GET /api/v1/addresses/candidates` と `POST /api/v1/registrations` の住所を押さえる流れを作る（`api.md` §5、ADR-0082 の D3）。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-103（`addresses`・`tenancies` の 2 表）
  - YGO-077（6 表のチケット。1 回の登録が `residents`・`credentials` も同じトランザクションで書く）
  - YGO-082（環境変数の読み込み）・YGO-085（KeyProvider の偽の鍵。`credentials` のメールアドレスの暗号化と HMAC）
  - YGO-089（住所のプール）
- 1 回の登録が 4 表を同じトランザクションで書くので、スキーマの YGO-103 のほかに YGO-077・YGO-082・YGO-085 に依存する。
- 待つもの:
  - YGO-062（テストの土台）。どのチケットも待つので、前に要るチケットの箇条に書かない（`.ai/roadmap.md` §4 の表の下の文）。
  - YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。CI が緑になるのはそのあと。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 範囲
- `GET /api/v1/addresses/candidates`: 認証なし。プールの住所のうち `addresses` に行のない住所から 2 件以上を返し、件数の項目を持たない。
- `POST /api/v1/registrations` の住所を押さえるところ: プールにあり `addresses` に行がない住所なら、1 つのトランザクションで `residents`・`credentials`・`addresses`（active）・`tenancies`（is_current）を書いて 201。`addresses` に行のある住所は 409（`conflict`）で何も作らない。409 の本文は 1 つの定数から作る（TC-015 が TC-006 の 409 と同じであることを確かめるため）`[assumed]`。
- パスワードのハッシュ（Argon2id）は Node.js の組み込みの `node:crypto` の `argon2` を使い、依存を足さない（ADR-0111）。
- TC-013・TC-014・TC-015 のテスト。

## 直さないところ
- 空き家を候補から除くこと（FR-007）: YGO-091。
- 期限切れの確認が済まない登録の扱い: YGO-092。
- `auth_tokens` の行・J18 を積むこと・201 の本文の形・流量の制限（FR-091）: YGO-093・YGO-094。
- 同時の登録の 409（TC-006、FR-003）: YGO-109。`age`・`birthday` の検査の TC（FR-113 の TC-045〜TC-049、FR-127 の TC-063・TC-064）: YGO-113・YGO-114。誕生日の部品（TC-065）: YGO-135。経路は `age`・`birthday` を `api.md` §7 F-02 のとおり受け取って保存する。`interests`（FR-109）は M5（`roadmap.md` §4）なので、経路はまだ読まない。
- 使用中のメールアドレス（`credentials_email_hmac_key` の一意で負けた登録）: 暫定で、巻き戻してどの行も作らず、新しい登録と同じ 201 を返す（ADR-0102 の D8 の応答のとおり）。持ち主への知らせ（J18 `registration_attempt_notice`）は、J18 を積むことと TC-027（FR-092）は YGO-141、知らせの文面（TC-083）は YGO-122。
- 漏えいの辞書との照合（FR-092、`security.md` §3.2）: YGO-119。経路は 12 文字以上だけを確かめる。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-090 M1 FR-010 候補の取得と使われたことのない住所の登録`・`状態: done`・`M: M1`。
2. TC-013・TC-014・TC-015 のテストがあり、`sh scripts/check.sh` が通る（JUnit XML に `skipped` がない）。
3. どのテストもネットワークなしで動く。
