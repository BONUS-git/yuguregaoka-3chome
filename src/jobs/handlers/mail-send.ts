// J18 `mail.send`（async.md §4 J18、YGO-096・YGO-120・YGO-124）。M1 で扱う種類は、リンクのメールの `email_verification`
// （登録と送り直しの確認）・`password_reset`（再設定）・`email_change`（メールアドレスの変更の確認。宛先は
// auth_tokens.new_email_encrypted）と、前のアドレスへの知らせの `email_change_notice`（宛先は auth_tokens.old_email_encrypted、
// リンクと新しいアドレスを載せない）。`registration_attempt_notice` は YGO-122 が足す。足すまでは MailKindNotImplementedError で
// 失敗にし、送らず、列も変えない [assumed]。
// - 時刻はジョブの始めに時計から 1 回だけ読む（ADR-0112）。
// - トランザクションは張らず、問い合わせを 1 本ずつ投げる [assumed]。送るあいだに行を握らない。途中で行が消えれば
//   最後の UPDATE が 0 行になるだけ。
// - 送るのが失敗すれば投げる。runner がジョブを fail にして再試行し（async.md §5）、mail_token_* は残る。
//   再試行が尽きたときの `mail_failed` のログの行は YGO-123 が足す。
// - 宛先・トークン・本文は、ログにも例外のメッセージにも書かない（security.md §2.5）。
import type { JobDeps, JobHandler } from '../../job.js';
import { decryptEmail } from '../../domain/auth/email.js';
import { decryptNewEmail } from '../../domain/auth/email-change.js';
import { decryptMailToken } from '../../domain/auth/tokens.js';
import { decryptOldEmail } from '../../domain/auth/verify-email.js';
import type { MailMessage } from '../../adapters/mail/index.js';
import type { JobPayloads } from '../runner.js';

/** 確認のリンクの画面のパス [assumed]。トークンはフラグメントに置く（async.md §4 J18 の本文）。 */
export const VERIFY_EMAIL_PATH = '/verify-email';

export const VERIFICATION_SUBJECT = '夕暮ヶ丘三丁目 メールアドレスの確認';

/** 再設定のリンクの画面のパス [assumed]。トークンはフラグメントに置く（async.md §4 J18 の本文）。 */
export const RESET_PASSWORD_PATH = '/reset-password';

export const RESET_SUBJECT = '夕暮ヶ丘三丁目 パスワードの再設定';

