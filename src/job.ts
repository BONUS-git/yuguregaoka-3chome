import type { Clock } from './clock.js';

// worker のジョブのハンドラが受け取る依存（YGO-080）。時計は引数で受け取り、テストでは偽の時計を渡す。
// キューと worker の実行、DB・メール・鍵の依存は、ジョブの実行を作るチケット（YGO-084）が足す。
export interface JobDeps {
  clock: Clock;
}

export type JobHandler<P> = (payload: P, deps: JobDeps) => Promise<void>;
