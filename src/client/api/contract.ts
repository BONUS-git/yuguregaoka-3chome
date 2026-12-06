// API の契約の版（FR-131、ADR-0113 の D1、api.md の冒頭の「契約の版」と §3 の「契約の版」、YGO-159）。
// - 値は `.ai/api.md` の冒頭の `- 契約の版:` の行と同じにする。契約（api.md §4〜§7）を変える変更は、同じ変更で
//   api.md の版を上げ、ここの値をそろえる（TC-096 が確かめる）。
// - 主版は経路の接頭辞 `/api/v<主版>` と同じ。React と DOM を参照しない。

/** 契約の版（`主版.副版.修正版`）。 */
export const API_CONTRACT_VERSION = '1.0.0';

/** 経路の接頭辞（主版と同じ `v1`）。 */
export const API_PREFIX = '/api/v1';
