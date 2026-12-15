// 样例档案：走一遍首课、两份练习和一次隔天复测，让人不用自己答题就能看到各页满了是什么样。
// 只能写进“样例”档案，绝不写进本人档案。

import type { Store } from './store';
import { interpret } from './interpret';
import { interpretContext, type StepId } from './lesson1';

const HOUR = 60 * 60 * 1000;

export function seedSample(store: Store): boolean {
  if (store.state.meta.profileId !== 'sample') return false;
  if (Object.keys(store.state.sessions).length) return false;
  const s = store.startLesson(11);
  const say = (text: string) => {
    const step = store.state.sessions[s.id].stepId as StepId;
    store.respond(s.id, { kind: 'answer', text, via: 'dictated', interp: interpret(text, interpretContext(step)) });
  };
  say('乙吧，因为乙速度快');
  say('哦，甲已经到了，乙还差五米');
  say('乙，路一样长了，乙每秒走得多');
  store.respond(s.id, { kind: 'action', action: 'recall_answer', text: '比谁用的时间短，用时短的先到', via: 'dictated' });

  store.submitNotice({ flagged: ['s4'], edits: { s4: '仅限预约者本人凭身份证领取，每人限领一份。' }, firstVerdict: 'fix' });

  store.advanceClock(2 * HOUR);
  store.coastSay('近处水是浅绿的，再往外有一条白浪，外面是深蓝');
  store.coastGuess(78);

  const text = '我让你检查，不要再考我。上次只看一张截图就说完成了';
  store.runDelegate(text, store.prepareDelegate(text));
  store.saveExperience(text, 'user');

  // 隔天复测：撤掉提示、换数字
  store.advanceClock(26 * HOUR);
  const g = store.startRetest();
  for (const item of g.items) {
    const reason = item.role === 'missing_info' ? '没说每批多少件，算不出来' : item.role === 'total_only' ? '只问一共多少，直接加起来' : '比谁用时短';
    store.answerRetestItem(g.id, item.id, item.correct, reason);
  }
  store.finishRetest(g.id);
  store.setMeta({ likes: [{ id: 'lk_sample', text: '拖着实验台看两辆车怎么走', status: 'confirmed', at: store.now() }] });
  return true;
}
