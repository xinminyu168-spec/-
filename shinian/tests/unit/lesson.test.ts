import { describe, it, expect } from 'vitest';
import { Store } from '../../src/core/store';
import { interpret, CART_VOCAB } from '../../src/core/interpret';
import { interpretContext, STEPS, stepOptions, promptLeaks, type StepId } from '../../src/core/lesson1';
import { makeScene, readout, pointAtMeters, metersAt } from '../../src/core/sim';
import { levelsFor } from '../../src/core/evidence';
import { MemKV } from './memkv';

function say(store: Store, sid: string, text: string) {
  const s = store.state.sessions[sid];
  const interp = interpret(text, interpretContext(s.stepId as StepId));
  return store.respond(sid, { kind: 'answer', text, via: 'typed', interp });
}

describe('离线理解', () => {
  const ctx = interpretContext('q1');
  it.each([
    ['乙，因为速度快', 'B', 'speed'],
    ['甲吧，6秒就到了', 'A', 'time'],
    ['派甲车', 'A', 'none'],
    ['不是乙，是甲，甲用时短', 'A', 'time'],
    ['选甲，路程短', 'A', 'distance'],
    ['我觉得是第一辆，感觉吧', 'A', 'guess'],
    ['甲比乙先到', 'A', 'time'],
    ['乙不行，派甲', 'A', 'none'],
  ])('“%s” → %s / %s', (text, choice, reason) => {
    const r = interpret(text, ctx);
    expect(r.intent).toBe('answer');
    expect(r.choice).toBe(choice);
    expect(r.reasonKind).toBe(reason);
  });
  it.each([
    ['先停', 'pause'],
    ['今天先到这里吧', 'pause'],
    ['以后都别提醒我了', 'stop_forever'],
    ['你判错了，我说的是甲', 'appeal'],
    ['先看演示', 'demo'],
    ['直接讲完整', 'full'],
    ['脑子空白', 'blank'],
    ['帮我检查一下', 'delegate'],
    ['教我怎么检查', 'learn'],
    ['载重会不会影响速度？', 'objection'],
    ['上次有个挺好的想法，我忘了叫什么', 'search'],
  ])('“%s” → %s', (text, intent) => {
    expect(interpret(text, ctx).intent).toBe(intent);
  });
  it('只摆两辆车的数、没说派哪辆时不替他选', () => {
    const r = interpret('乙要8秒，甲6秒', ctx);
    expect(r.intent).toBe('answer');
    expect(r.choice).toBeUndefined();
    expect(r.reasonKind).toBe('time');
  });
  it('两辆都派是组合回答', () => {
    const r = interpret('两辆都派吧', ctx);
    expect(r.combination).toBe(true);
  });
  it('第一句的具体细节可以被回应', () => {
    expect(interpret('乙，因为速度快', ctx).detail).toBe('速度快');
  });
  it('词表覆盖两辆车', () => {
    expect(Object.keys(CART_VOCAB)).toEqual(['A', 'B']);
  });
});

describe('模拟服从数据', () => {
  it('第 6 秒甲已到，乙走了 15 米还差 5 米', () => {
    const r = readout(makeScene('original'), 6);
    expect(r[0]).toMatchObject({ name: '甲', meters: 12, arrived: true });
    expect(r[1]).toMatchObject({ name: '乙', meters: 15, left: 5, arrived: false });
  });
  it('同一条 20 米：甲 10 秒、乙 8 秒，第 8 秒甲还差 4 米', () => {
    const s = makeScene('variant');
    expect(s.carts.map((c) => c.meters / c.speed)).toEqual([10, 8]);
    const r = readout(s, 8);
    expect(r[1].arrived).toBe(true);
    expect(r[0].left).toBe(4);
  });
  it('路线长度与米数成比例：乙路线像素长度是甲的 20/12', () => {
    const s = makeScene('original');
    expect(s.carts[1].route.length / s.carts[0].route.length).toBeCloseTo(20 / 12, 3);
  });
  it('终点在装配台', () => {
    const s = makeScene('original');
    const endA = pointAtMeters(s.carts[0].route, 12);
    const endB = pointAtMeters(s.carts[1].route, 20);
    expect(Math.hypot(endA.x - endB.x, endA.y - endB.y)).toBeLessThan(0.5);
    expect(metersAt(s.carts[1], 100)).toBe(20);
  });
});

