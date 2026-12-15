// 触觉：轻点、刻度、到达、突破各有自己的手感。设置里可以关掉；设备不支持就什么也不做。

export type Haptic = 'tap' | 'tick' | 'snap' | 'arrive' | 'freeze' | 'success' | 'breakthrough' | 'warn' | 'reveal';

// 安卓马达太短的脉冲感觉不到：最短也给到 8 毫秒左右
const PATTERNS: Record<Haptic, number | number[]> = {
  tap: 10,
  tick: 8,
  snap: 14,
  arrive: [18, 40, 10],
  freeze: [26],
  success: [10, 50, 18],
  breakthrough: [10, 45, 10, 45, 30],
  warn: [22, 70, 22],
  reveal: 14,
};

let enabled = true;
let last = 0;
export function setHaptics(on: boolean) {
  enabled = on;
}
export function haptic(kind: Haptic) {
  if (!enabled) return;
  const now = performance.now();
  if (kind === 'tick' && now - last < 45) return; // 刻度太密时合并，避免嗡嗡响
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
