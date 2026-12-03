// セッションの一覧と取り消し（YGO-116、FR-100、ADR-0090 の D2・D3、api.md §7 F-02、db.md §2 sessions）。
// - 一覧: その住民の有効なセッション（invalidated_at IS NULL かつ expires_at > 今、ADR-0112 の時計）だけを、
//   新しい順（created_at の降順、同じ時刻は id の順）に返す [assumed]。項目は id・created_at・last_seen_at・current だけ。
//   id は sessions.id（Cookie の値とも token_hash とも別の識別子、ADR-0090 の D3）。IP と端末の情報は持たず返さない。
// - 取り消し: その住民の有効なセッションの行を 1 つ消す（ADR-0090 の D4）。ほかの住民の行・存在しない行・
//   期限が切れていてまだ J14 が消していない行・退去の受付で無効にした行は、どれも消さずに false（同じ 404）[assumed]。
//   通知の購読と送った記録を同じトランザクションで消すこと（ADR-0090 の D4）は、その表を作る M（M3）のチケットが足す（gaps.md G-095）。
// - id の形: ハイフンつきの UUID だけを通す（大文字と小文字は問わず、小文字にそろえて使う）[assumed]。
//   合わない id は DB を引かずに 404 にする（pg の uuid の型の誤りで 500 にしない）。
import type pg from 'pg';
import type { Clock } from '../../clock.js';

export interface SessionListDeps {
  db: pg.Pool;
  clock: Clock;
}

export interface SessionListItem {
  id: string;
  created_at: string;
  last_seen_at: string;
  current: boolean;
}

/** `DELETE /api/v1/sessions/{id}` の id の形（ハイフンつきの UUID、大文字と小文字を問わない）。 */
export const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 経路の引数の id を、DB で引ける形（小文字）にそろえる。形が違えば undefined（404）。 */
export function normalizeSessionId(raw: string): string | undefined {
  return SESSION_ID_PATTERN.test(raw) ? raw.toLowerCase() : undefined;
}

interface ListRow {
  id: string;
  created_at: Date;
  last_seen_at: Date;
}

export async function listSessions(
  deps: SessionListDeps,
  residentId: string,
  currentSessionId: string,
): Promise<SessionListItem[]> {
  const r = await deps.db.query<ListRow>(
    `SELECT id::text AS id, created_at, last_seen_at
       FROM sessions
      WHERE resident_id = $1 AND invalidated_at IS NULL AND expires_at > $2
      ORDER BY created_at DESC, id`,
    [residentId, deps.clock.now()],
  );
  return r.rows.map((row) => ({
    id: row.id,
    created_at: row.created_at.toISOString(),
    last_seen_at: row.last_seen_at.toISOString(),
    current: row.id === currentSessionId,
  }));
}

/** その住民の有効なセッションを 1 つ消す。消した行があれば true。id は normalizeSessionId を通したもの。 */
export async function revokeSession(deps: SessionListDeps, residentId: string, sessionId: string): Promise<boolean> {
  const r = await deps.db.query(
    `DELETE FROM sessions
      WHERE id = $1 AND resident_id = $2 AND invalidated_at IS NULL AND expires_at > $3`,
    [sessionId, residentId, deps.clock.now()],
  );
  return r.rowCount === 1;
}
