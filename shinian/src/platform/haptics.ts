// 触觉：轻点、刻度、到达、突破各有自己的手感。设置里可以关掉；设备不支持就什么也不做。

export type Haptic = 'tap' | 'tick' | 'snap' | 'arrive' | 'freeze' | 'success' | 'breakthrough' | 'warn' | 'reveal';

const PATTERNS: Record<Haptic, number | number[]> = {
  tap: 6,
  tick: 3,
  snap: 10,
  arrive: [14, 30, 8],
  freeze: [18],
  success: [8, 40, 14],
  breakthrough: [8, 40, 8, 40, 24],
  warn: [20, 60, 20],
  reveal: 12,
};

let enabled = true;
let last = 0;
export function setHaptics(on: boolean) {
  enabled = on;
}
export function haptic(kind: Haptic) {
  if (!enabled) return;
  const now = performance.now();
  if (kind === 'tick' && now - last < 28) return; // 刻度太密时合并，避免嗡嗡响
  last = now;
  try {
    navigator.vibrate?.(PATTERNS[kind]);
  } catch {
    /* 不支持就算了 */
  }
}
export function hapticsSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}
