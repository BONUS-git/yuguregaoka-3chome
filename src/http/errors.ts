// エラーの応答（api.md §5 の形 { error: { code, message, details } }）。
import type { FastifyReply } from 'fastify';

const JSON_TYPE = 'application/json; charset=utf-8';

function errorBody(code: string, message: string): string {
  return JSON.stringify({ error: { code, message, details: {} } });
}

/**
 * 登録で選んだ住所を割り当てられないときの 409 の本文（ADR-0082 の D3）。行のある住所と、
 * 同じ住所の同時の登録で負けた側（TC-006）を分けないため、本文はこの 1 つの定数だけから作る [assumed]。
 */
export const ADDRESS_CONFLICT_BODY = errorBody(
  'conflict',
  'この住所は選べません。候補を取り直して、ほかの住所を選んでください。',
);

/** 409 `conflict` を送る。住所の 409 はどの経路でもこの関数だけを通す。 */
export function sendAddressConflict(reply: FastifyReply): FastifyReply {
  return reply.code(409).header('content-type', JSON_TYPE).header('cache-control', 'no-store').send(ADDRESS_CONFLICT_BODY);
}

/**
 * ログインの失敗の 401 の本文（ADR-0080 の D5）。アドレスがない・パスワードが違う・確認が済んでいない・
 * 退去を受け付けた住民を分けないため、本文はこの 1 つの定数だけから作る。文面は [assumed]。
 */
export const UNAUTHENTICATED_BODY = errorBody(
  'unauthenticated',
  'メールアドレスかパスワードが違うか、メールアドレスの確認が済んでいません。',
);

/** 401 `unauthenticated` を送る。ログインの 401 はこの関数だけを通す。 */
export function sendUnauthenticated(reply: FastifyReply): FastifyReply {
  return reply.code(401).header('content-type', JSON_TYPE).header('cache-control', 'no-store').send(UNAUTHENTICATED_BODY);
}

/**
 * 認証の要る経路の 401 の本文（YGO-115、ADR-0090 の D1）。Cookie がない・形の外・行がない・切れた・無効を分けない。
 * ログインの失敗の UNAUTHENTICATED_BODY とは文面を分ける。文面は [assumed]。
 */
export const SESSION_UNAUTHENTICATED_BODY = errorBody(
  'unauthenticated',
  'ログインが切れています。もう一度ログインしてください。',
);

/** セッションの 401 `unauthenticated` を送る。認証の要る経路の 401 はこの関数だけを通す。 */
export function sendSessionUnauthenticated(reply: FastifyReply): FastifyReply {
  return reply
    .code(401)
    .header('content-type', JSON_TYPE)
    .header('cache-control', 'no-store')
    .send(SESSION_UNAUTHENTICATED_BODY);
}

/** 再認証が要る操作で、直近 10 分以内に再認証していないときの 401 の本文（ADR-0090 の D5）。文面は [assumed]。 */
export const REAUTHENTICATION_REQUIRED_BODY = errorBody(
  'reauthentication_required',
  'この操作の前に、もう一度パスワードを入れてください。',
);

/** 401 `reauthentication_required` を送る。 */
export function sendReauthenticationRequired(reply: FastifyReply): FastifyReply {
  return reply
    .code(401)
    .header('content-type', JSON_TYPE)
    .header('cache-control', 'no-store')
    .send(REAUTHENTICATION_REQUIRED_BODY);
}

/** 再認証のパスワードが違うときの 401 の本文（ADR-0090 の D5）。セッションは残す。文面は [assumed]。 */
export const REAUTHENTICATION_FAILED_BODY = errorBody('reauthentication_failed', 'パスワードが違います。');

/** 401 `reauthentication_failed` を送る。 */
export function sendReauthenticationFailed(reply: FastifyReply): FastifyReply {
  return reply
    .code(401)
    .header('content-type', JSON_TYPE)
    .header('cache-control', 'no-store')
    .send(REAUTHENTICATION_FAILED_BODY);
}

export const VALIDATION_FAILED_BODY = errorBody('validation_failed', '入力の内容が正しくありません。');

/** 400 `validation_failed` を送る。どの項目が違ったかは返さない [assumed]。 */
export function sendValidationFailed(reply: FastifyReply): FastifyReply {
  return reply.code(400).header('content-type', JSON_TYPE).header('cache-control', 'no-store').send(VALIDATION_FAILED_BODY);
}

/**
 * メールの確認のトークンの 400 の本文（ADR-0080 の D6）。違う・期限が切れた・使ったトークンを分けないため、
 * 本文はこの 1 つの定数だけから作る。文面は [assumed]。
 */
export const TOKEN_INVALID_BODY = errorBody(
  'token_invalid',
  'リンクが正しくないか、期限が切れているか、すでに使われています。',
);

/** 400 `token_invalid` を送る。確認のトークンの 400 はこの関数だけを通す。 */
export function sendTokenInvalid(reply: FastifyReply): FastifyReply {
  return reply.code(400).header('content-type', JSON_TYPE).header('cache-control', 'no-store').send(TOKEN_INVALID_BODY);
}

export const INTERNAL_BODY =errorBody('internal', 'サーバーで問題が起きました。');

/** 500 `internal` を送る。スタックトレースや内部の ID は返さない（api.md §5）。 */
export function sendInternal(reply: FastifyReply): FastifyReply {
  return reply.code(500).header('content-type', JSON_TYPE).header('cache-control', 'no-store').send(INTERNAL_BODY);
}
