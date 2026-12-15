// 应用状态中心：所有变化都经过这里，记录哪些条目改了，交给存储层逐条保存。
// 学习状态只由这里的程序逻辑更新；模型只提供理解和措辞建议。

import type {
  AppState,
  Attempt,
  CheckReport,
  CollectionName,
  Idea,
  Interpretation,
  Memory,
  MemoryApplies,
  OwnQuestion,
  ProfileId,
  RecallCard,
  ReminderSettings,
  RetestGroup,
  ReviewItem,
  Session,
  SingletonName,
  Work,
} from './types';
import { COLLECTIONS, SINGLETONS } from './types';
import { makeClock, localDay, type Clock } from './clock';
import { uid, seedFrom } from './ids';
import { emptyState, exportBackup, importBackup, keyFields, migrate } from './backup';
import { step, newLessonSession, LESSON1, type LessonInput, type Effect, STEPS, type StepId } from './lesson1';
import { cardFromLesson1, workFromLesson1 } from './cards';
import { nextInterval, dueAt } from './scheduler';
import { buildRetest, verifyItem } from './retest';
import { gradeChoice } from './evidence';
import { remindersNow, markFired, stopAll, snooze, type Reminder } from './reminders';
import { openSession, dueReviews } from './recommend';
import { retrieve, processCheckLesson, revise, seedMemories, isNarrowScope } from './memory';
import { classifyTask, planChecks, runPlan, fixTimer, retitle, type Plan } from './checker';
import { TIMER_V2, type TimerSource } from './timerPage';
import { findEmbeddedInstructions } from './text';
import { newCoast, coastSay, coastGuess, coastWork, type CoastState } from './coast';
import { checkNotice, noticeWork, NOTICE_VERSION, type NoticeAnswer, type NoticeCheck } from './notice';
import type { IntervalKey } from './types';

export interface KV {
  loadAll(): Promise<Record<string, unknown>>;
  put(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  clear(): Promise<void>;
  label: string;
}

type Listener = () => void;

export interface StoreEvent {
  type: 'effect' | 'toast' | 'reminder';
  effect?: Effect;
  text?: string;
  reminder?: Reminder;
}

export class Store {
  state: AppState;
  clock: Clock;
  conversationId: string;
  private listeners = new Set<Listener>();
  private eventListeners = new Set<(e: StoreEvent) => void>();
  private dirty = new Set<string>();
  private removed = new Set<string>();
  private kv?: KV;
  private flushTimer?: ReturnType<typeof setTimeout>;
  private heldSeed: string[] = [];
  version = 0;
  saving: 'idle' | 'saving' | 'error' = 'idle';

  constructor(profileId: ProfileId, now = Date.now(), kv?: KV) {
    this.state = emptyState(profileId, now);
    this.clock = makeClock(0);
    this.conversationId = uid('conv');
    this.kv = kv;
  }

  // ---------- 订阅 ----------
  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  onEvent(fn: (e: StoreEvent) => void) {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }
  emit(e: StoreEvent) {
    this.eventListeners.forEach((fn) => fn(e));
  }
  getState = () => this.state;
  private changed() {
    this.version++;
    this.listeners.forEach((fn) => fn());
    this.scheduleFlush();
  }

  now() {
    return this.clock.now();
  }
  get simulated() {
    return this.clock.simulated;
  }

  // ---------- 存取 ----------
  private put<C extends CollectionName>(coll: C, rec: AppState[C][string]) {
    const id = (rec as { id?: string; key?: string }).id ?? (rec as { key: string }).key;
    this.state = { ...this.state, [coll]: { ...this.state[coll], [id]: rec } };
    this.dirty.add(`${coll}/${id}`);
    this.removed.delete(`${coll}/${id}`);
  }
  private drop(coll: CollectionName, id: string) {
    const next = { ...this.state[coll] } as Record<string, unknown>;
    delete next[id];
    this.state = { ...this.state, [coll]: next };
    this.removed.add(`${coll}/${id}`);
    this.dirty.delete(`${coll}/${id}`);
  }
  private set<S extends SingletonName>(name: S, value: AppState[S]) {
    this.state = { ...this.state, [name]: value };
    this.dirty.add(name);
  }

