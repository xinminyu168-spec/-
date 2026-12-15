// 导师的记忆：四类信息，按作用域管理。
// 只有本人确认或程序验证过的才算事实；推测和待验证项单独标出，可以查看、更正、停用、删除。

import type { CheckAction, Memory, MemoryApplies, Revision } from './types';
import { uid } from './ids';
import { normalize } from './text';

export interface TaskContext {
  text: string;
  projectId?: string;
  conversationId: string;
  kind: 'check' | 'edit' | 'teach' | 'lesson' | 'question';
}

export interface Retrieval {
  used: Memory[];
  skipped: { memory: Memory; why: string }[];
}

const ACTIVE = new Set(['confirmed', 'verified', 'pending']);

/** 用户明确限定了范围：“只把标题换成中文，其他别动” */
export function isNarrowScope(text: string): boolean {
  return /只(把|改|换|动|要)|其他(的)?(都)?(别|不要|不用)动|别的(都)?(别|不要|不用)|仅(仅)?(改|换)|就改(一下)?(标题|这)/.test(normalize(text));
}

export function retrieve(memories: Memory[], task: TaskContext): Retrieval {
  const used: Memory[] = [];
  const skipped: Retrieval['skipped'] = [];
  const t = normalize(task.text);
  for (const m of memories) {
    if (m.scope !== 'experience' && m.scope !== 'collab') continue;
    if (!ACTIVE.has(m.status)) {
      if (m.status === 'revoked' || m.status === 'disabled') skipped.push({ memory: m, why: m.status === 'revoked' ? '已撤销' : '已停用' });
      continue;
    }
    if (m.applies === 'session' && m.conversationId !== task.conversationId) {
      skipped.push({ memory: m, why: '只适用于当时那次对话' });
      continue;
    }
    if (m.applies === 'project' && m.projectId !== task.projectId) {
      skipped.push({ memory: m, why: '属于另一个项目' });
      continue;
    }
    const signals = m.signals ?? [];
    const hit = signals.some((s) => t.includes(normalize(s))) || signals.includes(`kind:${task.kind}`);
    if (!hit) continue;
    if (m.notApplicable?.includes('narrow_scope') && isNarrowScope(task.text)) {
      skipped.push({ memory: m, why: '这次你限定了范围，不借这条经验扩大改动或检查' });
      continue;
    }
    used.push(m);
  }
  return { used, skipped };
}

/** 从一次纠正里提炼的经验（例 03） */
export function processCheckLesson(userText: string, now: number, applies: MemoryApplies, conversationId: string, projectId?: string): Memory {
  const checks: CheckAction[] = ['run_pause_resume', 'run_double_start', 'run_exit_reopen'];
  return {
    id: uid('m'),
    scope: 'experience',
    applies,
    conversationId: applies === 'session' ? conversationId : undefined,
    projectId: applies === 'project' ? projectId : undefined,
    title: '成功标准涉及过程时，要核验实际过程',
    body: '只看静态截图不能证明会动的东西正常。凡是交付物里有计时、暂停、恢复、保存进度这类过程，交付前要实际运行一遍，拿出证据。',
    happened: '上次只看了一张截图就说计时页完成了，你指出这样不算检查。',
    cause: '把「画面看起来对」当成了「过程是对的」。',
    signals: ['交付', '能不能用', '能用吗', '检查', '看看', '计时', '暂停', '恢复', '进度', '流程', 'kind:check'],
    action: '主动试：暂停后是否停住、恢复后是否接着走、连点开始会不会重复计时、退出重开会不会丢进度；没有运行环境就标明哪些没验证。',
    checks,
    verify: '下一次检查交付时，看是否主动做了这几项运行检查，并给出前后读数作证据。',
    notApplicable: 'narrow_scope：你只让改某一处（例如只换标题）时，不借这条经验扩大范围。',
    status: 'pending',
    basis: `你说：「${userText}」`,
    nextTrigger: '下次有人让我检查一个会动的页面能不能交付',
    verifications: [],
    source: { kind: 'user_said', text: userText, at: now },
    revisions: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function revise(m: Memory, patch: Partial<Memory>, reason: string, now: number, by: Revision['by'] = 'user'): Memory {
  const revisions: Revision[] = [...m.revisions];
  for (const [k, v] of Object.entries(patch)) {
    const before = (m as unknown as Record<string, unknown>)[k];
    if (JSON.stringify(before) !== JSON.stringify(v)) {
      revisions.push({ at: now, field: k, from: JSON.stringify(before ?? ''), to: JSON.stringify(v ?? ''), reason, by });
    }
  }
  return { ...m, ...patch, revisions, updatedAt: now };
}

export const SCOPE_TEXT: Record<Memory['scope'], string> = {
  collab: '协作约定',
  personal: '个人长期信息',
  project: '课程与项目',
  experience: '经验与待验证事项',
};

export const APPLIES_TEXT: Record<MemoryApplies, string> = {
  session: '仅限那一次',
  project: '仅这个项目',
  user: '以后都适用（只对你）',
};

export const STATUS_TEXT: Record<Memory['status'], string> = {
  confirmed: '你确认过',
  inferred: '推测，待你确认',
  pending: '待验证',
  verified: '验证过',
  invalid: '已失效',
  revoked: '已撤销',
  disabled: '已停用',
};

export function seedMemories(now: number): Memory[] {
  return [
    {
      id: 'm_pref_voice',
      scope: 'personal',
      applies: 'user',
      title: '习惯口述，表达可能断续',
      body: '回答可以说一半、重复或用词不准，先抓住你说过的具体细节回应，不纠正措辞。',
      status: 'confirmed',
      basis: '委托书：“习惯口述，表达可能断续、重复或用词不准”',
      verifications: [],
      source: { kind: 'user_said', text: '委托书中的自我描述', at: now },
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'm_pref_challenge',
      scope: 'personal',
      applies: 'user',
      title: '喜欢能看到阶段性突破、需要认真思考的挑战',
      body: '原样重复会逐渐没意思；复测换材料，留一点需要想的东西。',
      status: 'confirmed',
      basis: '委托书：魔方的经历',
      verifications: [],
      source: { kind: 'user_said', text: '委托书中的自我描述', at: now },
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'm_guess_persist',
      scope: 'personal',
      applies: 'user',
      title: '什么能帮你长期坚持：还在观察',
      body: '目前只是推测：真实问题和看得见的变化可能比提醒更管用。等有了实际记录再确认。',
      status: 'inferred',
      basis: '推测，尚无记录',
      verifications: [],
      source: { kind: 'system', text: '初始推测', at: now },
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'm_collab_mode',
      scope: 'collab',
      applies: 'user',
      title: '说「帮我…」就直接交付；说「教我…」才进入教学',
      body: '两者同时出现时按你说的优先级处理，另一个留入口。直接交付的成果可以收藏作教材，但不记作你独立完成。',
      signals: [],
      status: 'confirmed',
      basis: '委托书：产品原则 3',
      verifications: [],
      source: { kind: 'user_said', text: '委托书', at: now },
      revisions: [],
      createdAt: now,
      updatedAt: now,
    },
  ];
}
