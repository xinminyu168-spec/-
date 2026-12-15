// 看得出究竟学会了什么：五类证据分开展示，每条都能点回作答原貌。
// 完成次数、阅读时长、一次猜对、看过示范后的复述，都不能升级为“能独立做”。

import type { Attempt, AppState, ProcessLabel } from './types';
import { DAY } from './clock';

export type LevelKey = 'understood' | 'independent' | 'retained' | 'transfer' | 'real';

export interface Level {
  key: LevelKey;
  title: string;
  status: 'yes' | 'not_yet' | 'unknown';
  summary: string;
  attemptIds: string[];
  /** 证据只支持这个范围 */
  scope: string;
}

export const PROCESS_TEXT: Record<ProcessLabel, string> = {
  independent: '独立完成',
  prompted: '被追问了理由',
  with_clue: '得到线索后',
  after_method: '看过方法后',
  after_answer: '看过答案或示范后',
  ai_did: 'AI 代做',
  transcribed: '转写或照着念',
  unknown: '过程未知',
};

export const OUTCOME_TEXT: Record<Attempt['outcome'], string> = {
  correct_reasoned: '对，理由成立',
  correct_unreasoned: '结论对，缺理由',
  wrong: '答偏',
  partial: '部分对',
  no_response: '没有回应',
  set_aside: '暂时放下',
  objection: '提出异议',
};

/** 有效作答：不算被标为照着念的、被更正作废的 */
function effective(a: Attempt): ProcessLabel {
  if (a.selfMarkedTranscribed) return 'transcribed';
  return a.process;
}

const INDEPENDENT_OK: ProcessLabel[] = ['independent'];

export function levelsFor(state: AppState, family: string): Level[] {
  const all = Object.values(state.attempts)
    .filter((a) => a.family === family)
    .sort((a, b) => a.createdAt - b.createdAt);
  const lesson = all.filter((a) => a.mode === 'lesson');
  const retest = all.filter((a) => a.mode === 'retest');

  // 当下理解：讲解或提示之后，能用自己的话说出成立的理由（AI 代做、照念不算）
  const understood = all.filter((a) => a.outcome === 'correct_reasoned' && !['ai_did', 'transcribed'].includes(effective(a)));
  // 能独立做：作答前没有任何帮助、结论和理由都成立。只被追问理由不算独立首答。
  const indep = all.filter((a) => a.outcome === 'correct_reasoned' && INDEPENDENT_OK.includes(effective(a)) && a.itemId !== 'L1.recall');
  // 隔时仍能做：距离第一次学习至少隔了 20 小时，换了数字的复测，同组主题与反例都答对
  const firstLearn = lesson[0]?.createdAt;
  const groups = new Map<string, Attempt[]>();
  for (const a of retest) {
    if (!a.groupId) continue;
    groups.set(a.groupId, [...(groups.get(a.groupId) ?? []), a]);
  }
  const retainedIds: string[] = [];
  const transferIds: string[] = [];
  let retainedSimulated = false;
  for (const [, g] of groups) {
    const late = firstLearn !== undefined && g[0].createdAt - firstLearn >= 20 * 60 * 60 * 1000;
    const ok = (id: string) => g.find((a) => a.itemId === id && a.outcome !== 'wrong' && a.outcome !== 'no_response' && a.outcome !== 'set_aside' && effective(a) === 'independent' && isCorrect(a));
    const same = ok('R.machine');
    const counter = ok('R.missing') && ok('R.total');
    if (late && same && (ok('R.missing') || ok('R.total'))) {
      retainedIds.push(...g.filter((a) => a.itemId === 'R.machine' || a.itemId === 'R.missing' || a.itemId === 'R.total').map((a) => a.id));
      if (g.some((a) => a.simulated)) retainedSimulated = true;
    }
    const pumps = ok('R.pumps');
    if (pumps && counter) transferIds.push(...g.filter((a) => ['R.pumps', 'R.missing', 'R.total'].includes(a.itemId)).map((a) => a.id));
  }
  const realWorks = Object.values(state.works).filter((w) => w.kind === 'experiment_record' && w.result.trim().length > 0);

  const levels: Level[] = [
    {
      key: 'understood',
      title: '当下理解',
      status: understood.length ? 'yes' : 'not_yet',
      summary: understood.length ? `有 ${understood.length} 次能说出成立的理由（含得到提示后）` : '还没有说出成立理由的作答',
      attemptIds: understood.map((a) => a.id),
      scope: '只说明当时、在这份材料上想明白了',
    },
    {
      key: 'independent',
      title: '能独立做',
      status: indep.length ? 'yes' : 'not_yet',
      summary: indep.length ? `有 ${indep.length} 次没有任何提示就答对并说清理由` : '还没有无提示、带理由的首答',
      attemptIds: indep.map((a) => a.id),
      scope: '只说明在同类材料上能独立判断',
    },
    {
      key: 'retained',
      title: '隔时仍能做',
      status: retainedIds.length ? 'yes' : firstLearn ? 'not_yet' : 'unknown',
      summary: retainedIds.length
        ? `隔了一段时间，换数字、撤掉提示后仍答对${retainedSimulated ? '（测试时间是模拟推进的）' : ''}`
        : firstLearn
          ? '还没到复测，或复测没过'
          : '还没开始',
      attemptIds: retainedIds,
      scope: '只说明隔了这么久、在换过的数字上还会',
    },
    {
      key: 'transfer',
      title: '跨领域能选对方法',
      status: transferIds.length ? 'yes' : 'not_yet',
      summary: transferIds.length ? '在没教过的领域答对，并认出了缺条件和不该用这个方法的题' : '还需要一道新领域的题和两道反例都答对',
      attemptIds: transferIds,
      scope: '只说明在试过的这几个领域里能选对方法',
    },
    {
      key: 'real',
      title: '现实中用过',
      status: realWorks.length ? 'yes' : 'not_yet',
      summary: realWorks.length ? `有 ${realWorks.length} 份真实测量记录` : '还没有真实使用的记录（比如用手机计时测一辆玩具车）',
      attemptIds: [],
      scope: '以记录里写明的真实情境为限',
    },
  ];
  return levels;
}

export function isCorrect(a: Attempt): boolean {
  return a.outcome === 'correct_reasoned' || a.outcome === 'correct_unreasoned';
}

/** 复测打分：程序按标准答案判 */
export function gradeChoice(correct: string, choice: string | undefined, reason: string): Attempt['outcome'] {
  if (!choice) return 'no_response';
  if (choice !== correct) return 'wrong';
  return reason.trim().length >= 2 ? 'correct_reasoned' : 'correct_unreasoned';
}

export const RETAIN_GAP = 20 * 60 * 60 * 1000;
export const ONE_DAY = DAY;