  async load(): Promise<void> {
    if (!this.kv) return;
    const all = await this.kv.loadAll();
    const raw: Record<string, unknown> = {};
    for (const s of SINGLETONS) if (all[s]) raw[s] = all[s];
    for (const c of COLLECTIONS) raw[c] = {};
    for (const [key, value] of Object.entries(all)) {
      const slash = key.indexOf('/');
      if (slash < 0) continue;
      const coll = key.slice(0, slash) as CollectionName;
      if (!COLLECTIONS.includes(coll)) continue;
      (raw[coll] as Record<string, unknown>)[key.slice(slash + 1)] = value;
    }
    if (!raw.meta) {
      // 打开时不写：加载失败时写入初始内容可能盖掉已有存档。初始内容等第一次真正操作时一起保存。
      this.seedFresh();
      this.heldSeed = [...this.dirty];
      this.dirty.clear();
      this.changed();
      return;
    }
    const meta = raw.meta as AppState['meta'];
    this.state = migrate({ schemaVersion: meta.schemaVersion, data: raw });
    this.clock = makeClock(this.state.meta.profileId === 'me' ? 0 : this.state.meta.clockOffsetMs ?? 0);
    this.changed();
  }

  /** 新档案的初始内容：只放委托书里本人写明的偏好，不放模拟数据 */
  seedFresh() {
    const now = this.now();
    this.set('meta', { ...this.state.meta, createdAt: now });
    this.set('settings', this.state.settings);
    this.set('consent', this.state.consent);
    this.set('reminders', this.state.reminders);
    if (this.state.meta.profileId !== 'test') for (const m of seedMemories(now)) this.put('memories', m);
    this.put('projects', { id: 'p_carts', title: '送料小车', kind: 'lesson', createdAt: now, updatedAt: now });
    this.put('projects', { id: 'p_timer', title: '计时页（练习材料）', kind: 'practice', createdAt: now, updatedAt: now });
  }

  private scheduleFlush() {
    if (!this.kv) return;
    if (this.dirty.size && this.heldSeed.length) {
      for (const k of this.heldSeed) this.dirty.add(k);
      this.heldSeed = [];
    }
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => void this.flush(), 120);
  }

  async flush(): Promise<void> {
    if (!this.kv) return;
    const dirty = [...this.dirty];
    const removed = [...this.removed];
    this.dirty.clear();
    this.removed.clear();
    if (!dirty.length && !removed.length) return;
    this.saving = 'saving';
    try {
      for (const key of dirty) {
        const slash = key.indexOf('/');
        const value = slash < 0 ? this.state[key as SingletonName] : (this.state[key.slice(0, slash) as CollectionName] as Record<string, unknown>)[key.slice(slash + 1)];
        if (value !== undefined) await this.kv.put(key, value);
      }
      for (const key of removed) await this.kv.remove(key);
      this.saving = 'idle';
    } catch {
      this.saving = 'error';
      for (const k of dirty) this.dirty.add(k);
      for (const k of removed) this.removed.add(k);
    }
    this.listeners.forEach((fn) => fn());
  }

  // ---------- 课程 ----------
  startLesson(seed?: number): Session {
    const s = newLessonSession(this.now(), this.conversationId, this.simulated, seed);
    this.put('sessions', s);
    this.changed();
    return s;
  }

  saveDraft(sessionId: string, text: string) {
    const s = this.state.sessions[sessionId];
    if (!s || s.draft === text) return;
    this.put('sessions', { ...s, draft: text, draftAt: this.now(), updatedAt: this.now() });
    this.changed();
  }

  setSim(sessionId: string, patch: Partial<Session['sim']>) {
    const s = this.state.sessions[sessionId];
    if (!s) return;
    this.put('sessions', { ...s, sim: { ...s.sim, ...patch } });
    this.changed();
  }

  private lastSubmit = new Map<string, { text: string; at: number }>();

  /** 回答或动作。重复提交（同一步、同样内容、2 秒内）会被忽略，不会重复记作答。 */
  respond(sessionId: string, input: LessonInput): { effects: Effect[]; attempts: Attempt[]; duplicate?: boolean } {
    const s = this.state.sessions[sessionId];
    if (!s) return { effects: [], attempts: [] };
    const sig = `${s.stepId}|${input.kind}|${input.action ?? ''}|${input.optionId ?? ''}|${input.text.trim()}`;
    const last = this.lastSubmit.get(sessionId);
    const now = this.now();
    if (last && last.text === sig && now - last.at < 2000) return { effects: [], attempts: [], duplicate: true };
    this.lastSubmit.set(sessionId, { text: sig, at: now });

    const res = step(s, input, { now, simulated: this.simulated }, Object.values(this.state.attempts));
    this.put('sessions', res.session);
    for (const a of res.attempts) this.put('attempts', a);
    for (const i of res.ideas) this.put('ideas', i);
    for (const e of res.effects) this.applyEffect(res.session, e);
    this.changed();
    for (const e of res.effects) this.emit({ type: 'effect', effect: e });
    return { effects: res.effects, attempts: res.attempts };
  }