/** M1 でまだ送らない種類。メッセージは種類の名前だけ。 */
export class MailKindNotImplementedError extends Error {
  constructor(kind: string) {
    super(`mail.send の kind ${kind} はまだない`);
    this.name = 'MailKindNotImplementedError';
  }
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const pad = (n: number): string => String(n).padStart(2, '0');

/** `YYYY-MM-DD HH:mm（JST）`。機械のタイムゾーンに依らない。 */
export function formatJst(d: Date): string {
  const j = new Date(d.getTime() + JST_OFFSET_MS);
  return (
    `${j.getUTCFullYear()}-${pad(j.getUTCMonth() + 1)}-${pad(j.getUTCDate())} ` +
    `${pad(j.getUTCHours())}:${pad(j.getUTCMinutes())}（JST）`
  );
}

/** 確認のメールの文面。住所・ニックネーム・年齢・誕生日は載せない。 */
export function verificationMessage(input: { to: string; token: string; expiresAt: Date; publicBaseUrl: string }): MailMessage {
  const base = input.publicBaseUrl.replace(/\/+$/, '');
  const link = `${base}${VERIFY_EMAIL_PATH}#token=${input.token}`;
  const text = [
    '夕暮ヶ丘三丁目への登録の要求を受け付けました。',
    '次のリンクを開くと、メールアドレスの確認が済み、登録が終わります。',
    '',
    link,
    '',
    `リンクの期限: ${formatJst(input.expiresAt)}`,
    '期限までに確認しないと、登録は消えます。',
    '心当たりがなければ、このメールは何もせずに捨ててください。',
  ].join('\n');
  return { to: input.to, subject: VERIFICATION_SUBJECT, text };
}

/** 再設定のメールの文面。住所・ニックネーム・年齢・誕生日は載せない [assumed]。 */
export function resetMessage(input: { to: string; token: string; expiresAt: Date; publicBaseUrl: string }): MailMessage {
  const base = input.publicBaseUrl.replace(/\/+$/, '');
  const link = `${base}${RESET_PASSWORD_PATH}#token=${input.token}`;
  const text = [
    '夕暮ヶ丘三丁目のパスワードの再設定の依頼を受け付けました。',
    '次のリンクを開き、新しいパスワードを決めてください。',
    '',
    link,
    '',
    `リンクの期限: ${formatJst(input.expiresAt)}`,
    'リンクは 1 回だけ使えます。',
    '心当たりがなければ、このメールは何もせずに捨ててください。パスワードは変わりません。',
  ].join('\n');
  return { to: input.to, subject: RESET_SUBJECT, text };
}

export const EMAIL_CHANGE_SUBJECT = '夕暮ヶ丘三丁目 メールアドレスの変更の確認';

/**
 * メールアドレスの変更の確認のメールの文面（新しいアドレスへ）。リンクは登録の確認と同じ画面（/verify-email）[assumed]。
 * 住所・ニックネーム・年齢・誕生日は載せない。
 */
export function emailChangeMessage(input: { to: string; token: string; expiresAt: Date; publicBaseUrl: string }): MailMessage {
  const base = input.publicBaseUrl.replace(/\/+$/, '');
  const link = `${base}${VERIFY_EMAIL_PATH}#token=${input.token}`;
  const text = [
    '夕暮ヶ丘三丁目のメールアドレスを、このアドレスに変える要求を受け付けました。',
    '次のリンクを開くと、メールアドレスの変更が済みます。開くまでは、前のメールアドレスのままです。',
    '',
    link,
    '',
    `リンクの期限: ${formatJst(input.expiresAt)}`,
    'リンクは 1 回だけ使えます。',
    '心当たりがなければ、このメールは何もせずに捨ててください。メールアドレスは変わりません。',
  ].join('\n');
  return { to: input.to, subject: EMAIL_CHANGE_SUBJECT, text };
}

export const EMAIL_CHANGE_NOTICE_SUBJECT = '夕暮ヶ丘三丁目 メールアドレスが変わりました';

/**
 * 前のアドレスへの知らせの文面（async.md §4 J18）。変わったことと変わった日時（used_at を JST で）だけで、
 * リンクも新しいアドレスも載せない [assumed]。住所・ニックネーム・年齢・誕生日も載せない。
 */
export function emailChangeNoticeMessage(input: { to: string; changedAt: Date }): MailMessage {
  const text = [
    '夕暮ヶ丘三丁目に登録しているメールアドレスが変わりました。',
    `変わった日時: ${formatJst(input.changedAt)}`,
    'これからのお知らせは、新しいメールアドレスに届きます。このアドレスには、もう届きません。',
  ].join('\n');
  return { to: input.to, subject: EMAIL_CHANGE_NOTICE_SUBJECT, text };
}

type LinkKind = 'email_verification' | 'password_reset' | 'email_change';

const MESSAGE_OF: Readonly<Record<LinkKind, typeof verificationMessage>> = Object.freeze({
  email_verification: verificationMessage,
  password_reset: resetMessage,
  email_change: emailChangeMessage,
});

function isLinkKind(kind: string): kind is LinkKind {
  return Object.hasOwn(MESSAGE_OF, kind);
}

type Row = {
  resident_id: string;
  purpose: string;
  expires_at: Date;
  used_at: Date | null;
  mail_token_encrypted: Buffer | null;
  mail_token_key_version: number | null;
  new_email_encrypted: Buffer | null;
  new_email_key_version: number | null;
  email_encrypted: Buffer;
  email_key_version: number;
};

async function clearMailToken(deps: JobDeps, id: string): Promise<void> {
  await deps.db.query(
    'UPDATE auth_tokens SET mail_token_encrypted = NULL, mail_token_key_version = NULL WHERE id = $1',
    [id],
  );
}

/** リンクのメールの宛先。email_change は確かめる前の新しいアドレス、ほかは登録のアドレス。 */
function linkRecipient(kind: LinkKind, row: Row, id: string, deps: JobDeps): string {
  if (kind === 'email_change') {
    if (row.new_email_encrypted === null || row.new_email_key_version === null) {
      // CHECK（auth_tokens_new_email_check）で起きない。値は書かない。
      throw new Error(`auth_tokens ${id} の new_email_* がない`);
    }
    return decryptNewEmail(row.new_email_encrypted, row.new_email_key_version, row.resident_id, deps.keys.email);
  }
  return decryptEmail(row.email_encrypted, row.email_key_version, row.resident_id, deps.keys.email);
}

async function sendLinkMail(kind: LinkKind, id: string, deps: JobDeps): Promise<void> {
  const now = deps.clock.now();

  // 手順 1: 行と宛先を引く。送る値がなければ（送った・消えた）、何もせずに成功で終わる。
  const r = await deps.db.query<Row>(
    `SELECT t.resident_id, t.purpose, t.expires_at, t.used_at, t.mail_token_encrypted, t.mail_token_key_version,
            t.new_email_encrypted, t.new_email_key_version, c.email_encrypted, c.email_key_version
     FROM auth_tokens t JOIN credentials c ON c.resident_id = t.resident_id
     WHERE t.id = $1`,
    [id],
  );
  const row = r.rows[0];
  if (row === undefined || row.mail_token_encrypted === null || row.mail_token_key_version === null) return;

  // 手順 2: 使った・期限を過ぎた・種類が違うトークンには送らず、列を NULL にする。
  if (row.used_at !== null || row.expires_at.getTime() <= now.getTime() || row.purpose !== kind) {
    await clearMailToken(deps, id);
    return;
  }

  // 手順 3: worker のメモリの中だけで平文にして送る。
  const to = linkRecipient(kind, row, id, deps);
  const token = decryptMailToken(row.mail_token_encrypted, row.mail_token_key_version, id, deps.keys.email);
  await deps.mail.send(MESSAGE_OF[kind]({ to, token, expiresAt: row.expires_at, publicBaseUrl: deps.publicBaseUrl }));

  // 手順 4: 送ったトークンの暗号文を DB に残さない。
  await clearMailToken(deps, id);
}

type NoticeRow = {
  used_at: Date | null;
  old_email_encrypted: Buffer | null;
  old_email_key_version: number | null;
};

/** `email_change_notice`: 期限は見ない（確認が通ったあとの知らせ、async.md §4 J18 の手順 2）。 */
async function sendEmailChangeNotice(id: string, deps: JobDeps): Promise<void> {
  // 手順 1: 前のアドレスがなければ（送った・行が消えた）、何もせずに成功で終わる。
  const r = await deps.db.query<NoticeRow>(
    'SELECT used_at, old_email_encrypted, old_email_key_version FROM auth_tokens WHERE id = $1',
    [id],
  );
  const row = r.rows[0];
  if (row === undefined || row.old_email_encrypted === null || row.old_email_key_version === null || row.used_at === null) {
    return;
  }
  // 手順 3: worker のメモリの中だけで平文にして送る。
  const to = decryptOldEmail(row.old_email_encrypted, row.old_email_key_version, id, deps.keys.email);
  await deps.mail.send(emailChangeNoticeMessage({ to, changedAt: row.used_at }));
  // 手順 4: 前のアドレスの暗号文を DB に残さない。
  await deps.db.query('UPDATE auth_tokens SET old_email_encrypted = NULL, old_email_key_version = NULL WHERE id = $1', [id]);
}

export const mailSend: JobHandler<JobPayloads['mail.send']> = async (payload, deps) => {
  const kind = payload.kind;
  if (!('auth_token_id' in payload)) {
    throw new MailKindNotImplementedError(kind);
  }
  if (kind === 'email_change_notice') {
    await sendEmailChangeNotice(payload.auth_token_id, deps);
    return;
  }
  if (!isLinkKind(kind)) {
    throw new MailKindNotImplementedError(kind);
  }
  await sendLinkMail(kind, payload.auth_token_id, deps);
};
