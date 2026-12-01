# YGO-082 M1 の環境変数の読み込みと MAIL_ADAPTER の選択
状態: done
M: M1

## 目的
目標の受け入れ条件 1（今の M の TC のテストがすべて `scripts/check.sh` で通り、CI が緑）を進める。
`roadmap.md` §4 の M0 の行の「`APP_ENV` と環境変数の読み込み」のうち、M1 の TC が使う「環境変数の読み込みと `MAIL_ADAPTER` の選択」を作る。YGO-074 で切った M0 の部品のチケットの 1 枚。
使う M1 の TC: TC-020（J18 がモックのメールのアダプタに送る。アダプタは worker の `MAIL_ADAPTER` で選ぶ、`async.md` §4 J18・`environment.md` §8.1）。

## 依存
- YGO-062（M1 のテストの土台）と YGO-078（`package.json` とロックファイル）の両方が `状態: done` であること。
- YGO-103 は待たない。依存の順: YGO-062 → YGO-075 と YGO-078（並んで進む）→ **YGO-082（このチケット）**。
  理由: このチケットは DB も表も使わず、`process.env` の読み込みだけで閉じる。YGO-103 は、マスターの承認を待っている YGO-076 を待っており、
  技術の上で YGO-082 が YGO-103 を待つ理由がない。マスターがこのチケットを指示したため、`roadmap.md` §4 の依存の順と YGO-103 のチケットの並びの文も同じ変更でそろえた。
- 部品どうしの順: YGO-080・YGO-082・YGO-086 → YGO-081・YGO-083・YGO-085 → YGO-084。このチケットは先頭の組で、ほかの部品のチケットを待たない。YGO-083・YGO-085 がこのチケットを待つ（YGO-085 は YGO-103 も待つ。YGO-083 は DB を使わないので待たない）。

## 範囲
- 環境変数の読み込み（`src/config.ts`）`[assumed]`: web（`loadWebConfig`）と worker（`loadWorkerConfig`）がそれぞれ自分の列の変数（`environment.md` §8.1）を名前で 1 つずつ読み、型のある設定の値にする。テストは env のオブジェクトを渡し、環境変数を書き換えない。
- 必須・既定・任意の区分 `[assumed]`: 両方の必須は `APP_ENV`・`DATABASE_URL`・`LETTER_KEYRING`・`LETTER_KEY_CURRENT_VERSION`・`EMAIL_KEYRING`・`EMAIL_KEY_CURRENT_VERSION`。web だけの必須は `SESSION_SIGNING_KEY`・`RESET_TOKEN_SIGNING_KEY`・`RATE_LIMIT_HMAC_KEY`・`EMAIL_HMAC_KEYRING`・`EMAIL_HMAC_KEY_CURRENT_VERSION`。worker だけの必須は `PUBLIC_BASE_URL`。既定は `MAIL_ADAPTER=mock`・`LOG_LEVEL=info`。ほかは任意。空文字は設定なしと同じ。鍵の束（`*_KEYRING`）は文字列のまま返し、解釈は YGO-085。
- `MAIL_ADAPTER`（worker）: `mock`／`smtp_local` だけを受け付け、設定がなければ `mock`。ほかの値は、変数の名前と受け付ける値を出して起動に失敗する。
- `smtp_local` のアダプタはまだないため、`smtp_local` を選ぶと「`smtp_local` のアダプタはまだない」と理由を出して起動に失敗する `[assumed]`。
- TC-020 が使う部品の単体のテスト（`test/test_TC_020_config_mail_adapter.test.ts`）を足す。`.ai/tests/test-plan.md` に部品だけを確かめる TC はなく、新しい TC は作らない。
  このテストは TC-020 の API の流れ（確認の前のログインが 401、`POST /api/v1/email-verifications` が 204、そのあとログインが 200）を確かめず、TC-020 の達成に数えない。
  TC-020 が済んだかは YGO-097 の結合のテストで判断する。名前に TC-020 を入れるのは、`check.sh` が名前に TC-NNN のないテストを失敗にするため。

## 直さないところと理由
- `APP_ENV` の起動の検査（`staging`・`production` で偽の鍵か `CLOCK_OFFSET` があれば起動に失敗）と、自分の列にない秘密での起動の失敗: M1 の TC はどれも確かめないため、M1 のチケットにしない。使う TC のチケットを切るときに扱う。
- ローカルの SMTP のアダプタ（ADR-0033）: M1 の TC が使わないため、使う TC のチケットを切るときに扱う。
- モックのメールのアダプタ: YGO-083。鍵の変数の読み込みを使う KeyProvider: YGO-085。
- 新しい OQ・要回答・ADR は 0 件。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-082 M1 の環境変数の読み込みと MAIL_ADAPTER の選択`・`状態: done`・`M: M1`。
2. YGO-062・YGO-078 のチケットの 2 行目が `状態: done` で、依存の節に YGO-103 を待たない理由がある。
3. `sh scripts/prepare.sh` のあと `sh scripts/check.sh` がネットワークなしで `check: ok` で終わる。
4. `MAIL_ADAPTER` の受け付ける値が `mock`・`smtp_local` だけで、既定が `mock`。ほかの値と `smtp_local` で、理由を出して起動に失敗する行がある。
5. 読み込みが web と worker で分かれ、それぞれ `environment.md` §8.1 の自分の列の変数だけを読む。
6. テストのファイルが受け入れ確認 4・5 を確かめ、`check.sh` から動く（名前の頭は `TC-020 の前提の単体（YGO-082・TC-020 の達成に数えない）`）。このテストは TC-020 の API の流れを確かめず、TC-020 の達成に数えない（TC-020 が済んだかは YGO-097 の結合のテストで判断する）。
