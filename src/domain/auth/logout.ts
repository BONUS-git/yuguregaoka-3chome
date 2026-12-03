// ログアウト（YGO-115、FR-098、ADR-0090 の D4、security.md §3.3）。今のセッションの行を消す。
// 同じ住民のほかのセッションは残す。通知の購読と送った記録を同じトランザクションで消すこと（ADR-0090 の D4）は、
// その表を作る M（M3）のチケットが足す（gaps.md G-095）。
import type pg from 'pg';

export async function logout(db: pg.Pool, sessionId: string, residentId: string): Promise<void> {
  await db.query('DELETE FROM sessions WHERE id = $1 AND resident_id = $2', [sessionId, residentId]);
}
