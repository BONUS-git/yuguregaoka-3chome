// FR-092 パスワードの再設定の依頼（YGO-120、ADR-0080 の D2・D4・D7、api.md §7 F-02、async.md §4 J18）。
// - 送るのは、確認が済んだ（email_verified_at あり）住民だけ。確認が済まない登録・アドレスがない・退去を受け付けた住民は、
//   何も書かず同じ結果（経路は同じ 202）。
// - 新しい行の expires_at は発行（now）から 30 分（ADR-0080 の D2）。前の使っていない再設定のトークンは消す [assumed]（async.md §4 J18 の冪等性）。
// - 再設定の完了（POST /api/v1/password-resets）は YGO-121。
// 手順は mail-token-request.ts。
import { type MailTokenRequestDeps, type MailTokenRequestResult, requestMailToken } from './mail-token-request.js';
import { PASSWORD_RESET_TTL_MS } from './tokens.js';

export async function requestPasswordReset(deps: MailTokenRequestDeps, email: string): Promise<MailTokenRequestResult> {
  return requestMailToken(
    deps,
    {
      purpose: 'password_reset',
      condition: () => 'c.email_verified_at IS NOT NULL',
      expiresAt: (now) => new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
    },
    email,
  );
}
