# YGO-095 M1 FR-092 ログイン
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。YGO-071 の範囲の 5（FR-092 のログイン `POST /api/v1/sessions`）。
ログインの失敗（アドレスがない・パスワードが違う・確認が済んでいない）をどれも同じ本文の 401 にし、通れば `sessions` の行を作る（`api.md` §5、ADR-0080・ADR-0090）。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-077（6 表のチケット。`residents`・`credentials`・`sessions`）
  - YGO-085（KeyProvider の偽の鍵。メールアドレスの HMAC で引く）
  - YGO-094（範囲の 4。登録の受け付け）
- 待つもの:
  - YGO-062（テストの土台）。どのチケットも待つので、前に要るチケットの箇条に書かない（`.ai/roadmap.md` §4 の表の下の文）。
  - YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。CI が緑になるのはそのあと。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 範囲
- `POST /api/v1/sessions`（`email`・`password`）。失敗はどれも 401（`unauthenticated`）で同じ本文。通れば `sessions` の行と Cookie。
- 退去を受け付けた住民（`residents.deleted_at` あり）の正しいパスワードも同じ 401 `[assumed]`。
- 本文の形が違う要求（オブジェクトでない・`email` か `password` が文字列でない・`email` が空白だけ）は 400 `validation_failed` `[assumed]`。
- 流量の制限（`limiter.hit`）をこの経路につなぐ（ADR-0090 の D5・security.md §3.5。認証なしの経路は最初に確かめる）。IP ごとの規則は本文を読む前にどの要求も数え、`email` の文字列がない要求ではメールアドレスごとの規則だけを数えずに 400 `[assumed]`（`limiter.hit` に主体の種類を選ぶ `subjects` を足す）。規則の値と 429 の確かめ（TC-031）は YGO-125。
- TC-023 のテスト。確認が済んだ住民は、テストの中で `email_verified_at` を DB に直接書いて作る `[assumed]`（確認の経路は YGO-097）。

## 直さないところ
- ログインの 429 の確かめ（TC-031）: YGO-125。ログアウト: YGO-115。セッションの一覧: YGO-116。再設定: YGO-120・YGO-121。二要素認証（`totp_code`・`second_factor_required`）: M1 の TC になく、モデレーターの経路の M のチケットで。
- FR-092 の残りの TC: TC-021・TC-022（パスワードの検査とハッシュ）は YGO-119、TC-024・TC-025（送り直しと再設定の依頼）は YGO-120、TC-026（再設定の完了）は YGO-121、TC-027（使用中のメールアドレス）は YGO-141、TC-028（J18 の確かめ）は YGO-123、TC-029・TC-030（メールアドレスとパスワードの変更）は YGO-124、TC-031・TC-032（流量の制限と J14）は YGO-125。
- セッションの TC: FR-098 の TC-036〜TC-039 は YGO-115、FR-100 の TC-040・TC-041 は YGO-116。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-095 M1 FR-092 ログイン`・`状態: done`・`M: M1`。
2. TC-023 のテストがあり、`sh scripts/check.sh` が通る（JUnit XML に `skipped` がない）。
3. どのテストもネットワークなしで動く。