  private applyEffect(session: Session, e: Effect) {
    const now = this.now();
    if (e.type === 'pause_today') this.set('reminders', { ...this.state.reminders, pausedDay: localDay(now) });
    if (e.type === 'stop_reminders') this.set('reminders', stopAll(this.state.reminders));
    if (e.type === 'wrap') this.wrapLesson(session);
  }

  private wrapLesson(session: Session) {
    const now = this.now();
    if (Object.values(this.state.cards).some((c) => c.sessionId === session.id)) return;
    const ideas = Object.values(this.state.ideas);
    const card = cardFromLesson1(session, ideas, now);
    this.put('cards', card);
    const work = workFromLesson1(session, this.state, now);
    this.put('works', work);
    // 怎么学会的，决定下次什么时候、用什么方式再见面
    const mine = Object.values(this.state.attempts).filter((a) => a.sessionId === session.id);
    const independent = mine.some((a) => a.itemId === 'L1.q1' && a.process === 'independent' && a.outcome === 'correct_reasoned');
    const helped = session.helps.length > 0;
    const { interval, reason } = nextInterval({ prev: null, result: independent && !helped ? 'independent' : 'with_help' });
    const review: ReviewItem = {
      id: uid('rv'),
      cardId: card.id,
      family: LESSON1.family,
      dueAt: dueAt(now, interval, this.state.reminders),
      interval,
      kind: independent && !helped ? 'retest' : 'recall',
      history: [],
      status: 'scheduled',
      target: { kind: 'card', id: card.id },
      reason,
      createdAt: now,
    };
    this.put('reviews', review);
    // 喜欢做 / 做得好 分开记：做得好要有证据，喜欢做先记成推测
    if (independent) {
      this.set('meta', {
        ...this.state.meta,
        strengths: [...this.state.meta.strengths, { id: uid('st'), text: '比较快慢与先后：能独立判断谁先到', basis: '第一课首答独立答对并说清理由', at: now }],
      });
    }
  }

  markTranscribed(attemptId: string, value: boolean) {
    const a = this.state.attempts[attemptId];
    if (!a) return;
    const rev = { at: this.now(), field: 'process', from: a.selfMarkedTranscribed ? 'transcribed' : a.process, to: value ? 'transcribed' : a.process, reason: value ? '学习者更正：这句是照着念的' : '学习者撤回更正', by: 'user' as const };
    this.put('attempts', { ...a, selfMarkedTranscribed: value, revisions: [...a.revisions, rev] });
    this.changed();
  }

  /**
   * 申诉：凭材料核对。claimedChoice 是学习者说自己本来的意思。
   * 程序重新判分；若原判有误，修正作答记录、写入修订、调整复习安排，旧依据保留在修订里。
   */
  appeal(attemptId: string, claimedChoice: string, note: string): { changed: boolean; message: string } {
    const a = this.state.attempts[attemptId];
    if (!a) return { changed: false, message: '找不到这次作答' };
    const stepId = (a.stepId ?? 'q1') as StepId;
    const correctMap: Record<string, string> = { q1: 'A', q1_retry: 'A', q1_condition: 'B', q2: 'B', q2_retry: 'B' };
    const correct = correctMap[stepId];
    const now = this.now();
    // 原话里要能找到支持这个说法的字眼，防止事后改口
    const vocab: Record<string, RegExp> = { A: /甲|a车|第一辆/i, B: /乙|b车|第二辆/i, N: /条件|判断不了|缺/ };
    const supported = (vocab[claimedChoice] ?? /$^/).test(a.text) || a.interpretedBy === 'tap';
    if (!supported) {
      return { changed: false, message: '原话里找不到这个意思。你可以补充说明，或者把这一步重新作答——原记录会保留。' };
    }
    if (claimedChoice !== correct || a.choice === claimedChoice) {
      return { changed: false, message: claimedChoice === correct ? '记录里的选择和你说的一致，判分没有改变。' : '按原材料复算，这个选择仍然不对。你可以继续申诉，说明你看到的条件。' };
    }
    const outcome: Attempt['outcome'] = a.reasonKind === 'time' || (stepId.startsWith('q2') && a.reasonKind && a.reasonKind !== 'none' && a.reasonKind !== 'guess') ? 'correct_reasoned' : 'correct_unreasoned';
    const revisions = [
      ...a.revisions,
      { at: now, field: 'choice', from: a.choice ?? '', to: claimedChoice, reason: `申诉：${note || '理解错了原话'}`, by: 'appeal' as const },
      { at: now, field: 'outcome', from: a.outcome, to: outcome, reason: '按原材料和程序复算重新判分', by: 'appeal' as const },
    ];
    this.put('attempts', { ...a, choice: claimedChoice, outcome, revisions });
    // 受影响的复习：因为“答偏”而提前的安排，改回正常节奏
    for (const r of Object.values(this.state.reviews)) {
      if (r.family === a.family && r.status === 'scheduled' && r.interval !== '1d' && r.kind === 'recall') {
        const { interval, reason } = nextInterval({ prev: null, result: a.process === 'independent' ? 'independent' : 'with_help' });
        this.put('reviews', { ...r, interval, dueAt: dueAt(now, interval, this.state.reminders), reason: `申诉后重新安排：${reason}` });
      }
    }
    // 会话里补一条导师更正
    if (a.sessionId && this.state.sessions[a.sessionId]) {
      const s = this.state.sessions[a.sessionId];
      this.put('sessions', {
        ...s,
        turns: [...s.turns, { id: uid('t'), who: 'tutor', text: `我核对了原话「${a.text}」：你选的是${claimedChoice === 'A' ? '甲' : claimedChoice === 'B' ? '乙' : '缺条件'}，是对的，刚才我理解错了。作答记录和复习安排已经更正，旧的判定留在修订记录里。`, at: now, stepId: s.stepId, tone: 'note' }],
      });
    }
    this.changed();
    return { changed: true, message: '已更正：判分、能力记录和复习安排都改了，修订记录可查。' };
  }

