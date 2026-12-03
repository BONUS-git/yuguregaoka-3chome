# YGO-124 M1 FR-092 メールアドレスとパスワードの変更
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-092 の TC-029・TC-030 と、2 つの経路の守りの TC-084 を受け持つ（YGO-105、R-080）。
再認証を要する `PUT /api/v1/me/email` と `PUT /api/v1/me/password` を作る（`api.md` §7 F-02、ADR-0080、ADR-0090 の D4・D5）。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-093（流量の制限の部品。TC-029 の 1 時間 3 回の 429 `[assumed]`）
  - YGO-115（再認証とセッション）
  - YGO-120（確認のトークンと J18 を積む流れ）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 範囲
- 対象: FR-092（TC-029・TC-030・TC-084、どれも API）。
- 経路の守り（TC-084）: 確かめる順は 認証 → 流量の制限 → 再認証 → 本文（ADR-0090 の D5）。`PUT /me/email` は住民ごと 3 回／1 時間、`PUT /me/password` は表にない経路の既定の行（security.md §3.5）。本文の形の 400、依存（DB・流量の制限・鍵・積む口・トークンの署名鍵）が欠けたときの 500。
- 確認の経路（`POST /api/v1/email-verifications`）で `email_change` のトークンを扱い、同じトランザクションで `credentials` を書き換えて `old_email_*` と J18 `email_change_notice` を書く。J18 の `email_change`・`email_change_notice` の文面と送り方（`src/jobs/handlers/mail-send.ts`）。
- `PUT /api/v1/me/email`: 再認証が要る。ほかの住民のアドレスでも 202。確認の前は前のアドレス、確認の後は新しいアドレスでログインでき、前のアドレスにリンクのない知らせ（J18 `email_change_notice`）が 1 通届く。1 時間 3 回を超えると 429。
- `PUT /api/v1/me/password`: 再認証が要る。12 文字未満は 400。変えると、今のセッションのほかが消える。

## 直さないところ
- J18 の行の確かめのすべて（TC-028）: YGO-123。
- 経路ごとの流量の制限の規則のそろえ（TC-031）: YGO-125。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-124 M1 FR-092 メールアドレスとパスワードの変更`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-093・YGO-115・YGO-120 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-029`・`TC-030`・`TC-084` をそれぞれ含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。

## 実装で決めた既定（`[assumed]`）
- 確かめる順: どちらの経路も本文を読む前（onRequest）に 認証 → 流量の制限 → 再認証 を確かめ、そのあと本文の 400。
- 使用中の判定: 新しいアドレスの HMAC が鍵輪のどれかの版で、どれかの `credentials` の行（自分の今のアドレス・確認が済まない登録を含む）に当たれば使用中。同じ 202 で、トークンの行も J18 も作らない（`db.md` §2 `auth_tokens`）。
- 確認のときの競合: 要求のあとに新しいアドレスがほかの住民に使われていれば（一意制約に負けたときも）巻き戻して 400 `token_invalid`。
- 暗号化の AAD: `new_email_encrypted` は `<resident_id>:email_change`、`old_email_encrypted` は `<id>:email_change_notice`。
- 変更の確認は今のセッションを消さない。パスワードの変更は今のパスワードを求めず、今のセッションのほかの行を消す。
- `src/jobs/handlers/mail-send.ts` は YGO-122（open）も触る。`registration_attempt_notice` は YGO-122 が足すまで `MailKindNotImplementedError` のまま（TC-077 の「送らない kind」の例はこれに変えた）。後にマージする側が両方の kind を残す。
