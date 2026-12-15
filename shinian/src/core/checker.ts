// 委托检查：导师自己负责检查和交付。计划由规则或模型提出，程序核对后真正运行，结果附证据。

import type { CheckAction, CheckFinding, CheckReport, Memory } from './types';
import { VirtualEnv, mountTimer, sourceLines, type TimerSource } from './timerPage';
import { uid } from './ids';
import { normalize } from './text';

export type TaskKind = 'check' | 'edit_title' | 'teach' | 'fix' | 'unknown';

export function classifyTask(text: string): { kind: TaskKind; correction: boolean } {
  const t = normalize(text);
  const correction = /上次(只|就)?看(了)?(一张)?截图|只看(了)?(一张)?截图|就说(完成|好了|没问题)|没(有)?(实际)?运行|没(有)?试|不要再考我|别再考我/.test(t);
  if (/教我.*(检查|测试|看)/.test(t)) return { kind: 'teach', correction };
  if (/标题/.test(t) && /(中文|换成|改成|改为)/.test(t)) return { kind: 'edit_title', correction };
  if (/修(好|一下|复)|改好|帮我修/.test(t)) return { kind: 'fix', correction };
  if (/检查|能不能(交付|用)|能用吗|可以交付|看看|交付/.test(t)) return { kind: 'check', correction };
  return { kind: 'unknown', correction };
}

export const ACTION_TEXT: Record<CheckAction, string> = {
  render: '打开页面',
  static_inspect: '看静态画面：标题、按钮、初始读数',
  run_pause_resume: '运行：开始 → 暂停 → 恢复，读数对不对',
  run_double_start: '运行：连点两次「开始」，会不会重复计时',
  run_exit_reopen: '运行：退出再打开，进度还在不在',
  title_only: '只核对标题这一处',
};

const DYNAMIC: CheckAction[] = ['run_pause_resume', 'run_double_start', 'run_exit_reopen'];

export interface Plan {
  planned: CheckAction[];
  why: Partial<Record<CheckAction, string>>;
  memoryUsed: string[];
}

/** 规则版的计划。没有经验时只做默认的静态检查——这正是用户纠正过的老毛病。 */
export function planChecks(kind: TaskKind, used: Memory[], correction: boolean, narrow: boolean): Plan {
  if (kind === 'edit_title' || narrow) return { planned: ['title_only'], why: { title_only: '你限定了只改标题' }, memoryUsed: [] };
  const planned: CheckAction[] = ['render', 'static_inspect'];
  const why: Plan['why'] = { render: '默认', static_inspect: '默认' };
  const memoryUsed: string[] = [];
  if (correction) {
    for (const a of DYNAMIC) {
      planned.push(a);
      why[a] = '你刚指出只看截图不算检查';
    }
  }
  for (const m of used) {
    for (const a of m.checks ?? []) {
      if (!planned.includes(a)) {
        planned.push(a);
        why[a] = `经验「${m.title}」`;
      }
    }
    if (m.checks?.length) memoryUsed.push(m.id);
  }
  return { planned, why, memoryUsed };
}

/** 模型提的计划只能从允许的动作里选；限定范围时不许扩大 */
export function sanitizePlan(raw: unknown, narrow: boolean): CheckAction[] | null {
  if (!Array.isArray(raw)) return null;
  const allowed = new Set<CheckAction>(['render', 'static_inspect', ...DYNAMIC, 'title_only']);
  const plan = raw.filter((x): x is CheckAction => typeof x === 'string' && allowed.has(x as CheckAction));
  if (narrow) return plan.includes('title_only') ? ['title_only'] : ['title_only'];
  return plan.length ? Array.from(new Set(plan)) : null;
}

function read(env: VirtualEnv, app: ReturnType<typeof mountTimer>, log: string[], note: string) {
  const v = app.display();
  log.push(`${note} → 读数 ${v}（虚拟时间 ${(env.t / 1000).toFixed(1)} 秒）`);
  return v;
}

