// 流量の制限の規則（YGO-093、ADR-0088 の D2・security.md §3.5 の規則の表）。値と対象の経路はここだけで定義する。
// 経路のキーは security.md §3.5 の表の経路の文字列そのもの（`<メソッド> <パス>`）と、表にない経路の既定の 'default'。
// 経路につなぐのは使う FR のチケット（YGO-094 ほか）。`GET /api/v1/address-book` は検索語 `?q=` があるときだけ
// このキーで呼び、ないときは 'default' で呼ぶ（呼ぶ側が決める）。

// 数える主体。resident_or_ip は既定の規則だけ: 住民 ID を渡せば住民ごと、なければ IP ごと（認証の要る経路は住民）。
export type RateLimitSubject = 'ip' | 'email' | 'resident' | 'resident_or_ip';

export interface RateLimitRule {
  // HMAC の入力の頭に付ける規則の名前（ADR-0088 の D3）。規則ごとに違う。
  readonly name: string;
  readonly subject: RateLimitSubject;
  // 窓の中で通す回数。count がこれを超えたら 429。
  readonly limit: number;
  // 固定の窓の幅（秒）。
  readonly windowSeconds: number;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function rule(name: string, subject: RateLimitSubject, limit: number, windowSeconds: number): RateLimitRule {
  return Object.freeze({ name, subject, limit, windowSeconds });
}

export const RATE_LIMIT_RULES = Object.freeze({
  registrationIpHour: rule('registration_ip_hour', 'ip', 3, HOUR),
  registrationIpDay: rule('registration_ip_day', 'ip', 10, DAY),
  sessionsEmail: rule('sessions_email', 'email', 10, 15 * MINUTE),
  sessionsIp: rule('sessions_ip', 'ip', 50, 15 * MINUTE),
  reauthenticationResident: rule('reauthentication_resident', 'resident', 10, 15 * MINUTE),
  emailVerificationsIp: rule('email_verifications_ip', 'ip', 20, HOUR),
  emailVerificationRequestsEmail: rule('email_verification_requests_email', 'email', 3, HOUR),
  emailVerificationRequestsIp: rule('email_verification_requests_ip', 'ip', 10, HOUR),
  passwordResetRequestsEmail: rule('password_reset_requests_email', 'email', 3, HOUR),
  passwordResetRequestsIp: rule('password_reset_requests_ip', 'ip', 10, HOUR),
  passwordResetsIp: rule('password_resets_ip', 'ip', 20, HOUR),
  meEmailResident: rule('me_email_resident', 'resident', 3, HOUR),
  // 入居の一覧と候補は 1 つの規則を共有し、合わせて数える。
  addressesIp: rule('addresses_ip', 'ip', 60, 10 * MINUTE),
  reportsResident: rule('reports_resident', 'resident', 10, HOUR),
  blocksResident: rule('blocks_resident', 'resident', 20, HOUR),
  profilesResident: rule('profiles_resident', 'resident', 60, HOUR),
  addressBookSearchResident: rule('address_book_search_resident', 'resident', 60, HOUR),
  // 表にない /api/v1/* の経路をすべて合わせて数える。
  default: rule('default', 'resident_or_ip', 300, 5 * MINUTE),
});

const R = RATE_LIMIT_RULES;

// 経路 → その要求に当たる規則（すべて数える。どれか 1 つでも超えたら 429。ADR-0088 の D1）。
export const RATE_LIMIT_ROUTES: Readonly<Record<string, readonly RateLimitRule[]>> = Object.freeze({
  'POST /api/v1/registrations': Object.freeze([R.registrationIpHour, R.registrationIpDay]),
  'POST /api/v1/sessions': Object.freeze([R.sessionsEmail, R.sessionsIp]),
  // トークンの発行はログインと同じ規則のオブジェクト（同じ名前 → 同じ HMAC の key）で、同じ窓に合わせて数える（ADR-0116 の D11）。
  'POST /api/v1/session-tokens': Object.freeze([R.sessionsEmail, R.sessionsIp]),
  'POST /api/v1/sessions/current/reauthentication': Object.freeze([R.reauthenticationResident]),
  'POST /api/v1/email-verifications': Object.freeze([R.emailVerificationsIp]),
  'POST /api/v1/email-verification-requests': Object.freeze([
    R.emailVerificationRequestsEmail,
    R.emailVerificationRequestsIp,
  ]),
  'POST /api/v1/password-reset-requests': Object.freeze([R.passwordResetRequestsEmail, R.passwordResetRequestsIp]),
  'POST /api/v1/password-resets': Object.freeze([R.passwordResetsIp]),
  'PUT /api/v1/me/email': Object.freeze([R.meEmailResident]),
  'GET /api/v1/addresses/occupancy': Object.freeze([R.addressesIp]),
  'GET /api/v1/addresses/candidates': Object.freeze([R.addressesIp]),
  'POST /api/v1/reports': Object.freeze([R.reportsResident]),
  'POST /api/v1/blocks': Object.freeze([R.blocksResident]),
  'GET /api/v1/profiles/{address}': Object.freeze([R.profilesResident]),
  'GET /api/v1/address-book': Object.freeze([R.addressBookSearchResident]),
  default: Object.freeze([R.default]),
});
