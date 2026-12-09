// API の契約の版（FR-131、ADR-0113 の D1、api.md §3 の「契約の版」）。
// - 値は api.md の「契約の版」の行と同じにする。契約を変える変更は、同じ変更で api.md とここの両方を上げる。
// - 経路の接頭辞は版の主版から作る（`/api/v<主版>`）。

/** 契約の版（`<主版>.<副版>`）。 */
export const API_CONTRACT_VERSION = '1.0';

/** 契約の主版。 */
export const API_MAJOR_VERSION = API_CONTRACT_VERSION.slice(0, API_CONTRACT_VERSION.indexOf('.'));

/** 経路の接頭辞（`/api/v<主版>`）。 */
export const API_PREFIX = `/api/v${API_MAJOR_VERSION}`;
