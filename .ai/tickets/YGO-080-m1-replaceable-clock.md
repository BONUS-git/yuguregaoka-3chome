# YGO-080 M1 の差し替えられる時計
状態: done
M: M1

## 目的
目標の受け入れ条件 1（今の M の TC のテストがすべて `scripts/check.sh` で通り、CI が緑）を進める。
`roadmap.md` §4 の M0 の行の「時刻を外から差し替えられる時計」のうち、M1 の TC が使う部分を作る。YGO-074 で切った M0 の部品のチケットの 1 枚。
時計そのものは部品の TC-069 で確かめる。時計を使う M1 の TC: TC-016（時計を進めて、期限切れの確認が済まない登録を消す）・TC-017（J14 を差し替えた時計で動かす）は YGO-092 が書く。

## 依存
- 前に要るチケット: YGO-103（`.ai/roadmap.md` §4 の表の列と同じ）
- YGO-062（M1 のテストの土台）と YGO-078（`package.json` とロックファイル）の両方が `状態: done` であること。
- YGO-103 のあとに並べる。依存の順: YGO-062 → YGO-075 と YGO-078（並んで進む）→ YGO-076 → YGO-103 → **YGO-080（このチケット）**。YGO-103 が `状態: done` であること。
- 部品どうしの順: YGO-080・YGO-082・YGO-086 → YGO-081・YGO-083・YGO-085 → YGO-084。このチケットは先頭の組で、ほかの部品のチケットを待たない。YGO-084 がこのチケットを待つ。

## 範囲
- 時計（`src/clock.ts`）`[assumed]`: 今の時刻を返す口 `Clock { now(): Date }`。本物の時計 `systemClock` は実時間を返す。偽の時計 `FakeClock` は決まった時刻を返し、`advance(ms)` と `set(t)` で動かせる。負の量・NaN・Infinity・正しくない時刻は `RangeError` で断る。`now()` は呼ぶたびに新しい `Date` を返す。JST の日付を出す `jstDateOf` は +9 時間で固定し、動かす機械のタイムゾーンに依らない（`environment.md` §3.3）。
- web の経路は `buildApp({ clock })`（`src/app.ts`）で時計を受け取り、`request.server.clock.now()` で時刻を読む。省くと `systemClock`。worker のジョブのハンドラは `JobDeps { clock }`（`src/job.ts`）で受け取る。モジュールの全体の状態にしない `[assumed]`。
- テスト `test/test_TC_069_clock.test.ts`（部品の TC-069、`.ai/tests/test-plan.md`）。6 件で、DB もネットワークも使わない。時計を使う FR の TC（TC-016・TC-017）の番号は付けない。

## 直さないところと理由
- `CLOCK_OFFSET`（開発で時刻をずらす変数、`environment.md` §3.2・§8.1）: M1 の TC が使わないため、時計はこの値でずらさない（`src/config.ts` が `clockOffsetSeconds` として読むだけ）。時計に効かせるのは、使う TC のチケットを切るときに扱う。
- DB の側で時刻を比べるところ（`.ai/db.md` §2 と `.ai/async.md` §4 J14 の `now()`）を時計の値で比べるかどうかと、その文書の直し: このチケットでは決めない。TC-016・TC-017 を作る FR のチケット（YGO-092）が、その TC の時刻の扱いとあわせて決め、同じ変更で `db.md`・`async.md` を直す。このチケットが作るのは時計とその差し替え方だけ。
- ジョブのキュー・worker の実行・ほかの依存（DB・メール・鍵）: YGO-081・YGO-084・YGO-085。`JobDeps` に足すのは YGO-084。
- J14 のハンドラの中身: YGO-092。
- 新しい OQ・要回答・ADR は 0 件。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-080 M1 の差し替えられる時計`・`状態: done`・`M: M1`。
2. YGO-062・YGO-078・YGO-103 のチケットの 2 行目が `状態: done`。
3. `sh scripts/prepare.sh` のあと `sh scripts/check.sh` がネットワークなしで `check: ok` で終わる。
4. 実時間を返す時計と、決まった時刻を返し進められる時計があり、経路とジョブが時計を引数で受け取る形になっている。
5. 時計のコード（`src/clock.ts`・`src/job.ts`・`src/app.ts`）に `CLOCK_OFFSET` と `process.env` がない（設定の読み込み `src/config.ts` が値を読むのは YGO-082 の範囲で、時計はその値を使わない）。
6. `test-results/junit.xml` に名前が `TC-069` で始まる testcase が 6 件あり、どれも skipped・failure・error がない。名前に `TC-016` か `TC-017` を持つ testcase がない。
