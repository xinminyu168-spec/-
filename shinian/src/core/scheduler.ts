// 回想与复测的间隔：候选值都可以调，按实际回忆、帮助程度、疲劳和时间安排来选。
// 不是每个节点都变成推送：到期只进入应用内队列。

import type { IntervalKey, ReminderSettings, ReviewEntry } from './types';
import { MIN, HOUR, DAY, atLocal, addLocalDays, localDay, parseHM } from './clock';

export const LADDER: IntervalKey[] = ['5m', '30m', 'later', '1d', '3d', '7d', '15d', '30d', '60d'];

export const INTERVAL_TEXT: Record<IntervalKey, string> = {
  '5m': '几分钟后',
  '30m': '约半小时后',
  later: '当天稍晚',
  '1d': '隔天',
  '3d': '3 天后',
  '7d': '7 天后',
  '15d': '半个月后',
  '30d': '一个月后',
  '60d': '两个月后',
};

const MS: Record<IntervalKey, number> = {
  '5m': 5 * MIN,
  '30m': 30 * MIN,
  later: 4 * HOUR,
  '1d': DAY,
  '3d': 3 * DAY,
  '7d': 7 * DAY,
  '15d': 15 * DAY,
  '30d': 30 * DAY,
  '60d': 60 * DAY,
};

export interface NextInput {
  prev: IntervalKey | null;
  result: ReviewEntry['result'];
  tired?: boolean;
  /** 希望记多久：short = 一周内要用；long = 长期 */
  keep?: 'short' | 'long';
  /** 这次是在学习现场（几分钟后还能再试）还是离开后 */
  stillHere?: boolean;
}

export function nextInterval(input: NextInput): { interval: IntervalKey; reason: string } {
  const idx = input.prev ? LADDER.indexOf(input.prev) : -1;
  const at = (i: number) => LADDER[Math.max(0, Math.min(LADDER.length - 1, i))];
  let interval: IntervalKey;
  let reason: string;
  switch (input.result) {
    case 'independent': {
      interval = idx < LADDER.indexOf('1d') ? '1d' : at(idx + 1);
      reason = `你没靠提示就答出来了，间隔拉开到${INTERVAL_TEXT[interval]}，下次换材料并混入一道反例。`;
      break;
    }
    case 'with_help': {
      interval = idx <= LADDER.indexOf('1d') ? (idx < 0 ? 'later' : at(idx)) : at(idx - 1);
      reason = `这次借助了提示，${INTERVAL_TEXT[interval]}再试一次，看能不能自己来。`;
      break;
    }
    case 'failed': {
      interval = input.stillHere ? '5m' : '30m';
      reason = `这次没想起来，先给你支持，${INTERVAL_TEXT[interval]}再试，不算失败。`;
      break;
    }
    default: {
      interval = input.prev ?? '1d';
      reason = '这次跳过了，不补、不扣，保持原来的节奏。';
    }
  }
  if (input.tired && MS[interval] < DAY) {
    interval = '1d';
    reason = '你说累了，挪到明天，不在今天加码。';
  }
  if (input.keep === 'short' && MS[interval] > 3 * DAY) {
    interval = '3d';
    reason += '（你只需要近期记住，最长隔 3 天。）';
  }
  return { interval, reason };
}

function inQuiet(ms: number, quiet: ReminderSettings['quiet']): boolean {
  const d = new Date(ms);
  const minutes = d.getHours() * 60 + d.getMinutes();
  const s = parseHM(quiet.start);
  const e = parseHM(quiet.end);
  const sm = s.h * 60 + s.m;
  const em = e.h * 60 + e.m;
  return sm <= em ? minutes >= sm && minutes < em : minutes >= sm || minutes < em;
}

/** 安静时段内不安排，顺延到安静时段结束 */
export function shiftOutOfQuiet(ms: number, quiet: ReminderSettings['quiet']): number {
  if (!inQuiet(ms, quiet)) return ms;
  let t = atLocal(ms, quiet.end);
  if (t <= ms) t = atLocal(addLocalDays(ms, 1), quiet.end);
  return t;
}

/** 隔天以上的间隔对齐到晚间复习时间（如果开着），否则对齐到当天同一时刻 */
export function dueAt(now: number, interval: IntervalKey, settings: ReminderSettings): number {
  let t = now + MS[interval];
  if (MS[interval] >= DAY && settings.evening.on) t = atLocal(t, settings.evening.time);
  return shiftOutOfQuiet(t, settings.quiet);
}

export function isDue(due: number, now: number): boolean {
  return due <= now;
}

export function dayOf(ms: number) {
  return localDay(ms);
}
