// 候補と入居の一覧の応答の読み方（FR-114・FR-115・FR-129、ADR-0084 の D5・D10、YGO-158）。
// 形を確かめて読み、余分な項目は読まない。

/** 入居の一覧の 1 軒（素の形）。 */
export interface OccupancyHouse {
  readonly address: string;
  readonly occupied: boolean;
}

/** candidates の応答から住所だけを読む（重複・空の文字列は除く）。全体の形が違えば null。 */
export function readCandidates(body: unknown): string[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const list = (body as { candidates?: unknown }).candidates;
  if (!Array.isArray(list)) return null;
  const out: string[] = [];
  for (const c of list as unknown[]) {
    if (typeof c !== 'object' || c === null) continue;
    const address = (c as { address?: unknown }).address;
    if (typeof address !== 'string' || address.length === 0 || out.includes(address)) continue;
    out.push(address);
  }
  return out;
}

/** occupancy の応答から形の合う家だけを読む。全体の形が違えば null。 */
export function readOccupancy(body: unknown): OccupancyHouse[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const houses = (body as { houses?: unknown }).houses;
  if (!Array.isArray(houses)) return null;
  const out: OccupancyHouse[] = [];
  for (const h of houses as unknown[]) {
    if (typeof h !== 'object' || h === null) continue;
    const { address, occupied } = h as { address?: unknown; occupied?: unknown };
    if (typeof address !== 'string' || typeof occupied !== 'boolean') continue;
    out.push({ address, occupied });
  }
  return out;
}
