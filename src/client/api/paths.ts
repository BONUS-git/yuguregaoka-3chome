// M1 の画面が呼ぶ API の経路（api.md §7 F-01・F-02・F-19、ADR-0084 の D5、FR-129）。
// 経路を書くのはこのモジュールだけにし、画面の部品はここの関数を通して呼ぶ。
// 接頭辞は契約の版の主版から作る（contract.ts、FR-131）。
import { API_PREFIX } from './contract.js';

export const API_PATHS = {
  /** 住所の候補（F-01）。 */
  candidates: `${API_PREFIX}/addresses/candidates`,
  /** 入居の一覧（F-19）。 */
  occupancy: `${API_PREFIX}/addresses/occupancy`,
  /** 登録（F-02）。 */
  registrations: `${API_PREFIX}/registrations`,
  /** 本人のプロフィール。 */
  me: `${API_PREFIX}/me`,
} as const;
