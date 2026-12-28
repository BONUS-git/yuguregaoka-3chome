// 差し替えられる時計（YGO-080、roadmap.md §4 の M0「時刻を外から差し替えられる時計」）。
// web の経路は buildApp の引数（src/app.ts）、worker のジョブはハンドラの引数（src/job.ts）で受け取る。
// モジュールの全体の状態にはしない [assumed]。開発で時刻をずらす変数（CLOCK_OFFSET）は web・worker の入口が config から読み、clockFromOffset で時計にする。

export interface Clock {
  now(): Date;
}

// 本物の時計: 実時間を返す。
export const systemClock: Clock = {
  now: () => new Date(),
};

function toTime(t: Date | string): number {
  const ms = new Date(t).getTime();
  if (!Number.isFinite(ms)) {
    throw new RangeError(`時計に正しくない時刻が渡された: ${String(t)}`);
  }
  return ms;
}

// ずらした時計: 実時間に seconds 秒を足した時刻を返す。開発で配達回の流れを手元で早回しで見るための入口用
// （`CLOCK_OFFSET`、environment.md §3.2）。未設定（undefined）や 0 は本物の時計と同じ [assumed]。
export function clockFromOffset(seconds: number | undefined): Clock {
  if (!seconds) return systemClock;
  return { now: () => new Date(Date.now() + seconds * 1000) };
}

// 偽の時計: 決まった時刻を返し、テストから進められる [assumed]。
// - now() は呼ぶたびに新しい Date を返す（返した Date を変えても時計は変わらない）。
// - advance(ms) は負の値と有限でない値で RangeError（時計は戻らない）。
// - set(t) はどの時刻にも動かせる。正しくない時刻は RangeError。
export class FakeClock implements Clock {
  #ms: number;

  constructor(start: Date | string) {
    this.#ms = toTime(start);
  }

  now(): Date {
    return new Date(this.#ms);
  }

  advance(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) {
      throw new RangeError(`時計を進める量が正しくない: ${ms}`);
    }
    this.#ms += ms;
  }

  set(t: Date | string): void {
    this.#ms = toTime(t);
  }
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

// その時刻の JST の日付（YYYY-MM-DD）。JST は夏時間がないので +9 時間で固定し、
// 動かす機械のタイムゾーンに依らない（environment.md §3.3）[assumed]。
export function jstDateOf(instant: Date): string {
  return new Date(toTime(instant) + JST_OFFSET_MS).toISOString().slice(0, 10);
}