export function runCheck(src: TimerSource, action: CheckAction): CheckFinding {
  const env = new VirtualEnv();
  const log: string[] = [];
  const app = mountTimer(src, env);
  switch (action) {
    case 'render':
      log.push(`页面打开，标题「${app.title}」，按钮：${app.buttons.join('、')}`);
      return { action, label: ACTION_TEXT[action], expected: '页面能打开', actual: '能打开', pass: true, log };
    case 'static_inspect': {
      const v = read(env, app, log, '刚打开');
      const ok = app.buttons.length === 3 && v === '0.0' && app.title.length > 0;
      return { action, label: ACTION_TEXT[action], expected: '有标题、三个按钮、读数 0.0', actual: `标题「${app.title}」，${app.buttons.length} 个按钮，读数 ${v}`, pass: ok, log };
    }
    case 'run_pause_resume': {
      app.press('开始');
      log.push('按「开始」');
      env.advance(3000);
      read(env, app, log, '快进 3 秒');
      app.press('暂停');
      log.push('按「暂停」');
      env.advance(2000);
      const paused = read(env, app, log, '暂停中再等 2 秒');
      app.press('开始');
      log.push('按「开始」恢复');
      env.advance(2000);
      const resumed = read(env, app, log, '恢复后快进 2 秒');
      const pass = paused === '3.0' && resumed === '5.0';
      return { action, label: ACTION_TEXT[action], expected: '暂停时停在 3.0，恢复 2 秒后是 5.0', actual: `暂停时 ${paused}，恢复后 ${resumed}`, pass, log };
    }
    case 'run_double_start': {
      app.press('开始');
      log.push('按「开始」');
      env.advance(100);
      app.press('开始');
      log.push('0.1 秒后又按了一次「开始」（手快连点）');
      env.advance(2900);
      const v = read(env, app, log, '一共过了 3 秒');
      const n = parseFloat(v);
      const pass = n >= 2.9 && n <= 3.1;
      return { action, label: ACTION_TEXT[action], expected: '过了 3 秒就显示 3.0', actual: `显示 ${v}${pass ? '' : '：重复计时了'}`, pass, log };
    }
    case 'run_exit_reopen': {
      app.press('开始');
      log.push('按「开始」');
      env.advance(2000);
      read(env, app, log, '快进 2 秒');
      app.unmount();
      env.killTimers();
      log.push('退出页面（进程结束）');
      env.advance(1000);
      const again = mountTimer(src, env);
      const v = read(env, again, log, '1 秒后重新打开');
      const n = parseFloat(v);
      const pass = n >= 2.0;
      return { action, label: ACTION_TEXT[action], expected: '重新打开后进度还在（不少于 2.0）', actual: `显示 ${v}${pass ? '' : '：进度丢了'}`, pass, log };
    }
    case 'title_only': {
      log.push(`标题现在是「${app.title}」`);
      return { action, label: ACTION_TEXT[action], expected: '标题已改', actual: app.title, pass: true, log };
    }
  }
}

export interface RunInput {
  taskText: string;
  projectId: string;
  conversationId: string;
  src: TimerSource;
  plan: Plan;
  runtime: boolean;
  planner: 'rules' | 'model';
  now: number;
  /** 编辑任务改完后的版本 */
  edited?: { before: TimerSource; after: TimerSource };
}

export function runPlan(input: RunInput): CheckReport {
  const findings: CheckFinding[] = [];
  const unverified: string[] = [];
  for (const a of input.plan.planned) {
    const dynamic = DYNAMIC.includes(a);
    if (dynamic && !input.runtime) {
      unverified.push(ACTION_TEXT[a]);
      continue;
    }
    findings.push(runCheck(input.src, a));
  }
  const ranDynamic = findings.some((f) => DYNAMIC.includes(f.action));
  const failed = findings.filter((f) => !f.pass);
  let verdict: CheckReport['verdict'];
  let summary: string;
  if (input.edited) {
    verdict = 'edited';
    const before = sourceLines(input.edited.before);
    const after = sourceLines(input.edited.after);
    const changed = after.filter((l, i) => l !== before[i]).length;
    summary = `只改了标题：「${input.edited.before.title}」→「${input.edited.after.title}」。其他 ${after.length - changed} 行没动。`;
  } else if (failed.length) {
    verdict = 'not_ready';
    summary = `还不能交付：${failed.map((f) => `${f.label.replace(/^运行：/, '')}——${f.actual}`).join('；')}。`;
  } else if (!ranDynamic) {
    verdict = unverified.length ? 'unverified' : 'ready';
    summary = unverified.length
      ? `静态画面没问题，但没有运行环境，下面几项没法确认：${unverified.join('；')}。`
      : '看起来可以交付：标题、三个按钮和初始读数都在。（只看了静态画面，没有运行。）';
  } else {
    verdict = 'ready';
    summary = '可以交付：静态画面正常，运行检查也都通过了。';
  }
  return {
    id: uid('r'),
    projectId: input.projectId,
    taskText: input.taskText,
    version: input.src.version,
    memoryUsed: input.plan.memoryUsed,
    planned: input.plan.planned,
    findings,
    unverified,
    verdict,
    summary,
    planner: input.planner,
    runtime: input.runtime,
    createdAt: input.now,
    conversationId: input.conversationId,
  };
}

export const STATIC_VS_DYNAMIC = {
  staticCan: '静态截图能确认：标题文字、按钮有没有、初始读数、排版。',
  staticCannot: '需要运行才能确认：暂停后是否停住、恢复后是否接着走、连点会不会重复计时、退出重开会不会丢进度。',
};

/** 修复：v2 → v3（标题保持不变） */
export function fixTimer(src: TimerSource): TimerSource {
  return { version: 'v3', title: src.title };
}

export function retitle(src: TimerSource, title: string): TimerSource {
  return { ...src, title };
}
