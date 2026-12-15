// 回想卡：从这节课的真实记录生成，可编辑，能追溯到原材料。

import type { AppState, Idea, RecallCard, Session, Work } from './types';
import { uid } from './ids';
import { LESSON1, RECALL_ANSWER } from './lesson1';
import { search, type SearchDoc } from './text';

export function cardFromLesson1(session: Session, ideas: Idea[], now: number): RecallCard {
  const mine = session.turns.filter((t) => t.who === 'me').map((t) => t.text);
  const first = session.firstUtterance ?? mine[0] ?? '';
  const pending = ideas.filter((i) => session.ideaIds.includes(i.id));
  const myExplain = mine.filter((t) => t !== first).slice(-1)[0];
  return {
    id: uid('c'),
    sessionId: session.id,
    lessonId: LESSON1.id,
    projectId: 'p_carts',
    title: '什么时候看速度，什么时候看用时',
    question: '装配台等着用第一份零件，派哪辆车？（甲 12 米 · 6 秒；乙 20 米 · 8 秒）',
    myWords: myExplain && myExplain !== first ? `第一句：「${first}」；后来：「${myExplain}」` : `「${first}」`,
    rule: '想知道谁先到，比用时；用时 = 路程 ÷ 速度。只有路程一样时，速度快的才一定先到。',
    signals: '题目问「谁先到、谁先完成、来不来得及」，而两边的路程或工作量不一样。',
    howTo: '先读出（或算出）各自的用时，再比较；路程一样时可以直接比速度。',
    misuse: '路程不同时只比速度；或者题目只问「一共多少」时也去做除法。',
    counterexample: '同一条 20 米路线：甲每秒 2 米要 10 秒，乙每秒 2.5 米要 8 秒——这时选择反过来，速度快的乙先到。',
    toVerify: pending.length ? pending.map((i) => `${i.text}（${i.howToTest}）`).join('；') : '真实小车会加速、转弯会减速：用手机计时测一辆玩具车，看看模拟里的「全程匀速」离现实有多远。',
    source: `第一课 ${LESSON1.title} · 材料 ${LESSON1.materialVersion}`,
    materialVersion: LESSON1.materialVersion,
    recallQuestion: '两条路线不一样长时，想知道谁先到，该比什么？',
    recallAnswer: RECALL_ANSWER,
    createdAt: now,
    updatedAt: now,
    edited: false,
  };
}

export function workFromLesson1(session: Session, state: AppState, now: number): Work {
  const attempts = session.attemptIds.map((id) => state.attempts[id]).filter(Boolean);
  const first = attempts.find((a) => a.itemId === 'L1.q1');
  const helps = session.helps.map((h) => h.text);
  const mine = session.turns.filter((t) => t.who === 'me').map((t) => t.text);
  return {
    id: uid('w'),
    kind: 'comparison_table',
    projectId: 'p_carts',
    sessionId: session.id,
    title: '派车决策记录：两种情况对比',
    question: '装配台等着第一份零件，派哪辆车？换成同一条路线后呢？',
    firstDraft: first ? `首答：「${first.text || first.choice}」` : '（没有首答）',
    basis: '情况一：甲 12 米 6 秒（每秒 2 米），乙 20 米 8 秒（每秒 2.5 米）→ 甲先到。\n情况二：同一条 20 米：甲 10 秒，乙 8 秒 → 乙先到。',
    modifications: mine.slice(1).map((text) => ({ at: now, text })),
    myContribution: mine.length ? `我的判断与解释：${mine.map((t) => `「${t}」`).join(' → ')}` : '只看了讲解，没有作答',
    aiContribution: helps.length ? `导师提供了材料与模拟；给过的帮助：${helps.join('；')}` : '导师提供了材料与模拟，没有给提示',
    result: '结论：比谁先到看用时；路程一样时才能只看速度。',
    unresolved: session.ideaIds.map((id) => state.ideas[id]?.text).filter(Boolean).join('；') || '模拟假设全程匀速，真实小车待测。',
    independent: attempts.some((a) => a.process === 'independent' && a.outcome === 'correct_reasoned'),
    target: { kind: 'session', id: session.id },
    createdAt: now,
    updatedAt: now,
  };
}

/** 一句话找回：“上次有个挺好的想法，我忘了叫什么” */
export function findBack(state: AppState, query: string) {
  const docs: SearchDoc[] = [
    ...Object.values(state.cards).map((c) => ({
      id: c.id,
      kind: 'card',
      title: c.title,
      text: [c.question, c.myWords, c.rule, c.signals, c.howTo, c.misuse, c.counterexample, c.toVerify].join('。'),
    })),
    ...Object.values(state.works).map((w) => ({ id: w.id, kind: 'work', title: w.title, text: [w.question, w.firstDraft, w.result, w.myContribution, w.unresolved].join('。') })),
    ...Object.values(state.ideas).map((i) => ({ id: i.id, kind: 'idea', title: i.text, text: `${i.myWords}。${i.howToTest}` })),
    ...Object.values(state.questions).map((q) => ({ id: q.id, kind: 'question', title: q.text.slice(0, 20), text: `${q.text}。${q.material}` })),
  ];
  // 回想卡是“那个想法”本身，同分时排在作品前面
  const weight: Record<string, number> = { card: 1.25, idea: 1.1, work: 1, question: 1 };
  return search(query, docs, 6)
    .map((d) => ({ ...d, score: d.score * (weight[d.kind] ?? 1) }))
    .sort((a, b) => b.score - a.score);
}
