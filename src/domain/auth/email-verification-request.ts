// FR-091・FR-092 確認のメールの送り直し（YGO-120、ADR-0080 の D4・ADR-0087 の D2、api.md §7 F-02、async.md §4 J18）。
// - 送るのは、確認が済まず（email_verified_at が NULL）、登録から 24 時間を過ぎていない（credentials.created_at + 24h > now）
//   登録だけ。期限はジョブと確認の完了と同じく expires_at > now で通す（ちょうど 24 時間は切れている）。
// - 新しい行の expires_at は credentials.created_at + 24 時間で、登録の行と同じ時刻（送り直しても延びない）。
// - アドレスがない・確認済み・期限切れ・退去を受け付けた住民は、何も書かず同じ結果（経路は同じ 202）。
// 手順は mail-token-request.ts。
import { type MailTokenRequestDeps, type MailTokenRequestResult, requestMailToken } from './mail-token-request.js';
import { EMAIL_VERIFICATION_TTL_MS } from './tokens.js';

export async function requestEmailVerification(
  deps: MailTokenRequestDeps,
  email: string,
): Promise<MailTokenRequestResult> {
  return requestMailToken(
    deps,
    {
      purpose: 'email_verification',
      // created_at + 24h > now を、時計の値から引いた境目（now - 24h）との比べにする。
      condition: (bind, now) =>
        `c.email_verified_at IS NULL AND c.created_at > ${bind(new Date(now.getTime() - EMAIL_VERIFICATION_TTL_MS))}`,
      expiresAt: (_now, createdAt) => new Date(createdAt.getTime() + EMAIL_VERIFICATION_TTL_MS),
    },
    email,
  );
}