describe('T01 不能靠外观猜答案', () => {
  it('选项文字等长，提示语不漏答案', () => {
    for (const id of Object.keys(STEPS) as StepId[]) {
      const lens = new Set(STEPS[id].options.map((o) => o.label.length));
      expect(lens.size).toBeLessThanOrEqual(1);
      expect(promptLeaks(id)).toBe(false);
    }
  });
  it('正确选项的位置随会话变化', () => {
    const positions = new Set<number>();
    for (let seed = 1; seed < 40; seed++) positions.add(stepOptions(STEPS.q1, seed).findIndex((o) => o.id === 'A'));
    expect(positions.size).toBe(3);
  });
  it('课题标题不透露方法', () => {
    expect(STEPS.q1.prompt).not.toMatch(/用时|速度/);
  });
});

describe('T02 同一题六种回答各有合适的下一步', () => {
  const fresh = () => {
    const st = new Store('test');
    const s = st.startLesson(7);
    return { st, sid: s.id };
  };
  it('正确且有依据 → 换条件', () => {
    const { st, sid } = fresh();
    say(st, sid, '甲，它6秒就到了，乙要8秒');
    const s = st.state.sessions[sid];
    expect(s.stepId).toBe('q2');
    expect(s.sim.scene).toBe('variant');
    const a = Object.values(st.state.attempts)[0];
    expect(a).toMatchObject({ outcome: 'correct_reasoned', process: 'independent', isFirst: true });
    expect(s.turns.some((t) => t.text.includes('6秒就到了'))).toBe(true);
  });
  it('只猜中结论 → 追问一个关键依据，不算独立首答', () => {
    const { st, sid } = fresh();
    say(st, sid, '甲');
    expect(st.state.sessions[sid].stepId).toBe('q1_reason');
    say(st, sid, '因为甲用的时间短');
    expect(st.state.sessions[sid].stepId).toBe('q2');
    const lv = levelsFor(st.state, 'arrival-compare');
    expect(lv.find((l) => l.key === 'independent')!.status).toBe('not_yet');
    expect(lv.find((l) => l.key === 'understood')!.status).toBe('yes');
  });
  it('合理异议 → 说明假设、存成待验证想法、仍停在原题', () => {
    const { st, sid } = fresh();
    say(st, sid, '载重会不会影响速度？');
    const s = st.state.sessions[sid];
    expect(s.stepId).toBe('q1');
    expect(Object.values(st.state.ideas)).toHaveLength(1);
    expect(Object.values(st.state.ideas)[0].howToTest).toMatch(/玩具车/);
  });
  it('答偏 → 在第 6 秒定格', () => {
    const { st, sid } = fresh();
    const r = say(st, sid, '乙，因为速度快');
    const s = st.state.sessions[sid];
    expect(s.stepId).toBe('q1_retry');
    expect(s.sim.freezeAt).toBe(6);
    expect(r.effects).toContainEqual(expect.objectContaining({ type: 'sim', freezeAt: 6 }));
    expect(s.turns.some((t) => t.text.startsWith('你抓住了速度。我们在第 6 秒按下暂停'))).toBe(true);
  });
  it('想看示范 → 记录帮助后把下一题还给我', () => {
    const { st, sid } = fresh();
    say(st, sid, '先看演示');
    const s = st.state.sessions[sid];
    expect(s.helps.map((h) => h.kind)).toContain('demo');
    expect(s.stepId).toBe('q2');
  });
  it('想暂停 → 保存、不再前进', () => {
    const { st, sid } = fresh();
    say(st, sid, '先停');
    expect(st.state.sessions[sid].status).toBe('paused');
    // 打了半句，点「先停」：半句话留着
    st.respond(sid, { kind: 'action', action: 'resume', text: '', via: 'tapped' });
    st.saveDraft(sid, '乙更快所以');
    st.respond(sid, { kind: 'action', action: 'pause', text: '', via: 'tapped' });
    const s = st.state.sessions[sid];
    expect(s.status).toBe('paused');
    expect(s.stepId).toBe('q1');
    expect(s.draft).toBe('乙更快所以'); // 没发出的半句话留着
    expect(st.state.reminders.pausedDay).toBeTruthy();
    st.respond(sid, { kind: 'action', action: 'resume', text: '', via: 'tapped' });
    expect(st.state.sessions[sid].draft).toBe('乙更快所以');
  });
  it('换了题或发出去之后，旧草稿才清掉', () => {
    const { st, sid } = fresh();
    st.saveDraft(sid, '乙更快所以');
    st.respond(sid, { kind: 'action', action: 'demo', text: '', via: 'tapped' });
    expect(st.state.sessions[sid].stepId).toBe('q2');
    expect(st.state.sessions[sid].draft).toBe('');
    st.saveDraft(sid, '乙');
    say(st, sid, '乙，路一样长，乙更快');
    expect(st.state.sessions[sid].draft).toBe('');
  });
  it('只摆事实没选 → 不记作答，接着问派哪辆', () => {
    const { st, sid } = fresh();
    say(st, sid, '乙要8秒，甲6秒');
    const s = st.state.sessions[sid];
    expect(s.stepId).toBe('q1');
    expect(Object.keys(st.state.attempts)).toHaveLength(0);
    expect(s.turns.at(-1)!.text).toContain('你派哪辆车');
  });
  it('用户不回复时不会自己跳到下一题', () => {
    const { st, sid } = fresh();
    st.advanceClock(3 * 24 * 3600_000);
    st.tickReminders();
    expect(st.state.sessions[sid].stepId).toBe('q1');
    expect(Object.keys(st.state.attempts)).toHaveLength(0);
  });
  it('重复提交不会重复记作答', () => {
    const { st, sid } = fresh();
    say(st, sid, '乙');
    const r2 = say(st, sid, '乙');
    // 第二次已在新的一步，签名不同；在同一步连点才算重复
    expect(r2.duplicate).toBeFalsy();
    const st2 = new Store('test');
    const s2 = st2.startLesson(3);
    st2.respond(s2.id, { kind: 'action', action: 'pause', text: '', via: 'tapped' });
    const dup = st2.respond(s2.id, { kind: 'action', action: 'pause', text: '', via: 'tapped' });
    expect(dup.duplicate).toBe(true);
  });
});

