// 内置练习材料：一份“学习者改完的计时页”。它是真的会跑的代码，导师检查时实际运行它。
// v1：恢复后会把暂停的时间也算进去；v2：修好了暂停，但连点开始会重复计时、退出重开会丢进度；
// v3：导师修复后的版本。

export type TimerVersion = 'v1' | 'v2' | 'v3';

export interface TimerSource {
  version: TimerVersion;
  title: string;
}

type Fn = () => void;

/** 虚拟时间：检查时快进，不用真的等 */
export class VirtualEnv {
  t = 0;
  private timers = new Map<number, { fn: Fn; every: number; next: number }>();
  private seq = 1;
  storage = new Map<string, string>();
  now = () => this.t;
  setInterval = (fn: Fn, every: number) => {
    const id = this.seq++;
    this.timers.set(id, { fn, every, next: this.t + every });
    return id;
  };
  clearInterval = (id: number) => {
    this.timers.delete(id);
  };
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      let nextId = -1;
      let nextAt = Infinity;
      for (const [id, tm] of this.timers) {
        if (tm.next < nextAt) {
          nextAt = tm.next;
          nextId = id;
        }
      }
      if (nextId < 0 || nextAt > end) break;
      this.t = nextAt;
      const tm = this.timers.get(nextId)!;
      tm.next += tm.every;
      tm.fn();
    }
    this.t = end;
  }
  /** 退出：页面关掉，所有计时器停止，存储还在 */
  killTimers() {
    this.timers.clear();
  }
}

export interface Env {
  now(): number;
  setInterval(fn: Fn, ms: number): number;
  clearInterval(id: number): void;
  storage: Map<string, string>;
}

export interface TimerApp {
  title: string;
  buttons: string[];
  press(btn: '开始' | '暂停' | '清零'): void;
  display(): string;
  running(): boolean;
  unmount(): void;
}

const TICK = 100;

export function mountTimer(src: TimerSource, env: Env): TimerApp {
  let elapsed = 0; // 毫秒
  let startedAt = 0;
  let firstStart: number | null = null;
  let intervals: number[] = [];
  let isRunning = false;
  const KEY = 'timer_state';

  if (src.version === 'v3') {
    const saved = env.storage.get(KEY);
    if (saved) {
      const s = JSON.parse(saved) as { acc: number; since: number | null };
      elapsed = s.acc;
      if (s.since !== null) {
        elapsed += env.now() - s.since;
        startedAt = env.now();
        isRunning = true;
        intervals = [env.setInterval(tickV3, TICK)];
      }
    }
  }

  function tickV1() {
    // v1 的毛病：总是用“第一次按开始的时刻”算，暂停的时间也被算进去
    elapsed = env.now() - (firstStart ?? env.now());
  }
  function tickV2() {
    elapsed += TICK;
  }
  function tickV3() {
    elapsed += TICK;
  }

  return {
    title: src.title,
    buttons: ['开始', '暂停', '清零'],
    press(btn) {
      if (btn === '开始') {
        if (src.version === 'v1') {
          if (firstStart === null) firstStart = env.now();
          if (!isRunning) intervals.push(env.setInterval(tickV1, TICK));
          isRunning = true;
        } else if (src.version === 'v2') {
          // v2 的毛病：没检查是否已经在跑，连点就会多开一个计时器
          intervals.push(env.setInterval(tickV2, TICK));
          isRunning = true;
        } else {
          if (isRunning) return;
          startedAt = env.now();
          intervals.push(env.setInterval(tickV3, TICK));
          isRunning = true;
          env.storage.set(KEY, JSON.stringify({ acc: elapsed, since: startedAt }));
        }
      } else if (btn === '暂停') {
        intervals.forEach((id) => env.clearInterval(id));
        intervals = [];
        isRunning = false;
        if (src.version === 'v3') env.storage.set(KEY, JSON.stringify({ acc: elapsed, since: null }));
      } else {
        intervals.forEach((id) => env.clearInterval(id));
        intervals = [];
        isRunning = false;
        elapsed = 0;
        startedAt = 0;
        firstStart = null;
        if (src.version === 'v3') env.storage.delete(KEY);
      }
    },
    display() {
      return (Math.floor(elapsed / 100) / 10).toFixed(1);
    },
    running() {
      return isRunning;
    },
    unmount() {
      intervals.forEach((id) => env.clearInterval(id));
      intervals = [];
    },
  };
}

export const TIMER_V1: TimerSource = { version: 'v1', title: 'Stopwatch' };
export const TIMER_V2: TimerSource = { version: 'v2', title: 'Stopwatch' };

/** 给人看的“源代码”摘要，用来展示改动范围 */
export function sourceLines(src: TimerSource): string[] {
  return [
    `<title>${src.title}</title>`,
    `<h1>${src.title}</h1>`,
    '<button>开始</button> <button>暂停</button> <button>清零</button>',
    src.version === 'v1'
      ? 'tick: elapsed = now - firstStart'
      : src.version === 'v2'
        ? 'start: setInterval(tick, 100)   // 没检查是否在跑'
        : 'start: if (running) return; setInterval(tick, 100)',
    src.version === 'v3' ? 'save/restore: localStorage("timer_state")' : '// 没有保存进度',
  ];
}
