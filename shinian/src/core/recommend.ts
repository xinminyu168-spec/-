// 今天最值得做的一件事：未完成的那一步、到期的薄弱点、你主动带来的新问题、下一份材料。
// 每个候选都写清理由，允许改选。

import type { AppState, ReviewItem, Session, Target } from './types';
import { localDay } from './clock';

export interface Candidate {
  key: string;
  title: string;
  why: string[];
  score: number;
  target: Target | { kind: 'lesson'; id: string } | { kind: 'activity'; id: string } | { kind: 'question'; id: string };
  quiet?: boolean;
}

export function openSession(state: AppState): Session | undefined {
  return Object.values(state.sessions)
    .filter((s) => s.status === 'active' || s.status === 'paused')
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

export function dueReviews(state: AppState, now: number): ReviewItem[] {
  return Object.values(state.reviews)
    .filter((r) => r.status === 'scheduled' && r.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
}

export function candidates(state: AppState, now: number): Candidate[] {
  const out: Candidate[] = [];
  const open = openSession(state);
  const today = localDay(now);
  if (open) {
    const pausedToday = open.pausedAt !== undefined && localDay(open.pausedAt) === today;
    out.push({
      key: `session:${open.id}`,
      title: `接着「${open.title}」`,
      why: [`你停在「${open.resumeHint ?? ''}」，原题和草稿都在`, pausedToday ? '你今天说过先停，所以我只放在这里，不催' : '漏掉的日子不用补'],
      score: pausedToday ? 40 : 100,
      target: { kind: 'session', id: open.id, stepId: open.stepId },
      quiet: pausedToday,
    });
  }
  for (const r of dueReviews(state, now).slice(0, 3)) {
    out.push({
      key: `review:${r.id}`,
      title: r.kind === 'retest' ? '换一组新数字，独立验证一次' : '一道回想题到期',
      why: [r.reason, r.kind === 'retest' ? '撤掉提示和方法名，看看隔了一段时间还会不会' : '答一下就好，答不出会给支持'],
      score: r.kind === 'retest' ? 85 : 70,
      target: { kind: 'review', id: r.id },
    });
  }
  const freshQ = Object.values(state.questions)
    .filter((q) => now - q.createdAt < 3 * 24 * 3600_000)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (freshQ) {
    out.push({ key: `question:${freshQ.id}`, title: `你带来的问题：${freshQ.text.slice(0, 18)}`, why: ['这是你主动带来的，优先于我备的课'], score: 90, target: { kind: 'question', id: freshQ.id } });
  }
  const lessonDone = Object.values(state.sessions).some((s) => s.lessonId === 'L1');
  if (!lessonDone) {
    out.push({ key: 'lesson:L1', title: '第一课：把零件送到装配台', why: ['动手做一次判断，马上就能看到后果', '不用填问卷，边做边认识你'], score: 95, target: { kind: 'lesson', id: 'L1' } });
  }
  const noticeDone = Object.values(state.works).some((w) => w.kind === 'corrected_notice');
  out.push({
    key: 'activity:notice',
    title: '一份 AI 改写的通知：能直接发出去吗？',
    why: ['练「用好 AI」：核对 AI 的成稿，找出藏着的错，保留对的部分', noticeDone ? '你做过一次，可以再看看自己的改法' : '第一周的三份不同材料之一'],
    score: noticeDone ? 20 : lessonDone ? 60 : 30,
    target: { kind: 'activity', id: 'notice' },
  });
  const coastDone = Object.values(state.works).some((w) => w.kind === 'observation');
  out.push({
    key: 'activity:coast',
    title: '海边：从岸边往外走，水会怎么变？',
    why: ['一张能看清的图，从观察开始', coastDone ? '你做过一次' : '第一周的三份不同材料之一'],
    score: coastDone ? 15 : lessonDone ? 55 : 25,
    target: { kind: 'activity', id: 'coast' },
  });
  out.push({
    key: 'activity:timer',
    title: '练习场：检查一份计时页能不能交付',
    why: ['练「委托 AI」：你说要什么，导师负责检查和交付，并拿出证据'],
    score: 18,
    target: { kind: 'activity', id: 'timer' },
  });
  return out.sort((a, b) => b.score - a.score);
}

export function todayPick(state: AppState, now: number): { pick: Candidate; others: Candidate[] } {
  const all = candidates(state, now);
  const override = state.meta.todayPickOverride;
  if (override && override.day === localDay(now)) {
    const found = all.find((c) => c.key === override.key);
    if (found) return { pick: found, others: all.filter((c) => c !== found) };
  }
  return { pick: all[0], others: all.slice(1) };
}

/** 上次我哪里想错了：最近一次答偏的那一步 */
export function lastMistake(state: AppState) {
  const wrong = Object.values(state.attempts)
    .filter((a) => a.outcome === 'wrong' && a.sessionId && a.mode === 'lesson')
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!wrong) return undefined;
  const session = state.sessions[wrong.sessionId!];
  if (!session) return undefined;
  return { attempt: wrong, session };
}
