// API の契約の版（FR-131、ADR-0113 の D1、api.md の冒頭の「契約の版」と §3、YGO-159）。
// 正本は .ai/api.md。契約を変える変更で api.md の版を上げるときは、同じ変更でここの値もそろえる（TC-096 が確かめる）。
// 主版は接頭辞 /api/v1 の v1 と同じ数にする。

/** モジュールが沿う API の契約の版（`主版.副版.修正版`）。 */
export const API_CONTRACT_VERSION = '1.0.0';

/** 経路の接頭辞（主版と同じ数）。 */
export const API_PREFIX = '/api/v1';
