// M1 の画面が呼ぶ API の経路（api.md §7 F-01・F-02・F-19、ADR-0084 の D5、FR-129）。
// 経路を書くのはこのモジュールだけにし、画面の部品はここの関数を通して呼ぶ。

export const API_PATHS = {
  /** 住所の候補（F-01）。 */
  candidates: '/api/v1/addresses/candidates',
  /** 入居の一覧（F-19）。 */
  occupancy: '/api/v1/addresses/occupancy',
  /** 登録（F-02）。 */
  registrations: '/api/v1/registrations',
  /** 本人のプロフィール。 */
  me: '/api/v1/me',
} as const;
