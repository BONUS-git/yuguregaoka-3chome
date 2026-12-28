# YGO-092 M1 FR-010 期限切れの確認が済まない登録の扱い
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。YGO-071 の範囲の 3（FR-010 の期限切れの確認が済まない登録の扱い）。
確認が済まないまま 24 時間を過ぎた登録（ADR-0087）を、登録の経路（D5）と J14 の両方で消し、住所を候補に戻す。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-077（6 表のチケット。期限切れの登録の 6 表の行を消す）
  - YGO-080（差し替えられる時計）・YGO-081（`jobs` のキューに積む口）・YGO-084（worker のジョブの実行）
  - YGO-090（登録の経路）
- 待つもの:
  - YGO-062（テストの土台）。どのチケットも待つので、前に要るチケットの箇条に書かない（`.ai/roadmap.md` §4 の表の下の文）。
  - YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。CI が緑になるのはそのあと。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 範囲
- 期限切れの確認が済まない登録を消す関数を 1 つ作り、登録の経路（割り当ての前、同じトランザクション）と J14 `retention.purge` の両方から呼ぶ。TC-016 と TC-017 は同じ関数を確かめるので 1 枚にまとめる `[assumed]`（FR は FR-010 の 1 つ）。
- 消すときは `erasure_log` に書かない。確認が済んだ登録と 24 時間の中の登録は残す。
- DB の側で時刻を比べるところ（`.ai/db.md` §2・`.ai/async.md` §4 J14 の `now()`）を時計の値で比べるかどうかを、TC-016・TC-017 の時刻の扱いとあわせて決め、同じ変更で `db.md`・`async.md` を直す（YGO-080 は決めない）。
- TC-016（時計の差し替え）・TC-017（J14）のテスト。

## 直さないところ
- J14 の保持期間による削除のうち、確認が済まない登録のほか（手紙・掲示板の投稿など）: その表を作る M のチケット。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-092 M1 FR-010 期限切れの確認が済まない登録の扱い`・`状態: done`・`M: M1`。
2. TC-016・TC-017 のテストがあり、`sh scripts/check.sh` が通る（JUnit XML に `skipped` がない）。
3. `db.md`・`async.md` の時刻の比べ方が、テストの時刻の扱いと食い違わない。
4. どのテストもネットワークなしで動く。

## 決めたこと・作ったもの
- 時刻の比べ方: DB の `now()` を使わず、時計の値を SQL の引数で渡す（ADR-0112、`db.md` §1 の 8・§2、`async.md` §1 の 8・§4 J14）。期限は `created_at < 時計の時刻 − 24 時間` で、ちょうど 24 時間の登録はまだ住所を押さえる `[assumed]`。
- 消す関数 `src/domain/registrations/expired.ts` の `purgeExpiredUnverifiedRegistrations`: 呼び出し側のトランザクションの中で `credentials` の行を `FOR UPDATE` でロックし、`auth_tokens` → `tenancies` → `addresses` → `credentials` → `residents` の順に消す。`erasure_log` に書かない。`resident_interests`（M5）は `gaps.md` G-089。
- 登録の経路（`src/domain/registrations/register.ts`）は `BEGIN` の直後、住所の `INSERT` の前に、要求の住所かメールアドレスの HMAC で呼ぶ（ADR-0087 の D5）。
- J14 のハンドラ `src/jobs/handlers/retention-purge.ts`（`M1_HANDLERS`）: 時刻を始めに 1 回読み、1,000 件ずつ引いて登録ごとに 1 つのトランザクションで消す。`rate_limit_buckets` と期限切れの `auth_tokens` は YGO-125。
- テスト: `test/test_TC_016_expired_registration_reregister.test.ts`（3 件）・`test/test_TC_017_retention_purge_expired_registrations.test.ts`（3 件）。occupancy の `occupied: false` は TC-058（YGO-117）が確かめるので、TC-017 は `addresses` の行がなくなり候補に戻ることまでを確かめる（`test-plan.md` の TC-017 の行）。
- `migrations/0002` の「YGO-092 が決める」の注記は、当てたマイグレーションを書き換えないため残す `[assumed]`。