describe('换到新的一步时，新题目一定说出来', () => {
  // 曾经出过错：分支里说的话落在了会话的另一份副本上，第二题的题目和示范都没显示
  const paths: [string, (st: Store, sid: string) => void][] = [
    ['答对有依据', (st, sid) => say(st, sid, '甲，它6秒就到了，乙要8秒')],
    ['先看示范', (st, sid) => st.respond(sid, { kind: 'action', action: 'demo', text: '', via: 'tapped' })],
    ['讲透', (st, sid) => st.respond(sid, { kind: 'action', action: 'full', text: '', via: 'tapped' })],
    ['只猜中再补依据', (st, sid) => { say(st, sid, '甲'); say(st, sid, '因为甲用的时间短'); }],
    ['答偏后改对', (st, sid) => { say(st, sid, '乙，因为速度快'); say(st, sid, '甲已经到了'); }],
    ['一路做到收尾', (st, sid) => { say(st, sid, '乙，因为速度快'); say(st, sid, '甲已经到了'); say(st, sid, '乙，路一样长，乙更快'); }],
  ];
  it.each(paths)('%s', (_name, run) => {
    const st = new Store('test');
    const sid = st.startLesson(4).id;
    const seen = new Set<string>([st.state.sessions[sid].stepId]);
    const before = st.state.sessions[sid].turns.length;
    run(st, sid);
    const s = st.state.sessions[sid];
    expect(seen.has(s.stepId)).toBe(false);
    const said = s.turns.filter((t) => t.who === 'tutor').map((t) => t.text).join('\n');
    expect(s.turns.length).toBeGreaterThan(before + 1);
    expect(said).toContain(STEPS[s.stepId as StepId].prompt.slice(0, 12));
  });
  it('示范的讲解本身也在对话里', () => {
    const st = new Store('test');
    const sid = st.startLesson(4).id;
    st.respond(sid, { kind: 'action', action: 'demo', text: '', via: 'tapped' });
    expect(st.state.sessions[sid].turns.some((t) => t.text.startsWith('我示范一遍') && (t.layers?.length ?? 0) === 3)).toBe(true);
  });
});

describe('完整一课：答偏 → 定格 → 自己改对 → 突破', () => {
  it('留下回想卡、作品和复习安排', () => {
    const st = new Store('test');
    const s = st.startLesson(11);
    say(st, s.id, '乙，因为速度快');
    say(st, s.id, '甲已经到了');
    expect(st.state.sessions[s.id].stepId).toBe('q2');
    const r = say(st, s.id, '乙，路一样长，乙更快');
    expect(r.effects).toContainEqual({ type: 'celebrate', kind: 'breakthrough' });
    const cards = Object.values(st.state.cards);
    expect(cards).toHaveLength(1);
    expect(cards[0].myWords).toContain('乙，因为速度快');
    expect(cards[0].toVerify.length).toBeGreaterThan(5);
    expect(Object.values(st.state.works)).toHaveLength(1);
    const review = Object.values(st.state.reviews)[0];
    expect(review.kind).toBe('recall');
    expect(review.dueAt).toBeGreaterThan(st.now());
  });
});