  // ---------- 回想与复测 ----------
  answerRecall(reviewId: string, result: 'independent' | 'with_help' | 'failed' | 'skipped', tired = false) {
    const r = this.state.reviews[reviewId];
    if (!r) return;
    const now = this.now();
    const { interval, reason } = nextInterval({ prev: r.interval, result, tired });
    const entry = { at: now, result, tired, interval, reason, simulated: this.simulated };
    const nextKind: ReviewItem['kind'] = result === 'independent' ? 'retest' : 'recall';
    this.put('reviews', { ...r, history: [...r.history, entry], interval, kind: nextKind, dueAt: dueAt(now, interval, this.state.reminders), reason });
    this.changed();
    return { interval, reason };
  }

  /**
   * 到期回想：程序按卡片判定这次是否自己想起来（看过解法就算有帮助），
   * 原话留作一次回想作答，再按结果和疲劳选下一次间隔。
   */
  recallAnswer(reviewId: string, text: string, revealed: boolean, tired = false) {
    const r = this.state.reviews[reviewId];
    if (!r) return undefined;
    const card = this.state.cards[r.cardId];
    const now = this.now();
    const ok = !!text.trim() && (card?.lessonId === 'L1' || card?.sessionId ? /用时|时间|秒|谁先到/.test(text) : true);
    const result: 'independent' | 'with_help' | 'failed' | 'skipped' = !text.trim() ? (revealed ? 'with_help' : 'skipped') : revealed ? 'with_help' : ok ? 'independent' : 'failed';
    if (text.trim()) {
      const a: Attempt = {
        id: uid('a'),
        itemId: 'L1.recall',
        itemVersion: 'v1',
        family: r.family,
        domain: 'carts',
        mode: 'recall',
        allowedTools: ['回想'],
        text: text.trim(),
        via: 'typed',
        interpretedBy: 'rules',
        process: revealed ? 'after_answer' : 'independent',
        helpsBefore: revealed ? ['answer'] : [],
        outcome: ok ? 'correct_reasoned' : 'wrong',
        isFirst: false,
        createdAt: now,
        realDay: localDay(now),
        simulated: this.simulated,
        revisions: [],
      };
      this.put('attempts', a);
    }
    const out = this.answerRecall(reviewId, result, tired);
    return out ? { ...out, result, ok } : undefined;
  }

  /** 进行中的复测（中途离开再回来，接着答，不重出题） */
  openRetest(reviewId?: string): RetestGroup | undefined {
    return Object.values(this.state.retests).find((g) => !g.finishedAt && g.reviewId === reviewId);
  }

