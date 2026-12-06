# YGO-081 M1 の jobs のキューに積むこと
状態: done
M: M1

## 目的
目標の受け入れ条件 1（今の M の TC のテストがすべて `scripts/check.sh` で通り、CI が緑）を進める。
`roadmap.md` §4 の M0 の行の「PostgreSQL と pg-boss 相当のキュー」のうち、M1 の TC が使う「ジョブを積む口」を作る。YGO-074 で切った M0 の部品のチケットの 1 枚。
pg-boss を依存に足すこと（道具の追加）は YGO-086 に分けた（道具の追加と機能の実装を 1 枚に入れないため）。
使う M1 の TC: TC-017（J14）・TC-019（登録の受け付けで J18 が積まれる）。

## 依存
- 前に要るチケット: YGO-086（`.ai/roadmap.md` §4 の表の列と同じ）
- YGO-062（M1 のテストの土台）と YGO-078（`package.json` とロックファイル）の両方が `状態: done` であること。
- YGO-103 のあとに並べる。依存の順: YGO-062 → YGO-075 と YGO-078（並んで進む）→ YGO-076 → YGO-103 → **YGO-081（このチケット）**。YGO-103 が `状態: done` であること（使い捨ての PostgreSQL とマイグレーションの当て方を前提にする）。
- 部品どうしの順: YGO-080・YGO-082・YGO-086 → YGO-081・YGO-083・YGO-085 → YGO-084。このチケットは YGO-086（pg-boss の依存）の `状態: done` を待つ。YGO-084 がこのチケットを待つ。

## 範囲
- ジョブを積む口（`src/jobs/` など）`[assumed]`: ジョブの名前（J14 `retention.purge`・J18 `mail.send`）と中身を受け取り、呼び出し側のトランザクションの中で積む（登録の行とジョブが同じトランザクションで入る、`async.md` §1）。キューは YGO-086 で足した pg-boss を使う。
- テストの準備で、使い捨ての DB にキューの表を用意する（YGO-076 のひな型の DB の流れに乗せる）`[assumed]`。
- この部品は、テスト項目書に足した部品の TC-071 で確かめる。登録や J14 の流れの中で積まれることは、使う FR のチケット（YGO-092・YGO-094）の TC-017・TC-019 で確かめ、TC-071 のテストにその番号を付けない。

## 直さないところと理由
- pg-boss を依存とロックファイルに足すこと: YGO-086。
- 積んだジョブを取ってハンドラを動かすこと: YGO-084。
- J14・J18 のハンドラの中身: YGO-092（J14）・YGO-096（J18）。
- M1 より後のジョブと cron（J0〜J8・J15〜J17）: 使う M のチケット。
- 新しい OQ・要回答・ADR は 0 件。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-081 M1 の jobs のキューに積むこと`・`状態: done`・`M: M1`。
2. YGO-062・YGO-078・YGO-103・YGO-086 のチケットの 2 行目が `状態: done`。
3. `sh scripts/prepare.sh` のあと `sh scripts/check.sh` がネットワークなしで `check: ok` で終わる。
4. ジョブを積む口が、呼び出し側のトランザクション（DB の接続）を受け取って、その中で積む。
5. この変更で `package.json` の依存と `package-lock.json` が変わっていない（依存を足すのは YGO-086）。
6. `test-results/junit.xml` に TC-071 の testcase があり、failure も skipped もない。

## 確かめた事実
- 目標の履歴で YGO-081 の変更とされた f4dc4f94 の差分は `migrations/0001_addresses_tenancies.sql`・TC-005 のテスト・YGO-103 のチケットなどで、中身は YGO-103 だった。積む口はこの変更で作った。
- YGO-062・YGO-078・YGO-103・YGO-086 のチケットの 2 行目はどれも `状態: done`。
- 積む口は `src/jobs/enqueue.ts`、キューの定義は `src/jobs/queues.ts`、ひな型の DB に入れる段は `scripts/queue-install.mjs`（`scripts/check.sh` の 5 の段から動く）。
- `test/test_TC_071_jobs_enqueue.test.ts` の 6 つのテスト（名前の頭はどれも `TC-071`）が `sh scripts/check.sh` で通り（`check: ok`）、`test-results/junit.xml` の TC-071 の testcase 6 つに failure も skipped もない。TC-066・TC-067 のシェルのテストも通る。
- `package.json` と `package-lock.json` に差分はない。
- pg-boss 10.1.6 の形（`node_modules/pg-boss/src/` を読んで確かめた）: `send` の options の `db.executeSql` で、その呼び出しの INSERT を渡した接続の中で動かせる。`send` の前に `start()` は要らない。ない名前のキューへの `send` は例外にならず `null` を返す。`createQueue` の `policy: 'stately'` は `(name, state, singleton_key)` の部分一意索引で `created`・`retry`・`active` の状態ごとに 1 つまでにし、重なった INSERT は `ON CONFLICT DO NOTHING` で `null` を返す。スキーマの既定は `pgboss`、表は `pgboss.job`（`singleton_key`・`retry_limit`・`retry_delay`・`retry_backoff`・`expire_in` など）と `pgboss.queue`（`name`・`policy` など）。コンストラクタは `host`・`port`・`user`・`database`・`connectionString`・`supervise`・`schedule`・`migrate` を受け、`stop({ graceful })` で閉じる。
