# YGO-115 M1 FR-098 セッションの Cookie・期限・再認証・ログアウト
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-098 の TC-036〜TC-039 を受け持つ（YGO-105、R-080）。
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
- 対象: FR-098（TC-036 API・TC-037 結合・TC-038 API・TC-039 API）。
- Cookie: `__Host-` の接頭辞・`HttpOnly`・`SameSite=Lax`・`Secure`・`Path=/`、`Domain` なし。`sessions.token_hash` は SHA-256 で、Cookie の平文は DB にない。JWT の形の値がない。
- 期限: 操作なしで 30 日、発行から 90 日で 401。`expires_at` の式。`last_seen_at` は 1 時間ごとにだけ書く。
- 再認証 `POST /api/v1/sessions/current/reauthentication`: 10 分を過ぎた操作は 401 `reauthentication_required` で何も変えない。違うパスワードは 401 `reauthentication_failed` でセッションは残る。15 分 10 回を超えると 429。再認証を要する経路のうち M1 のもの（`PUT /api/v1/me/password`・`PUT /api/v1/me/email`）は YGO-124 が作るので、このチケットでは再認証の確かめを preHandler として作り、テスト用の経路で確かめる `[assumed]`。
- ログアウト: セッションの行が消え、同じ Cookie は 401。

## 直さないところ
- セッションの一覧と取り消し（TC-040・TC-041）: YGO-116。
- 再設定の完了で全セッションを消すこと（TC-026）: YGO-121。パスワードの変更でほかのセッションを消すこと（TC-030）: YGO-124。
- CSRF の確かめ（`security.md` §3.5）: ログインと登録を含む状態を変えるすべての経路にまとめて足すので YGO-143（`gaps.md` G-094）。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-115 M1 FR-098 セッションの Cookie・期限・再認証・ログアウト`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-080・YGO-093・YGO-095 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-036`・`TC-037`・`TC-038`・`TC-039` をそれぞれ含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。