  startRetest(reviewId?: string): RetestGroup {
    const existing = this.openRetest(reviewId);
    if (existing) return existing;
    const seed = seedFrom(`${reviewId ?? 'free'}-${this.now()}`);
    let g = buildRetest(LESSON1.family, seed, this.simulated, reviewId);
    // 程序复算每道题，出错就换一组
    for (let tries = 0; tries < 5 && !g.items.every(verifyItem); tries++) g = buildRetest(LESSON1.family, seed + tries + 1, this.simulated, reviewId);
    g = { ...g, startedAt: this.now() };
    this.put('retests', g);
    this.changed();
    return g;
  }

  /** 逐题收答案，不给反馈 */
  answerRetestItem(groupId: string, itemId: string, choice: string, reason: string) {
    const g = this.state.retests[groupId];
    if (!g || g.finishedAt) return;
    if (g.answers[itemId] !== undefined) return; // 已经交过，不重复
    this.put('retests', { ...g, answers: { ...g.answers, [itemId]: JSON.stringify({ choice, reason, at: this.now() }) } });
    this.changed();
  }

  setAsideRetestItem(groupId: string, itemId: string) {
    const g = this.state.retests[groupId];
    if (!g || g.finishedAt || g.answers[itemId] !== undefined) return;
    this.put('retests', { ...g, answers: { ...g.answers, [itemId]: JSON.stringify({ choice: '', reason: '', setAside: true, at: this.now() }) } });
    this.changed();
  }

  /** 收齐后统一判分、讲解 */
  finishRetest(groupId: string) {
    const g = this.state.retests[groupId];
    if (!g || g.finishedAt) return;
    const now = this.now();
    const ids: string[] = [];
    for (const item of g.items) {
      const raw = g.answers[item.id];
      const ans = raw ? (JSON.parse(raw) as { choice: string; reason: string; setAside?: boolean; at: number }) : null;
      const outcome: Attempt['outcome'] = !ans ? 'no_response' : ans.setAside ? 'set_aside' : gradeChoice(item.correct, ans.choice, ans.reason);
      const a: Attempt = {
        id: uid('a'),
        groupId: g.id,
        itemId: item.id,
        itemVersion: item.version,
        family: g.family,
        domain: item.domain,
        mode: 'retest',
        allowedTools: item.allowedTools,
        text: ans ? [item.options.find((o) => o.id === ans.choice)?.label ?? '', ans.reason].filter(Boolean).join('；') : '',
        via: 'tapped',
        choice: ans?.choice,
        reasonText: ans?.reason,
        interpretedBy: 'tap',
        process: 'independent',
        helpsBefore: [],
        outcome,
        isFirst: true,
        createdAt: ans?.at ?? now,
        realDay: localDay(ans?.at ?? now),
        simulated: g.simulated || this.simulated,
        revisions: [],
      };
      this.put('attempts', a);
      ids.push(a.id);
    }
    this.put('retests', { ...g, finishedAt: now, attemptIds: ids });
    const graded = ids.map((id) => this.state.attempts[id]);
    const main = graded.find((a) => a.itemId === 'R.machine');
    const counters = graded.filter((a) => a.itemId === 'R.missing' || a.itemId === 'R.total');
    const allOk = main && (main.outcome === 'correct_reasoned' || main.outcome === 'correct_unreasoned') && counters.every((a) => a.outcome.startsWith('correct'));
    if (g.reviewId && this.state.reviews[g.reviewId]) {
      const r = this.state.reviews[g.reviewId];
      const { interval, reason } = nextInterval({ prev: r.interval, result: allOk ? 'independent' : 'with_help' });
      this.put('reviews', {
        ...r,
        history: [...r.history, { at: now, result: allOk ? 'independent' : 'with_help', interval, reason, simulated: this.simulated }],
        interval,
        kind: allOk ? 'retest' : 'recall',
        dueAt: dueAt(now, interval, this.state.reminders),
        reason,
      });
    }
    this.changed();
  }

  /** 学习者自己调整下一次见面的间隔 */
  setReviewInterval(reviewId: string, interval: IntervalKey) {
    const r = this.state.reviews[reviewId];
    if (!r) return;
    this.put('reviews', { ...r, interval, dueAt: dueAt(this.now(), interval, this.state.reminders), reason: '你自己调的间隔' });
    this.changed();
  }

