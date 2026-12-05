// M1 の画面が使う経路（api.md §7、ADR-0084 の D5、FR-129、YGO-158）。
export const API_PATHS = {
  /** 候補（F-01）。 */
  candidates: '/api/v1/addresses/candidates',
  /** 入居の一覧（F-19）。 */
  occupancy: '/api/v1/addresses/occupancy',
  /** 登録（F-02）。 */
  registrations: '/api/v1/registrations',
  /** 自分の情報。 */
  me: '/api/v1/me',
} as const;
