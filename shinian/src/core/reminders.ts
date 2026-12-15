// 提醒：只看“今天这一刻”该不该提醒，漏掉的日子不补、不累计。
// 午间新课和晚间复习分开配置；“隔晚 20:30，共 7 次”是自愿试用预设，次数和学习进度无关。

import type { ReminderLogEntry, ReminderSettings, ReviewItem, Session, Target } from './types';
import { atLocal, localDay, startOfLocalDay, DAY } from './clock';
import { shiftOutOfQuiet } from './scheduler';

export interface Reminder {
  key: string;
  slot: ReminderLogEntry['slot'];
  title: string;
  body: string;
  target?: Target;
  /** 同一时刻被合并掉的提醒键，也要记入日志 */
  mergedKeys: string[];
}

export const DEFAULT_REMINDERS: ReminderSettings = {
  noon: { on: false, time: '12:10' },
  evening: { on: false, time: '20:30' },
  preset: { on: false, time: '20:30', total: 7, used: 0 },
  quiet: { start: '22:30', end: '07:30' },
  stoppedAll: false,
  system: false,
};

function quietNow(now: number, s: ReminderSettings) {
  return shiftOutOfQuiet(now, s.quiet) !== now;
}

export function isPresetDay(day: string, startDay: string | undefined): boolean {
  if (!startDay) return false;
  const a = startOfLocalDay(new Date(startDay + 'T12:00:00').getTime());
  const b = startOfLocalDay(new Date(day + 'T12:00:00').getTime());
  const diff = Math.round((b - a) / DAY);
  return diff >= 0 && diff % 2 === 0;
}

export interface ReminderContext {
  dueReviews: ReviewItem[];
  openSession?: Session;
  /** 今天是否有还没开始的新课可上 */
  hasNewLesson: boolean;
}

export function remindersNow(now: number, s: ReminderSettings, ctx: ReminderContext, log: Record<string, ReminderLogEntry>): Reminder[] {
  if (s.stoppedAll) return [];
  if (s.snoozedUntil && now < s.snoozedUntil) return [];
  const day = localDay(now);
  if (s.pausedDay === day) return [];
  if (quietNow(now, s)) return [];

  const out: Reminder[] = [];
  const firstDue = ctx.dueReviews.slice().sort((a, b) => a.dueAt - b.dueAt)[0];
  const reviewTarget: Target | undefined = firstDue ? { kind: 'review', id: firstDue.id } : ctx.openSession ? { kind: 'session', id: ctx.openSession.id, stepId: ctx.openSession.stepId } : undefined;

  if (s.noon.on && now >= atLocal(now, s.noon.time) && !log[`${day}:noon`] && (ctx.hasNewLesson || ctx.openSession)) {
    out.push({
      key: `${day}:noon`,
      slot: 'noon',
      title: '午间：有一个新问题',
      body: ctx.openSession ? `上次停在「${ctx.openSession.resumeHint ?? ''}」，点开就从那一步继续。` : '一份新材料已经备好，几分钟就能试一次。',
      target: ctx.openSession ? { kind: 'session', id: ctx.openSession.id, stepId: ctx.openSession.stepId } : undefined,
      mergedKeys: [],
    });
  }

  const presetDue =
    s.preset.on && s.preset.used < s.preset.total && isPresetDay(day, s.preset.startDay) && now >= atLocal(now, s.preset.time) && !log[`${day}:preset`];
  const eveningDue = s.evening.on && now >= atLocal(now, s.evening.time) && !log[`${day}:evening`] && (ctx.dueReviews.length > 0 || !!ctx.openSession);

  if (presetDue) {
    out.push({
      key: `${day}:preset`,
      slot: 'preset',
      title: `试用提醒（第 ${s.preset.used + 1}/${s.preset.total} 次）`,
      body: firstDue ? '有一道回想题到期了，答一下就好。' : '今晚想做点什么？也可以直接关掉。',
      target: reviewTarget,
      // 同一晚的复习提醒合并进来，不重复打扰
      mergedKeys: eveningDue ? [`${day}:evening`] : [],
    });
  } else if (eveningDue) {
    out.push({
      key: `${day}:evening`,
      slot: 'evening',
      title: '晚间复习',
      body: firstDue ? `有 ${ctx.dueReviews.length} 条回想到期。` : `上次停在「${ctx.openSession?.resumeHint ?? ''}」。`,
      target: reviewTarget,
      mergedKeys: [],
    });
  }
  return out;
}

/** 记下已发出的提醒；预设只在真正发出时计数 */
export function markFired(s: ReminderSettings, log: Record<string, ReminderLogEntry>, r: Reminder, now: number, channel: 'in_app' | 'system') {
  const nextLog = { ...log };
  for (const key of [r.key, ...r.mergedKeys]) nextLog[key] = { key, at: now, slot: r.slot, target: r.target, channel };
  const nextSettings: ReminderSettings = r.slot === 'preset' ? { ...s, preset: { ...s.preset, used: s.preset.used + 1 } } : s;
  return { settings: nextSettings, log: nextLog };
}

export function snooze(s: ReminderSettings, now: number, minutes = 60): ReminderSettings {
  return { ...s, snoozedUntil: shiftOutOfQuiet(now + minutes * 60_000, s.quiet) };
}

export function stopAll(s: ReminderSettings): ReminderSettings {
  return { ...s, stoppedAll: true, noon: { ...s.noon, on: false }, evening: { ...s.evening, on: false }, preset: { ...s.preset, on: false }, system: false };
}

/** 给人看的核对结果：每一项现在的状态 */
export function describeReminders(s: ReminderSettings): string[] {
  return [
    `午间新课：${s.noon.on ? `开（${s.noon.time}）` : '关'}`,
    `晚间复习：${s.evening.on ? `开（${s.evening.time}）` : '关'}`,
    `试用预设：${s.preset.on ? `开（隔晚 ${s.preset.time}，已用 ${s.preset.used}/${s.preset.total} 次）` : '关'}`,
    `安静时段：${s.quiet.start}–${s.quiet.end}`,
    `系统通知：${s.system ? '开' : '关'}`,
    s.stoppedAll ? '全部学习提醒：已停止' : '全部学习提醒：按上面各项',
  ];
}