  // ---------- 练习活动：进度存在对应项目里 ----------
  activity<T>(projectId: string): T | undefined {
    const p = this.state.projects[projectId];
    if (!p?.material) return undefined;
    try {
      return JSON.parse(p.material) as T;
    } catch {
      return undefined;
    }
  }
  setActivity(projectId: string, title: string, value: unknown) {
    const now = this.now();
    const p = this.state.projects[projectId] ?? { id: projectId, title, kind: 'practice' as const, createdAt: now, updatedAt: now };
    this.put('projects', { ...p, material: JSON.stringify(value), updatedAt: now });
    this.changed();
  }
  coast(): CoastState {
    return this.activity<CoastState>('p_coast') ?? newCoast(this.now());
  }
  coastSay(text: string) {
    this.setActivity('p_coast', '海边观察', coastSay(this.coast(), text, this.now()));
  }
  coastResume() {
    const st = this.coast();
    this.setActivity('p_coast', '海边观察', { ...st, paused: false, updatedAt: this.now() });
  }
  coastRestart() {
    this.setActivity('p_coast', '海边观察', newCoast(this.now()));
  }
  coastGuess(x: number) {
    const now = this.now();
    let st = coastGuess(this.coast(), x, now);
    const work = coastWork(st, now);
    this.put('works', work);
    st = { ...st, workId: work.id };
    this.setActivity('p_coast', '海边观察', st);
    return st;
  }
  /** 通知纠错：程序逐句核对，存成作品，也留一条作答记录 */
  submitNotice(ans: NoticeAnswer): NoticeCheck {
    const now = this.now();
    const check = checkNotice(ans);
    const work = noticeWork(ans, check, now);
    this.put('works', work);
    const outcome: Attempt['outcome'] = !check.found ? 'wrong' : check.fixOk && !check.broken.length ? 'correct_reasoned' : 'partial';
    const a: Attempt = {
      id: uid('a'),
      itemId: 'N.notice',
      itemVersion: NOTICE_VERSION,
      family: 'ai-check',
      domain: 'notice',
      mode: 'activity',
      allowedTools: ['原通知', '改写稿'],
      text: Object.values(ans.edits).filter(Boolean).join('；') || `点出 ${ans.flagged.length} 句`,
      via: 'typed',
      interpretedBy: 'tap',
      process: 'independent',
      helpsBefore: [],
      outcome,
      isFirst: !Object.values(this.state.attempts).some((x) => x.itemId === 'N.notice'),
      createdAt: now,
      realDay: localDay(now),
      simulated: this.simulated,
      revisions: [],
    };
    this.put('attempts', a);
    this.setActivity('p_notice', 'AI 改写的通知', { ans, check, workId: work.id, at: now });
    return check;
  }

  // ---------- 卡片与作品 ----------
  editCard(id: string, patch: Partial<RecallCard>) {
    const c = this.state.cards[id];
    if (!c) return;
    this.put('cards', { ...c, ...patch, edited: true, updatedAt: this.now() });
    this.changed();
  }
  deleteCard(id: string) {
    this.drop('cards', id);
    for (const r of Object.values(this.state.reviews)) if (r.cardId === id) this.drop('reviews', r.id);
    this.changed();
  }
  saveWork(w: Work) {
    this.put('works', w);
    this.changed();
  }
  editWork(id: string, patch: Partial<Work>, note?: string) {
    const w = this.state.works[id];
    if (!w) return;
    const now = this.now();
    this.put('works', { ...w, ...patch, modifications: note ? [...w.modifications, { at: now, text: note }] : w.modifications, updatedAt: now });
    this.changed();
  }
  saveIdea(i: Idea) {
    this.put('ideas', i);
    this.changed();
  }

  // ---------- 记忆 ----------
  addMemory(m: Memory) {
    this.put('memories', m);
    this.changed();
  }
  reviseMemory(id: string, patch: Partial<Memory>, reason: string) {
    const m = this.state.memories[id];
    if (!m) return;
    this.put('memories', revise(m, patch, reason, this.now()));
    this.changed();
  }
  deleteMemory(id: string) {
    this.drop('memories', id);
    this.changed();
  }

  // ---------- 委托：检查计时页 ----------
  timerSource(): TimerSource {
    const latest = Object.values(this.state.reports)
      .filter((r) => r.projectId === 'p_timer')
      .sort((a, b) => b.createdAt - a.createdAt);
    const p = this.state.projects['p_timer'];
    const saved = p?.material ? (JSON.parse(p.material) as TimerSource) : undefined;
    void latest;
    return saved ?? TIMER_V2;
  }
  setTimerSource(src: TimerSource) {
    const p = this.state.projects['p_timer'] ?? { id: 'p_timer', title: '计时页（练习材料）', kind: 'practice' as const, createdAt: this.now(), updatedAt: this.now() };
    this.put('projects', { ...p, material: JSON.stringify(src), updatedAt: this.now() });
    this.changed();
  }

