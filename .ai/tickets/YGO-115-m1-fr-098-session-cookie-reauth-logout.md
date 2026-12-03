# YGO-115 M1 FR-098 セッションの Cookie・期限・再認証・ログアウト
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-098 の TC-036〜TC-039 と、再認証とログアウトの経路の守りの TC-079 を受け持つ（YGO-105、R-080）。
セッションの Cookie の属性と保存の形・期限・再認証・ログアウトを作る（`security.md` §3.3・§3.4、ADR-0090 の D3〜D5）。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-080（差し替えられる時計。TC-037 の 30 日・90 日）
  - YGO-093（流量の制限の部品。TC-038 の 15 分 10 回）
  - YGO-095（ログインと `sessions` の行）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 範囲
- 対象: FR-098（TC-036 API・TC-037 結合・TC-038 API・TC-039 API・TC-079 API）。
- Cookie: `__Host-` の接頭辞・`HttpOnly`・`SameSite=Lax`・`Secure`・`Path=/`、`Domain` なし。`sessions.token_hash` は SHA-256 で、Cookie の平文は DB にない。JWT の形の値がない。
- 期限: 操作なしで 30 日、発行から 90 日で 401。`expires_at` の式。`last_seen_at` は 1 時間ごとにだけ書く。
- 再認証 `POST /api/v1/sessions/current/reauthentication`: 10 分を過ぎた操作は 401 `reauthentication_required` で何も変えない。違うパスワードは 401 `reauthentication_failed` でセッションは残る。15 分 10 回を超えると 429。再認証を要する経路のうち M1 のもの（`PUT /api/v1/me/password`・`PUT /api/v1/me/email`）は YGO-124 が作るので、このチケットでは再認証の確かめを preHandler として作り、テスト用の経路で確かめる `[assumed]`。
- ログアウト `DELETE /api/v1/sessions/current`: セッションの行が消え、同じ Cookie は 401。Cookie を消す `Set-Cookie`（`Max-Age=0`）を返す。
- 経路の守り（`security.md` §3.4・§3.5、ADR-0090 の D5、TC-079）:
  - 再認証: 認証（401 `unauthenticated`、数えない）→ 住民ごとの流量の制限（10 回／15 分、429。本文を読む前に数え、400 になる要求も数える）→ 本文の形（400 `validation_failed`）→ パスワード（401 `reauthentication_failed`）→ 204。
  - 再認証の要る経路: 認証（401 `unauthenticated`）→ その経路の流量の制限（429）→ 再認証（401 `reauthentication_required`）→ 処理。
  - ログアウト: 認証（401、行を消さない）→ 既定の流量の制限（住民ごと 300 回／5 分、429、行を残す）→ 行を消す。
- ログアウトで通知の購読と送った記録を消すこと（ADR-0090 の D4）は、その表を作る M3 で足す（`gaps.md` G-095）。`SESSION_SIGNING_KEY` は読み込むが使わないこと（入れ替えてもセッションは無効にならない）を `environment.md` §8.1・§8.3 と `security.md` §6.1・§6.3・§6.4 に書く。鍵を除くか署名に使うかの決定は `gaps.md` G-094。

## 直さないところ
- セッションの一覧と取り消し（TC-040・TC-041）: YGO-116。
- 再設定の完了で全セッションを消すこと（TC-026）: YGO-121。パスワードの変更でほかのセッションを消すこと（TC-030）: YGO-124。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-115 M1 FR-098 セッションの Cookie・期限・再認証・ログアウト`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-080・YGO-093・YGO-095 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-036`・`TC-037`・`TC-038`・`TC-039`・`TC-079` をそれぞれ含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値（example.com・example.invalid・文書用の IP・偽の鍵の接頭辞）。
5. 経路の守り（`security.md` §3.4・§3.5。`environment.md` §8.1 のこの経路にかかる設定は `RATE_LIMIT_HMAC_KEY` で、読み込みは変えない。`SESSION_SIGNING_KEY` は G-094）をそれぞれテストで確かめる（TC-079）:
   - 再認証: Cookie がない・壊れた・切れたは本文によらず 401 `unauthenticated` で数えない（認証が先）。400 になる要求も数え、11 回目は正しい本文でも 429（流量の制限が本文の確かめより先）。
   - 再認証の要る経路: Cookie がなければ 401 `unauthenticated`（`reauthentication_required` でない）。再認証が古いままでも流量の制限を超えれば 429（流量の制限が再認証より先）。
   - ログアウト: Cookie がない・壊れたは 401 で行を消さず数えない。既定の規則を使い切ったあとは 429 で行は残る。
6. `api.md` §7 F-02・`security.md` §3.3〜§3.5・`db.md` §2 `sessions`・テスト項目書・`roadmap.md` §4 が、実装した順と期限と食い違わない。`environment.md` §8.1・§8.3 と `security.md` §6.1・§6.3・§6.4 が、Cookie の値は署名しない乱数で SHA-256 で引くこと・`SESSION_SIGNING_KEY` を使わないことと食い違わない。
7. TC-037 の期限の境のテストは、境の 1 ミリ秒前に同じ `expires_at` のセッションが 200 で、境ちょうどに Cookie の文字列で引いた要求が 401 になることを確かめる。
