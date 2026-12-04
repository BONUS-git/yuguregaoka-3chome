# YGO-122 M1 FR-092 使用中のメールアドレスでの登録
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-092 の使用中のメールアドレスでの登録のうち、次の 2 つを受け持つ（YGO-105、R-080）。
- 応答で、メールアドレスが使用中かどうかが外から分からないこと（列挙を防ぐ。ADR-0102 の D8・ADR-0080 の D4・`security.md` §3.1）と、その要求も登録の流量の制限に数えられること（`security.md` §3.5・ADR-0088）。API の TC-097 で確かめる。
- J18 `mail.send` の `registration_attempt_notice`（持ち主への登録の要求の知らせ）を、`.ai/async.md` §4 J18 の決まった文面で送れるようにし、部品の TC-083 で確かめる（ADR-0102 の D8）。

J18 を積むこと（TC-027）は YGO-141 が受け持つ。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-090（使われたことのない住所の登録。使用中のメールアドレスで巻き戻す `register.ts`）
  - YGO-093（流量の制限の部品）
  - YGO-094（登録の受け付けの経路と流量の制限のつなぎ）
  - YGO-096（J18 の確認のメール。`kind` の分け方とハンドラ）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 前に要らない関係
- YGO-141（J18 を積むことと TC-027）は待たない。TC-083 はペイロード `{kind, resident_id}` の J18 を worker で動かす部品のテストで、登録の経路を使わず、積む口の型（`src/jobs/enqueue.ts` の `registration_attempt_notice`）はすでにある。TC-097 は応答の形と流量の制限だけを確かめ、積んだ J18 の数を確かめないので、YGO-141 が知らせを積むようにしてもそのまま通る。逆に YGO-141 がこのチケットを待ち、YGO-141 の done の時点で持ち主に知らせが届くようにする（`security.md` §3.1 の前提）。
- YGO-146（R-089 の確かめと振り返り）はこのチケットを待つ。このチケットでは扱わない。

## 範囲
- 対象: TC-083（部品）・TC-097（API）。
- `src/jobs/handlers/mail-send.ts` で、ペイロード `{kind, resident_id}` を受け、`credentials.email_encrypted` を復号した宛先に、送るときの `credentials.email_verified_at` で 2 つに分けた決まった文面（リンクなし。`.ai/async.md` §4 J18 の「本文」）を 1 通送る。文面の語は `[assumed]`。
- 退去を受け付けた住民（`residents.deleted_at` あり）か資格の行がないときは送らずに成功で終わる。アダプタが投げると再試行になる `[assumed]`。決まった 5 種類のほかの `kind` は、これまでどおり `MailKindNotImplementedError` で失敗にする。
- 応答の側（`src/domain/registrations/register.ts`・`src/routes/registrations.ts`、YGO-090・YGO-094 で入っている）を TC-097 で確かめる: 確認が済んだ住民・確認が済まず 24 時間の中の登録・使われていないメールアドレス（大文字の形を含む）で、状態・本文のバイト・`date` のほかのヘッダが同じで `Set-Cookie` がないこと、使用中なら行を作らず住所を押さえないこと、400・409 がメールアドレスの確かめより先なこと、使用中のメールアドレスの要求も同じ IP の 1 時間 3 回・1 日 10 回に数えられ、429 の本文が同じで `Retry-After` がなく、窓が変われば 201 に戻ること（`security.md` §3.5・`api.md` §5・§7 F-02）。
- 文書: `.ai/tests/test-plan.md` の TC-077 の行（想定外の `kind` の扱い）と TC-097 の行、`.ai/roadmap.md` §4 のこのチケットの行、`.ai/async.md` §4 J18 の「M1 の実装」を、今の実装に合わせる。

## 直さないところと理由
- J18 を積むことの確かめ（TC-027）と、同時の登録で UNIQUE に負けたときに知らせを積むこと: YGO-141。
- J18 の行の確かめのすべて（TC-028）と再試行が尽きたときの `mail_failed`: YGO-123。
- 鍵の版をまたぐ重複の確かめ: YGO-138（done）。
- `requirements.md` の FR-092・`api.md`・`security.md`・ADR（0080・0087・0088・0101・0102）は、この実装と食い違わないので変えない。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-122 M1 FR-092 使用中のメールアドレスでの登録`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-090・YGO-093・YGO-094・YGO-096 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-083` を含む `testcase` がどれも passed で、`skipped` がない（確認済みと未確認の文面の分かれ・送るときの状態で分かれること・リンクと個人の値を載せないこと・行がない住民と退去した住民に送らないこと・アダプタの失敗で retry・ジョブの data が `{kind, resident_id}` でジョブとログにメールアドレスが出ないこと）。
4. 同じく名前に `TC-097` を含む `testcase` がどれも passed で、`skipped` がない（同じ応答・行を作らない・400 と 409 が先・1 時間 3 回と 1 日 10 回の 429 と窓の変わり目）。
5. 同じく名前に `TC-077` を含む `testcase` がどれも passed（想定外の `kind` は `MailKindNotImplementedError`）。
6. `.ai/async.md` §4 J18 の「M1 の実装」と `.ai/tests/test-plan.md` の TC-077 の行に「YGO-122 が足す」の記述がなく、TC-097 の行があり、`.ai/roadmap.md` §4 のこのチケットの行の TC の列が `TC-083・TC-097` で始まり、前に要るチケットの列がこのチケットの依存の節と同じ。
7. テストの値はどれも偽の値（example.com・`EXAMPLE_KEY_DO_NOT_USE` の接頭辞の鍵・文書用の範囲の IP・架空の住所とニックネーム）。
