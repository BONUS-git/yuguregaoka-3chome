// KeyProvider の組み立て（YGO-085、ADR-0006・ADR-0021・environment.md §3.3・§8.1）。
// 鍵輪の変数は src/config.ts が読み、ここはその値から鍵を作る。手紙の鍵（M2）には触れない。
// 本番の鍵管理で包んだデータ鍵のアダプタ（§8.3）は本番の設計だけで、まだない。
import type { WebConfig, WorkerConfig } from '../../config.js';
import { createFakeKeyring } from './fake.js';
import type { WebKeyProvider, WorkerKeyProvider } from './types.js';

export { FAKE_KEY_PREFIX, KeyringError, createFakeKeyring } from './fake.js';
export type { KeyPurpose, Keyring, WebKeyProvider, WorkerKeyProvider } from './types.js';
export { KEY_PURPOSES } from './types.js';

export type WebKeyConfig = Pick<
  WebConfig,
  'emailKeyring' | 'emailKeyCurrentVersion' | 'emailHmacKeyring' | 'emailHmacKeyCurrentVersion'
>;
export type WorkerKeyConfig = Pick<WorkerConfig, 'emailKeyring' | 'emailKeyCurrentVersion'>;

export function createWebKeyProvider(c: WebKeyConfig): WebKeyProvider {
  return Object.freeze({
    email: createFakeKeyring({
      variable: 'EMAIL_KEYRING',
      purpose: 'email',
      keyring: c.emailKeyring,
      currentVersion: c.emailKeyCurrentVersion,
    }),
    emailHmac: createFakeKeyring({
      variable: 'EMAIL_HMAC_KEYRING',
      purpose: 'email_hmac',
      keyring: c.emailHmacKeyring,
      currentVersion: c.emailHmacKeyCurrentVersion,
    }),
  });
}

export function createWorkerKeyProvider(c: WorkerKeyConfig): WorkerKeyProvider {
  return Object.freeze({
    email: createFakeKeyring({
      variable: 'EMAIL_KEYRING',
      purpose: 'email',
      keyring: c.emailKeyring,
      currentVersion: c.emailKeyCurrentVersion,
    }),
  });
}