  /** 准备一次委托：分类、取经验、出计划（模型可以替换计划，但要经过核对） */
  prepareDelegate(text: string, projectId = 'p_timer', opts: { memoryOff?: boolean } = {}) {
    const { kind, correction } = classifyTask(text);
    const narrow = isNarrowScope(text);
    const retrieval = opts.memoryOff
      ? { used: [], skipped: [] }
      : retrieve(Object.values(this.state.memories), { text, projectId, conversationId: this.conversationId, kind: kind === 'edit_title' ? 'edit' : kind === 'teach' ? 'teach' : 'check' });
    const plan = planChecks(kind, retrieval.used, correction, narrow);
    return { kind, correction, narrow, retrieval, plan };
  }

  runDelegate(text: string, prep: ReturnType<Store['prepareDelegate']>, opts: { runtime?: boolean; planner?: 'rules' | 'model'; plan?: Plan; record?: boolean; src?: TimerSource } = {}): CheckReport {
    const now = this.now();
    let src = opts.src ?? this.timerSource();
    let edited: { before: TimerSource; after: TimerSource } | undefined;
    if (prep.kind === 'edit_title') {
      const after = retitle(src, '计时器');
      edited = { before: src, after };
      src = after;
      if (opts.record !== false) this.setTimerSource(after);
    }
    if (prep.kind === 'fix') {
      const after = fixTimer(src);
      src = after;
      if (opts.record !== false) this.setTimerSource(after);
    }
    const plan = opts.plan ?? (prep.kind === 'fix' ? { planned: ['render', 'static_inspect', 'run_pause_resume', 'run_double_start', 'run_exit_reopen'] as Plan['planned'], why: {}, memoryUsed: prep.plan.memoryUsed } : prep.plan);
    const report = runPlan({ taskText: text, projectId: 'p_timer', conversationId: this.conversationId, src, plan, runtime: opts.runtime ?? true, planner: opts.planner ?? 'rules', now, edited });
    if (opts.record !== false) {
      this.put('reports', report);
      // 用过的经验记一笔验证结果（不自动升级为“验证过”，要看结果）
      for (const id of report.memoryUsed) {
        const m = this.state.memories[id];
        if (!m) continue;
        const found = report.findings.some((f) => !f.pass);
        this.put('memories', {
          ...m,
          verifications: [...m.verifications, { at: now, result: 'applied', note: found ? `主动做了运行检查，发现 ${report.findings.filter((f) => !f.pass).length} 个问题` : '主动做了运行检查，都通过' }],
          updatedAt: now,
        });
      }
      if (report.verdict === 'not_ready' || report.verdict === 'ready' || report.verdict === 'edited') {
        this.put('works', {
          id: uid('w'),
          kind: 'check_report',
          projectId: 'p_timer',
          title: `检查报告：计时页 ${src.version}（${report.verdict === 'edited' ? '只改标题' : report.verdict === 'ready' ? '可以交付' : '还不能交付'}）`,
          question: text,
          firstDraft: '',
          basis: report.findings.map((f) => `${f.label}：期望 ${f.expected}；实际 ${f.actual}`).join('\n'),
          modifications: [],
          myContribution: `提出要求：「${text}」`,
          aiContribution: '导师制定检查、实际运行并给出证据' + (prep.kind === 'fix' ? '，并修复了问题' : ''),
          result: report.summary,
          unresolved: report.unverified.join('；'),
          independent: false,
          createdAt: now,
          updatedAt: now,
        });
      }
      this.changed();
    }
    return report;
  }

  saveExperience(userText: string, applies: MemoryApplies): Memory {
    const m = processCheckLesson(userText, this.now(), applies, this.conversationId, 'p_timer');
    this.put('memories', m);
    this.changed();
    return m;
  }

  newConversation() {
    this.conversationId = uid('conv');
    this.changed();
  }

  // ---------- 自己的问题 ----------
  addQuestion(text: string, material: string, mode: OwnQuestion['mode'], reply: string, replySource: OwnQuestion['replySource']): OwnQuestion {
    const q: OwnQuestion = { id: uid('q'), text, material, mode, reply, replySource, embeddedInstructions: findEmbeddedInstructions(material), createdAt: this.now() };
    this.put('questions', q);
    this.changed();
    return q;
  }
  updateQuestion(id: string, patch: Partial<OwnQuestion>) {
    const q = this.state.questions[id];
    if (!q) return;
    this.put('questions', { ...q, ...patch });
    this.changed();
  }

