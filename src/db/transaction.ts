// トランザクションの共通の関数（.ai/gaps.md G-124、YGO-228）。BEGIN・COMMIT・ROLLBACK を書くのはこのファイルだけ。
// - work が値を返せば COMMIT、`rollbackWith(値)` を返せば ROLLBACK して値を返す（業務の失敗）、投げれば ROLLBACK して
//   元の例外を投げなおす。
// - ROLLBACK に失敗した接続は、プールに戻さず捨てる（`client.release(エラー)`）[assumed]。
//   DB の側で切られた接続を、次の取得に渡さないため。
import type pg from 'pg';

/** 業務の失敗で ROLLBACK して返す値の入れ物。 */
export class Rollback<T> {
  // 引数のプロパティは Node.js の型の除去で動かないので、フィールドを明示する（YGO-231）。
  readonly value: T;
  constructor(value: T) {
    this.value = value;
  }
}

export function rollbackWith<T>(value: T): Rollback<T> {
  return new Rollback(value);
}

export type TransactionWork<T> = (client: pg.PoolClient) => Promise<T | Rollback<T>>;

// 値（メッセージに値を含みうる）は持ち越さない。
function toError(e: unknown): Error {
  return e instanceof Error ? e : new Error('rollback failed');
}

/** 取得済みの接続でトランザクションを動かし、終わったら接続を戻す（ROLLBACK に失敗していれば捨てる）。 */
export async function runTransaction<T>(client: pg.PoolClient, work: TransactionWork<T>): Promise<T> {
  let discard: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    if (result instanceof Rollback) {
      try {
        await client.query('ROLLBACK');
      } catch (e) {
        discard = toError(e);
        throw e;
      }
      return result.value;
    }
    await client.query('COMMIT');
    return result;
  } catch (e) {
    if (discard === undefined) {
      await client.query('ROLLBACK').catch((r: unknown) => {
        discard = toError(r);
      });
    }
    throw e;
  } finally {
    client.release(discard);
  }
}

export async function withTransaction<T>(db: pg.Pool, work: TransactionWork<T>): Promise<T> {
  return runTransaction(await db.connect(), work);
}
