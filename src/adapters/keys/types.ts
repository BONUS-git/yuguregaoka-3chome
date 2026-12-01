// KeyProvider（C9、ADR-0006・ADR-0021）の型（YGO-085、environment.md §3.3）。
// 鍵には版があり、いま使う版で暗号化し、記録した版の鍵で復号する（ADR-0021 の鍵の版管理）。

// M1 の経路とジョブが使う鍵の用途。手紙の鍵は M2 で足す。
export const KEY_PURPOSES = ['email', 'email_hmac'] as const;
export type KeyPurpose = (typeof KEY_PURPOSES)[number];

export interface Keyring {
  readonly purpose: KeyPurpose;
  // 暗号化・HMAC の計算に使う版。
  readonly currentVersion: number;
  // 鍵輪にある版（小さい順）。
  readonly versions: readonly number[];
  // 版の 32 バイトの鍵の写し。鍵輪にない版は KeyringError。
  key(version: number): Buffer;
  // いま使う版の鍵の写し。
  currentKey(): Buffer;
}

// web はメールアドレスの暗号化と検索の HMAC の両方を使う。
export interface WebKeyProvider {
  readonly email: Keyring;
  readonly emailHmac: Keyring;
}

// worker は HMAC の鍵を持たない（security.md §6.1。J18 は EMAIL_KEYRING で復号するだけ）。
export interface WorkerKeyProvider {
  readonly email: Keyring;
}
