# 0123 — Cookie だけの状態を変える要求の CSRF の検査

- 状態: 採用
- 日付: 2026-12-29

チケット YGO-224 による（G-093 の (b)）。

## 背景

`security.md` §3.5・T-08 は、Cookie だけで認証して状態を変える要求に、`Origin` の検査と独自ヘッダの確認を求めている。トークンの要求は ADR-0116 の D9 で決めて実装済み（TC-095）。Cookie だけの経路には、まだどの検査もない。`__Host-session` は `SameSite=Lax` だが、それだけに頼らず、深い守りとして検査を足す。

## 決定

**状態を変える Cookie だけの要求は、`Origin` が要求の `Host` と同じ起点で、独自ヘッダ `X-Requested-With` があるときだけ通す。共通の onRoute のフックで当てる。**

1. **D1 当てる経路** `[assumed]`: `onRequest` に `requireSession` を持ち、メソッドが `GET`・`HEAD`・`OPTIONS` でない経路。M1 では `PATCH /api/v1/me`・`PUT /api/v1/me/email`・`PUT /api/v1/me/password`・`POST /api/v1/sessions/current/reauthentication`・`DELETE /api/v1/sessions/current`・`DELETE /api/v1/sessions/{id}` の 6 つ。M2 の住所録・手紙の書き込みも `requireSession` を使えば自動で当たる。認証なしの経路（ログインなど）には当てない。
2. **D2 断る条件**: `Authorization` がなく `__Host-session` の Cookie がある要求が、次のどれかに当たるとき。
   - `Origin` がない。
   - `Origin` が要求の `Host` と同じ起点でない（別のホスト・`http`・`null`・`Host` がない・解釈できない値を含む。比べ方は ADR-0116 の D9 と同じ）。
   - `X-Requested-With` がない、または空白だけ（値は問わない）。
   `Authorization` がある要求は D9 に任せる。Cookie もない要求は素通しにし、`requireSession` が 401 を返す。
3. **D3 断る形**: D9 と同じ 401 `unauthenticated`（本文は `SESSION_REQUIRED_BODY`）。DB を引かず、流量の制限に数えず、何も変えない（`last_seen_at` も書かない）。403 は admin の経路だけのものなので使わず、api.md §5 に code は足さない。
4. **D4 置き場**: `src/http/cookie-csrf.ts` の `applyCookieCsrfGuard` を、`buildApp` が経路を登録する前に onRoute に置く。当てる経路の `onRequest` の先頭に足すので、認証・流量の制限より先に動く。
5. **D5 クライアントとの約束**: この経路を Cookie で呼ぶクライアントは `X-Requested-With: XMLHttpRequest` を付ける（ブラウザは `Origin` を自分で付ける）。クライアントの共通の送り手 `src/client/api/http.ts` は、状態を変える要求にこのヘッダを付ける（`WRITE_HEADERS`。TC-093 が確かめる）。この 2 つのヘッダは認証の方式の約束で、api.md §3 の「契約」には含めない（契約の版は上げない）。

## 代わりの案（選ばなかった理由）

- **403 で断る**: 認証の失敗と同じ形のほうが、断った理由を外に出さずに済む。403 は admin のロールの不足のためのもの。
- **経路ごとに検査を書く**: 足し忘れが出る。共通のフックなら、M2 以降の経路も `requireSession` を使えば当たる。
- **`Origin` がなければ通す**: 古いブラウザへの配慮だが、`Origin` のない書き込みを許すと検査の意味が薄れる。

## 影響

- `.ai/security.md` §3.5・T-08、`.ai/api.md` §4・§5・§9、`.ai/gaps.md` G-093、ADR-0116 の D9 の参照を、この決定にそろえる。
- テストは TC-148。トークンの経路（TC-094・TC-095）の `Authorization` つきの要求と期待値は変えない。TC-095 などの補助が Cookie だけの要求に送るヘッダに `Origin`・`X-Requested-With` を足したのは、D1・D2 でその要求が断られるようになったため。