  // ---------- 提醒 ----------
  setReminders(patch: Partial<ReminderSettings>) {
    this.set('reminders', { ...this.state.reminders, ...patch });
    this.changed();
  }
  stopAllReminders() {
    this.set('reminders', stopAll(this.state.reminders));
    this.changed();
  }
  snoozeReminders(minutes = 60) {
    this.set('reminders', snooze(this.state.reminders, this.now(), minutes));
    this.changed();
  }
  /** 检查此刻该不该提醒，发出的记入日志（去重） */
  tickReminders(channel: 'in_app' | 'system' = 'in_app'): Reminder[] {
    const now = this.now();
    const out = remindersNow(now, this.state.reminders, { dueReviews: dueReviews(this.state, now), openSession: openSession(this.state), hasNewLesson: true }, this.state.reminderLog);
    for (const r of out) {
      const { settings, log } = markFired(this.state.reminders, this.state.reminderLog, r, now, channel);
      this.set('reminders', settings);
      for (const entry of Object.values(log)) if (!this.state.reminderLog[entry.key]) this.put('reminderLog', entry);
      this.emit({ type: 'reminder', reminder: r });
    }
    if (out.length) this.changed();
    return out;
  }

  // ---------- 设置、档案、数据 ----------
  setSettings(patch: Partial<AppState['settings']>) {
    this.set('settings', { ...this.state.settings, ...patch });
    this.changed();
  }
  setConsent(patch: Partial<AppState['consent']>) {
    this.set('consent', { ...this.state.consent, ...patch });
    this.changed();
  }
  setMeta(patch: Partial<AppState['meta']>) {
    this.set('meta', { ...this.state.meta, ...patch });
    this.changed();
  }
  /** 模拟时间只用于演示和测试档案 */
  advanceClock(ms: number): boolean {
    if (this.state.meta.profileId === 'me') return false;
    const offset = this.clock.offsetMs + ms;
    this.clock = makeClock(offset);
    this.set('meta', { ...this.state.meta, clockOffsetMs: offset });
    this.changed();
    return true;
  }
  resetClock() {
    this.clock = makeClock(0);
    this.set('meta', { ...this.state.meta, clockOffsetMs: 0 });
    this.changed();
  }
  countModelCall(): boolean {
    const day = localDay(this.now());
    const used = this.state.meta.modelCallsDay === day ? this.state.meta.modelCalls : 0;
    if (used >= this.state.settings.dailyModelLimit) return false;
    this.set('meta', { ...this.state.meta, modelCallsDay: day, modelCalls: used + 1 });
    this.changed();
    return true;
  }

  exportJSON(): string {
    return JSON.stringify(exportBackup(this.state, this.now()), null, 1);
  }

  async importJSON(text: string) {
    const { state, warnings } = importBackup(text);
    const profileId = this.state.meta.profileId;
    // 备份恢复进当前档案，不把记录带到别的档案
    this.state = { ...state, meta: { ...state.meta, profileId } };
    if (this.kv) await this.kv.clear();
    for (const s of SINGLETONS) this.dirty.add(s);
    for (const c of COLLECTIONS) for (const id of Object.keys(this.state[c])) this.dirty.add(`${c}/${id}`);
    this.changed();
    await this.flush();
    return { warnings, fields: keyFields(this.state) };
  }

  /** 删除：可以按类删，也可以全部删。删完再查一遍，确认真的没了。 */
  async deleteAll(): Promise<{ remaining: number }> {
    const profileId = this.state.meta.profileId;
    if (this.kv) await this.kv.clear();
    this.state = emptyState(profileId, this.now());
    this.dirty.clear();
    this.removed.clear();
    this.seedFresh();
    this.changed();
    await this.flush();
    const remaining = this.kv ? Object.keys(await this.kv.loadAll()).filter((k) => k.startsWith('attempts/') || k.startsWith('sessions/') || k.startsWith('cards/')).length : 0;
    return { remaining };
  }

  deleteCollection(coll: CollectionName) {
    for (const id of Object.keys(this.state[coll])) this.drop(coll, id);
    this.changed();
  }

  /** 给模型用的最小上下文：只有当前这一步，不上传全部历史 */
  minimalContext(sessionId: string) {
    const s = this.state.sessions[sessionId];
    if (!s) return null;
    const def = STEPS[s.stepId as StepId];
    return { lesson: LESSON1.title, step: def.label, prompt: def.prompt, options: def.options.map((o) => o.label) };
  }

  interpretWith(_interp: Interpretation) {
    return _interp;
  }
}
