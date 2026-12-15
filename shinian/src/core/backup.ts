// 导出、恢复、版本迁移。可读导出给人看；结构化备份可以在干净环境里恢复。

import type { AppState, Attempt, ProfileId } from './types';
import { COLLECTIONS } from './types';
import { DEFAULT_REMINDERS } from './reminders';
import { PROCESS_TEXT, OUTCOME_TEXT } from './evidence';
import { SCOPE_TEXT, STATUS_TEXT, APPLIES_TEXT } from './memory';

export const SCHEMA_VERSION = 2;

export function emptyState(profileId: ProfileId, now: number): AppState {
  return {
    meta: { schemaVersion: SCHEMA_VERSION, profileId, createdAt: now, clockOffsetMs: 0, modelCalls: 0, likes: [], strengths: [] },
    settings: { reducedMotion: 'system', haptics: true, textScale: 1, dailyModelLimit: 60 },
    consent: { cloudModel: 'unasked', mic: 'unasked', notifications: 'unasked' },
    reminders: { ...DEFAULT_REMINDERS },
    sessions: {},
    attempts: {},
    cards: {},
    reviews: {},
    works: {},
    ideas: {},
    memories: {},
    projects: {},
    reports: {},
    retests: {},
    reminderLog: {},
    questions: {},
  };
}

export interface Backup {
  format: 'shinian-backup';
  schemaVersion: number;
  exportedAt: number;
  profileId: ProfileId;
  checksum: string;
  data: AppState;
}

function checksumOf(data: unknown): string {
  const s = JSON.stringify(data);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export function exportBackup(state: AppState, now: number): Backup {
  return { format: 'shinian-backup', schemaVersion: SCHEMA_VERSION, exportedAt: now, profileId: state.meta.profileId, checksum: checksumOf(state), data: state };
}

/** v1 → v2：v1 的作答用一个 help 字段记录帮助，v2 拆成 process（过程）和 helpsBefore（帮助列表） */
type V1Attempt = Omit<Attempt, 'process' | 'helpsBefore'> & { help?: string };
const V1_HELP: Record<string, Attempt['process']> = {
  none: 'independent',
  hint: 'with_clue',
  demo: 'after_answer',
  answer: 'after_answer',
  ai: 'ai_did',
};

export function migrate(raw: { schemaVersion?: number; data?: Record<string, unknown> } & Record<string, unknown>): AppState {
  const version = raw.schemaVersion ?? 1;
  const data = (raw.data ?? raw) as Record<string, unknown>;
  if (version > SCHEMA_VERSION) throw new Error(`备份来自更新的版本（${version}），请先更新应用`);
  let state = data as unknown as AppState;
  if (version < 2) {
    const attempts: Record<string, Attempt> = {};
    for (const [id, a] of Object.entries((data.attempts ?? {}) as Record<string, V1Attempt>)) {
      const { help, ...rest } = a;
      attempts[id] = { ...rest, process: V1_HELP[help ?? 'none'] ?? 'unknown', helpsBefore: help && help !== 'none' ? [help === 'hint' ? 'clue' : help === 'ai' ? 'ai_did' : 'demo'] : [] } as Attempt;
    }
    state = { ...(data as unknown as AppState), attempts };
  }
  const base = emptyState(state.meta?.profileId ?? 'me', state.meta?.createdAt ?? Date.now());
  const merged: AppState = { ...base, ...state, meta: { ...base.meta, ...state.meta, schemaVersion: SCHEMA_VERSION }, settings: { ...base.settings, ...state.settings }, consent: { ...base.consent, ...state.consent }, reminders: { ...base.reminders, ...state.reminders } };
  for (const c of COLLECTIONS) if (!merged[c]) (merged as unknown as Record<string, unknown>)[c] = {};
  return merged;
}

export function importBackup(text: string): { state: AppState; warnings: string[] } {
  const parsed = JSON.parse(text) as Partial<Backup> & Record<string, unknown>;
  const warnings: string[] = [];
  if (parsed.format !== 'shinian-backup') warnings.push('文件不是十年之约的备份格式，按旧版本尝试恢复');
  if (parsed.checksum && parsed.data && checksumOf(parsed.data) !== parsed.checksum) warnings.push('校验值对不上：文件可能被改过，请核对内容');
  const state = migrate(parsed as never);
  return { state, warnings };
}

/** 恢复后核对关键字段 */
export function keyFields(state: AppState) {
  return {
    sessions: Object.keys(state.sessions).length,
    attempts: Object.keys(state.attempts).length,
    firstAnswers: Object.values(state.attempts)
      .filter((a) => a.isFirst)
      .map((a) => a.text)
      .sort(),
    cards: Object.keys(state.cards).length,
    works: Object.keys(state.works).length,
    memories: Object.keys(state.memories).length,
    reviews: Object.values(state.reviews)
      .map((r) => r.dueAt)
      .sort(),
  };
}

function fmt(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 可读导出（Markdown） */
export function exportReadable(state: AppState): string {
  const lines: string[] = [];
  lines.push(`# 十年之约 · 我的学习记录`, '', `导出时间：${fmt(Date.now())}　档案：${state.meta.profileId === 'me' ? '本人' : state.meta.profileId}`, '');
  lines.push('## 回想卡', '');
  for (const c of Object.values(state.cards)) {
    lines.push(`### ${c.title}`, `- 原问题：${c.question}`, `- 我的原话：${c.myWords}`, `- 关键规律：${c.rule}`, `- 提醒信号：${c.signals}`, `- 怎样用：${c.howTo}`, `- 何时会用错：${c.misuse}`, `- 反例：${c.counterexample}`, `- 待核实：${c.toVerify}`, `- 来源：${c.source}`, '');
  }
  lines.push('## 作品', '');
  for (const w of Object.values(state.works)) {
    lines.push(`### ${w.title}`, `- 问题：${w.question}`, `- 初稿：${w.firstDraft}`, `- 依据：${w.basis.replace(/\n/g, ' ')}`, `- 我的贡献：${w.myContribution}`, `- AI 的贡献：${w.aiContribution}`, `- 结果：${w.result}`, `- 未解决：${w.unresolved}`, `- 算不算独立完成：${w.independent ? '是' : '否'}`, '');
  }
  lines.push('## 作答记录', '', '| 时间 | 题目 | 原话 | 过程 | 结果 |', '| --- | --- | --- | --- | --- |');
  for (const a of Object.values(state.attempts).sort((x, y) => x.createdAt - y.createdAt)) {
    lines.push(`| ${fmt(a.createdAt)}${a.simulated ? '（模拟时间）' : ''} | ${a.itemId} ${a.itemVersion} | ${(a.text || a.choice || '').replace(/\|/g, '/')} | ${PROCESS_TEXT[a.process]} | ${OUTCOME_TEXT[a.outcome]} |`);
  }
  lines.push('', '## 导师记得的', '');
  for (const m of Object.values(state.memories)) {
    lines.push(`- 【${SCOPE_TEXT[m.scope]}·${STATUS_TEXT[m.status]}·${APPLIES_TEXT[m.applies]}】${m.title}：${m.body}（依据：${m.basis}）`);
  }
  return lines.join('\n');
}