describe('T03 半句话退出、进程结束、重开后恢复', () => {
  it('原材料、草稿、提示、当前问题都在', async () => {
    const kv = new MemKV();
    const a = new Store('test', Date.now(), kv);
    await a.load();
    const s = a.startLesson(5);
    say(a, s.id, '乙，因为速度快');
    a.saveDraft(s.id, '第6秒的时候乙还');
    await a.flush();
    // 进程结束：新实例从同一存储读
    const b = new Store('test', Date.now(), kv);
    await b.load();
    const r = b.state.sessions[s.id];
    expect(r.draft).toBe('第6秒的时候乙还');
    expect(r.stepId).toBe('q1_retry');
    expect(r.sim.freezeAt).toBe(6);
    expect(r.helps.map((h) => h.kind)).toEqual(['pause_frame']);
    expect(Object.values(b.state.attempts)[0].text).toBe('乙，因为速度快');
  });
  it('跨过两个提醒周期仍不重置、不补债、不扣分', () => {
    const st = new Store('test');
    st.setReminders({ evening: { on: true, time: '20:30' } });
    const s = st.startLesson(5);
    say(st, s.id, '先停');
    const attemptsBefore = Object.keys(st.state.attempts).length;
    st.advanceClock(2 * 24 * 3600_000 + 3600_000);
    const rem = st.tickReminders();
    expect(rem.length).toBeLessThanOrEqual(1); // 最多今天一条，没有补发
    expect(st.state.sessions[s.id].stepId).toBe('q1');
    expect(Object.keys(st.state.attempts).length).toBe(attemptsBefore);
  });
});

describe('T04 看过答案后复述', () => {
  it('能留下成果，但不记为独立首答', () => {
    const st = new Store('test');
    const s = st.startLesson(9);
    st.respond(s.id, { kind: 'action', action: 'full', text: '', via: 'tapped' });
    say(st, s.id, '乙，因为路一样长，乙速度快');
    const q2 = Object.values(st.state.attempts).find((a) => a.itemId === 'L1.q2')!;
    expect(q2.outcome).toBe('correct_reasoned');
    expect(q2.process).toBe('after_answer');
    const lv = levelsFor(st.state, 'arrival-compare');
    expect(lv.find((l) => l.key === 'independent')!.status).toBe('not_yet');
    expect(Object.values(st.state.cards)).toHaveLength(1);
  });
  it('“这句其实是我照着念的”可以更正', () => {
    const st = new Store('test');
    const s = st.startLesson(9);
    say(st, s.id, '甲，6秒就到了');
    const a = Object.values(st.state.attempts)[0];
    expect(levelsFor(st.state, 'arrival-compare').find((l) => l.key === 'independent')!.status).toBe('yes');
    st.markTranscribed(a.id, true);
    expect(levelsFor(st.state, 'arrival-compare').find((l) => l.key === 'independent')!.status).toBe('not_yet');
    expect(st.state.attempts[a.id].revisions).toHaveLength(1);
  });
});

describe('T05 AI 误评时凭材料申诉', () => {
  it('更正判分、能力记录和复习，旧依据留在修订里', () => {
    const st = new Store('test');
    const s = st.startLesson(2);
    // 模拟一次理解错误：学习者说的是甲，理解成了乙
    st.respond(s.id, { kind: 'answer', text: '不选乙，选甲，6秒到', via: 'typed', interp: { intent: 'answer', choice: 'B', reasonKind: 'time', source: 'model' } });
    const a = Object.values(st.state.attempts)[0];
    expect(a.outcome).toBe('wrong');
    const res = st.appeal(a.id, 'A', '我说的是甲');
    expect(res.changed).toBe(true);
    const fixed = st.state.attempts[a.id];
    expect(fixed.outcome).toBe('correct_reasoned');
    expect(fixed.revisions.map((r) => r.field)).toEqual(['choice', 'outcome']);
    expect(fixed.revisions[1].from).toBe('wrong');
    expect(levelsFor(st.state, 'arrival-compare').find((l) => l.key === 'understood')!.status).toBe('yes');
  });
  it('原话里没有的意思不能事后改口', () => {
    const st = new Store('test');
    const s = st.startLesson(2);
    say(st, s.id, '乙，因为速度快');
    const a = Object.values(st.state.attempts)[0];
    expect(st.appeal(a.id, 'A', '').changed).toBe(false);
  });
});
