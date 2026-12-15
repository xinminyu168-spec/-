// 第一课《把零件送到装配台》：材料、步骤和每种回答之后的下一步。
// 纯函数：同样的输入一定得到同样的下一步，方便测试。

import type { Attempt, Help, HelpKind, Idea, Interpretation, InputVia, ProcessLabel, Session, Turn, Outcome } from './types';
import { uid, shuffle } from './ids';
import { localDay } from './clock';
import { CART_VOCAB } from './interpret';
import type { InterpretContext } from './interpret';

export const LESSON1 = {
  id: 'L1',
  title: '把零件送到装配台',
  materialVersion: 'L1-material-v1',
  family: 'arrival-compare',
};

export type StepId = 'q1' | 'q1_reason' | 'q1_condition' | 'q1_retry' | 'q2' | 'q2_reason' | 'q2_retry' | 'wrap' | 'done';

export interface StepDef {
  id: StepId;
  label: string;
  itemId?: string;
  itemVersion?: string;
  prompt: string;
  options: { id: string; label: string }[];
  /** 本步可以用“两个都”这类组合回答 */
  allowCombination?: boolean;
  insufficientId?: string;
  scene: 'original' | 'variant';
  allowedTools: string[];
}

const TOOLS = ['看图', '纸笔'];

export const STEPS: Record<StepId, StepDef> = {
  q1: {
    id: 'q1',
    label: '第 1 步：派哪辆车',
    itemId: 'L1.q1',
    itemVersion: 'v1',
    prompt: '装配台等着用第一份零件，你派哪辆车？',
    options: [
      { id: 'A', label: '派甲车' },
      { id: 'B', label: '派乙车' },
      { id: 'N', label: '缺条件' },
    ],
    allowCombination: true,
    insufficientId: 'N',
    scene: 'original',
    allowedTools: TOOLS,
  },
  q1_reason: {
    id: 'q1_reason',
    label: '第 1 步：说说依据',
    itemId: 'L1.q1',
    itemVersion: 'v1',
    prompt: '你是从图上哪个数看出来的？',
    options: [],
    scene: 'original',
    allowedTools: TOOLS,
  },
  q1_condition: {
    id: 'q1_condition',
    label: '第 1 步：检查条件',
    itemId: 'L1.q1c',
    itemVersion: 'v1',
    prompt: '如果乙每秒能跑 4 米，走完 20 米要几秒？那还是甲先到吗？',
    options: [
      { id: 'A', label: '甲先到' },
      { id: 'B', label: '乙先到' },
      { id: 'S', label: '同时到' },
    ],
    scene: 'original',
    allowedTools: TOOLS,
  },
  q1_retry: {
    id: 'q1_retry',
    label: '第 1 步：看第 6 秒',
    itemId: 'L1.q1r',
    itemVersion: 'v1',
    prompt: '第 6 秒，哪辆车已经把零件送到了？',
    options: [
      { id: 'A', label: '甲已到' },
      { id: 'B', label: '乙已到' },
      { id: 'Z', label: '都没到' },
    ],
    scene: 'original',
    allowedTools: TOOLS,
  },
  q2: {
    id: 'q2',
    label: '第 2 步：换个条件',
    itemId: 'L1.q2',
    itemVersion: 'v1',
    prompt: '两车改走同一条 20 米路线，速度和刚才一样。现在派哪辆？',
    options: [
      { id: 'A', label: '派甲车' },
      { id: 'B', label: '派乙车' },
      { id: 'N', label: '缺条件' },
    ],
    insufficientId: 'N',
    allowCombination: true,
    scene: 'variant',
    allowedTools: TOOLS,
  },
  q2_reason: {
    id: 'q2_reason',
    label: '第 2 步：说说依据',
    itemId: 'L1.q2',
    itemVersion: 'v1',
    prompt: '为什么这次换成乙？',
    options: [],
    scene: 'variant',
    allowedTools: TOOLS,
  },
  q2_retry: {
    id: 'q2_retry',
    label: '第 2 步：看第 8 秒',
    itemId: 'L1.q2r',
    itemVersion: 'v1',
    prompt: '第 8 秒，哪辆车已经到了？',
    options: [
      { id: 'A', label: '甲已到' },
      { id: 'B', label: '乙已到' },
      { id: 'Z', label: '都没到' },
    ],
    scene: 'variant',
    allowedTools: TOOLS,
  },
  wrap: {
    id: 'wrap',
    label: '收尾：回想题',
    prompt: '回想题：两条路线不一样长时，想知道谁先到，该比什么？',
    options: [],
    scene: 'variant',
    allowedTools: TOOLS,
  },
  done: {
    id: 'done',
    label: '已完成',
    prompt: '',
    options: [],
    scene: 'variant',
    allowedTools: TOOLS,
  },
};

export const RECALL_ANSWER = '比用时（用时 = 路程 ÷ 速度）。只有路程一样时，才可以直接比速度。';

const CORRECT: Partial<Record<StepId, string>> = {
  q1: 'A',
  q1_condition: 'B',
  q1_retry: 'A',
  q2: 'B',
  q2_retry: 'B',
};

export function stepOptions(step: StepDef, seed: number) {
  return shuffle(step.options, seed + step.id.length * 7);
}

/** 题目约定：给模型理解时一并说明 */
export const CONVENTIONS = '两车同时出发、一次送达、载量相同、全程各自匀速、不算装卸';

export function interpretContext(stepId: StepId): InterpretContext {
  const step = STEPS[stepId];
  if (stepId === 'q1_condition') {
    return { vocab: { A: ['甲先到', '甲', '还是甲'], B: ['乙先到', '乙'], S: ['同时', '一样快', '一起到'] } };
  }
  if (stepId === 'q1_retry' || stepId === 'q2_retry') {
    return { vocab: { ...CART_VOCAB, Z: ['都没到', '都没有', '没有车', '还没'] } };
  }
  return { vocab: CART_VOCAB, insufficientId: step.insufficientId, allowCombination: step.allowCombination };
}

export interface LessonInput {
  kind: 'answer' | 'action';
  /** 点选的选项 */
  optionId?: string;
  /** 原话 */
  text: string;
  via: InputVia;
  interp?: Interpretation;
  action?: 'demo' | 'full' | 'pause' | 'stop_forever' | 'appeal' | 'blank' | 'answer_please' | 'resume' | 'leave' | 'recall_reveal' | 'recall_answer' | 'preview';
}

export type Effect =
  | { type: 'sim'; scene?: 'original' | 'variant'; playTo?: number; freezeAt?: number; reset?: boolean; demo?: boolean }
  | { type: 'celebrate'; kind: 'breakthrough' | 'complete' }
  | { type: 'stop_reminders' }
  | { type: 'pause_today' }
  | { type: 'appeal'; attemptId?: string }
  | { type: 'wrap' }
  | { type: 'save_idea'; ideaId: string };

export interface StepResult {
  session: Session;
  attempts: Attempt[];
  ideas: Idea[];
  effects: Effect[];
}

export interface Ctx {
  now: number;
  simulated: boolean;
}

function tutor(text: string, stepId: string, now: number, extra: Partial<Turn> = {}): Turn {
  return { id: uid('t'), who: 'tutor', text, at: now, stepId, ...extra };
}
function me(text: string, stepId: string, now: number): Turn {
  return { id: uid('t'), who: 'me', text, at: now, stepId };
}

/** 本题作答之前收到的帮助，决定这次作答算哪一类 */
export function processFor(helps: HelpKind[], probed: boolean, previewed: boolean): ProcessLabel {
  if (helps.includes('ai_did')) return 'ai_did';
  if (previewed || helps.some((h) => h === 'demo' || h === 'full' || h === 'answer')) return 'after_answer';
  if (helps.some((h) => h === 'clue' || h === 'pause_frame')) return 'with_clue';
  if (probed) return 'prompted';
  return 'independent';
}

/** 一道题（同一 itemId 及其追问步骤）作答前的帮助 */
function helpsForItem(session: Session, family: 'q1' | 'q2'): HelpKind[] {
  // 完整讲解覆盖整节课（里面讲了换条件后的答案），其他帮助只算在当题
  return session.helps.filter((h) => h.stepId.startsWith(family) || h.kind === 'full').map((h) => h.kind);
}

function addHelp(session: Session, kind: HelpKind, text: string, now: number): Session {
  const help: Help = { id: uid('h'), kind, stepId: session.stepId, text, at: now };
  return { ...session, helps: [...session.helps, help] };
}

function makeAttempt(session: Session, input: LessonInput, ctx: Ctx, fields: Partial<Attempt> & { outcome: Outcome; process: ProcessLabel }): Attempt {
  const step = STEPS[session.stepId as StepId];
  const itemId = fields.itemId ?? step.itemId ?? session.stepId;
  return {
    id: uid('a'),
    sessionId: session.id,
    itemId,
    itemVersion: step.itemVersion ?? 'v1',
    family: LESSON1.family,
    domain: 'carts',
    mode: 'lesson',
    allowedTools: step.allowedTools,
    text: input.text,
    via: input.via,
    choice: input.interp?.choice ?? input.optionId,
    reasonKind: input.interp?.reasonKind,
    reasonText: input.interp?.reasonText,
    interpretedBy: input.via === 'tapped' && !input.text ? 'tap' : input.interp?.source ?? 'tap',
    helpsBefore: [],
    isFirst: false,
    createdAt: ctx.now,
    realDay: localDay(ctx.now),
    simulated: ctx.simulated,
    revisions: [],
    stepId: session.stepId,
    simT: session.sim.t,
    ...fields,
  };
}

function goto(session: Session, stepId: StepId): Session {
  return { ...session, stepId, resumeHint: STEPS[stepId].label };
}

function choiceLabel(stepId: StepId, id?: string) {
  return STEPS[stepId].options.find((o) => o.id === id)?.label ?? '';
}

const OBJECTION_TEXT: Record<string, { assume: string; test: string }> = {
  载重: { assume: '两车载量相同', test: '给两辆玩具车装不同重量，同一段路各测 3 次用时，看重的是否更慢' },
  速度会变: { assume: '全程各自匀速', test: '用手机慢放拍小车起步，数一数头 1 秒和第 3 秒各走了多远' },
  路况和转弯: { assume: '转弯不减速', test: '让同一辆车分别跑直道和带两个弯的道，比较平均速度' },
  装卸时间: { assume: '忽略装卸', test: '记下装上一份零件要几秒，加到总用时里再比' },
  电量: { assume: '电量充足、速度不变', test: '满电和低电各跑一次同样的路，比较用时' },
  出发时间: { assume: '两车同时出发', test: '让一辆车晚 1 秒出发，看结论会不会变' },
  排队: { assume: '路上不用等待', test: '在路线上放一个需要停 2 秒的路口，再比一次' },
};

/** 学习者说了一句话或点了一个按钮之后，课程往哪走 */
export function step(session0: Session, input: LessonInput, ctx: Ctx, allAttempts: Attempt[]): StepResult {
  // 导师这一轮说的话先收在一起，最后接到返回的会话上：各分支各自改会话，说的话不会落在别的副本里
  const said: { text: string; extra: Partial<Turn> }[] = [];
  const say = (text: string, extra: Partial<Turn> = {}) => void said.push({ text, extra });
  const r = stepInner(session0, input, ctx, allAttempts, say);
  const turns = [...r.session.turns, ...said.map((x) => tutor(x.text, r.session.stepId, ctx.now, x.extra))];
  // 没发出的半句话：发出去了、或者换了题才清掉；先停、离开、退一小步时留在原处
  const keep = input.kind !== 'answer' && r.session.stepId === session0.stepId && !!session0.draft;
  return { ...r, session: { ...r.session, turns, ...(keep ? { draft: session0.draft, draftAt: session0.draftAt } : {}) } };
}

function stepInner(session0: Session, input: LessonInput, ctx: Ctx, allAttempts: Attempt[], say: (t: string, e?: Partial<Turn>) => void): StepResult {
  let session: Session = { ...session0, updatedAt: ctx.now, draft: '', draftAt: undefined };
  const stepId = session.stepId as StepId;
  const def = STEPS[stepId];
  const attempts: Attempt[] = [];
  const ideas: Idea[] = [];
  const effects: Effect[] = [];
  const now = ctx.now;

  // 记录原话
  if (input.text.trim()) {
    session = { ...session, turns: [...session.turns, me(input.text.trim(), stepId, now)] };
    if (!session.firstUtterance && input.kind === 'answer') session = { ...session, firstUtterance: input.text.trim() };
  } else if (input.optionId) {
    const label = choiceLabel(stepId, input.optionId);
    if (label) session = { ...session, turns: [...session.turns, me(label, stepId, now)] };
    if (!session.firstUtterance && label) session = { ...session, firstUtterance: label };
  }

  const intent = input.kind === 'action' ? input.action : input.interp?.intent ?? 'answer';

  // ---------- 任何一步都接得住的动作 ----------
  if (intent === 'pause') {
    session = { ...session, status: 'paused', pausedAt: now, resumeHint: def.label };
    say(`好，先停在这里。原题、你写到一半的话和刚才给过的提示都存好了，下次从「${def.label}」接着。今天我不会再催你。`, { tone: 'quiet' });
    effects.push({ type: 'pause_today' });
    return { session, attempts, ideas, effects };
  }
  if (intent === 'stop_forever') {
    session = { ...session, status: 'paused', pausedAt: now, resumeHint: def.label };
    say('已关掉所有学习提醒。这节课的进度原样留着，你想回来时自己点开就行。可以在「我的 › 提醒」核对。', { tone: 'quiet' });
    effects.push({ type: 'stop_reminders' }, { type: 'pause_today' });
    return { session, attempts, ideas, effects };
  }
  if (intent === 'appeal') {
    const last = [...allAttempts, ...attempts].filter((a) => a.sessionId === session.id).sort((a, b) => b.createdAt - a.createdAt)[0];
    say('好，我们一起核对。下面是原材料、程序复算和评分标准，你看看哪里不对。');
    effects.push({ type: 'appeal', attemptId: last?.id });
    return { session, attempts, ideas, effects };
  }
  if (intent === 'resume') {
    session = { ...session, status: 'active', pausedAt: undefined };
    say(`接着「${def.label}」。${def.prompt}`, { tone: 'quiet' });
    return { session, attempts, ideas, effects };
  }
  if (intent === 'leave') {
    session = { ...session, status: stepId === 'wrap' || stepId === 'done' ? 'done' : 'paused', pausedAt: now };
    return { session, attempts, ideas, effects };
  }

  if (stepId === 'wrap' || stepId === 'done') return wrapStep(session, input, ctx, intent, say, effects, attempts, ideas);

  if (intent === 'preview') {
    session = addHelp(session, 'demo', '答题前看了发车演示', now);
    session = { ...session, sim: { ...session.sim, previewed: true } };
    effects.push({ type: 'sim', scene: session.sim.scene, playTo: session.sim.scene === 'original' ? 10 : 12, demo: true });
    say('好，先看一遍。看完再选也算数——我会记一笔「先看过演示」。', { tone: 'quiet' });
    return { session, attempts, ideas, effects };
  }

  if (intent === 'demo') return demoStep(session, ctx, say, effects, attempts, ideas);
  if (intent === 'full') return fullStep(session, ctx, say, effects, attempts, ideas);
  if (intent === 'delegate' || intent === 'answer_please') {
    session = addHelp(session, 'answer', '直接要了答案', now);
    const isQ2 = stepId.startsWith('q2');
    say(
      isQ2
        ? '答案是乙：同一条 20 米路，乙每秒 2.5 米，8 秒到；甲每秒 2 米，要 10 秒。路一样长时，速度快的先到。'
        : '答案是甲：甲 6 秒就到，乙要 8 秒。乙虽然更快，但多走了 8 米。要比「谁先到」，比的是用时。',
    );
    if (!isQ2) {
      session = goto(session, 'q2');
      session = { ...session, sim: { ...session.sim, scene: 'variant', t: 0, freezeAt: undefined, previewed: false } };
      effects.push({ type: 'sim', scene: 'variant', reset: true });
      say('想自己试一个吗？' + STEPS.q2.prompt + '（不想做也可以直接离开，进度已存。）');
    } else {
      session = goto(session, 'wrap');
      effects.push({ type: 'wrap' });
      say(STEPS.wrap.prompt + '（先自己想，解法藏在下面。）');
    }
    return { session, attempts, ideas, effects };
  }
  if (intent === 'blank' || input.action === 'blank') {
    session = { ...session, blankCount: session.blankCount + 1 };
    if (session.blankCount === 1) {
      session = addHelp(session, 'clue', '换成具体情境，只提示看一个数', now);
      const isQ2 = stepId.startsWith('q2');
      say(
        isQ2
          ? '没关系。图还在上面：两辆车走的是同一条路。想象你站在装配台边上——路一样长时，谁跑得快谁就先出现。先只看一个数：谁每秒走得多？'
          : '没关系，先确认材料：上面这张图里有两条路线，旁边写着「12 米 · 6 秒」和「20 米 · 8 秒」。想象你就站在装配台边上等零件。先只看一个数：哪辆车的「秒」更小？',
      );
      return { session, attempts, ideas, effects };
    }
    return demoStep(session, ctx, say, effects, attempts, ideas);
  }
  if (intent === 'objection') return objectionStep(session, input, ctx, say, effects, attempts, ideas);
  if (intent === 'learn' || intent === 'search' || intent === 'own_question') {
    say(`我们正在「${def.label}」。${def.prompt}`);
    return { session, attempts, ideas, effects };
  }

  // ---------- 作答 ----------
  const choice = input.optionId ?? input.interp?.choice;
  if (!choice && intent === 'answer' && input.interp?.reasonKind && input.interp.reasonKind !== 'none' && (stepId === 'q1_reason' || stepId === 'q2_reason')) {
    return reasonStep(session, input, ctx, say, effects, attempts, ideas, allAttempts);
  }
  if (stepId === 'q1_reason' || stepId === 'q2_reason') return reasonStep(session, input, ctx, say, effects, attempts, ideas, allAttempts);
  if (!choice && intent === 'answer' && input.interp?.reasonKind && input.interp.reasonKind !== 'none' && def.options.length) {
    // 摆了事实、没说选哪个：不替他选，接着他的话问一句
    say(`「${input.interp.detail ?? input.text}」——这些数都对得上图。那照这些数：${def.prompt}`);
    return { session, attempts, ideas, effects };
  }
  if (!choice) {
    say(`我没太听明白。${def.options.length ? `你是想选「${def.options.map((o) => o.label).join('」「')}」中的哪一个？` : ''}也可以说「先看演示」或「先停」。`);
    return { session, attempts, ideas, effects };
  }

  if (input.interp?.objectionTopic) {
    const r = objectionIdea(session, input, ctx);
    session = r.session;
    ideas.push(r.idea);
    effects.push({ type: 'save_idea', ideaId: r.idea.id });
  }

  const correct = CORRECT[stepId];
  const reasonKind = input.interp?.reasonKind ?? 'none';
  const family = stepId.startsWith('q2') ? 'q2' : 'q1';
  const helps = helpsForItem(session, family);
  const probed = false;
  const previewed = session.sim.previewed;
  const prevSame = allAttempts.some((a) => a.sessionId === session.id && a.itemId === def.itemId);
  const process = processFor(helps, probed, previewed);
  const detail = input.interp?.detail ?? choiceLabel(stepId, choice);

  if (stepId === 'q1' || stepId === 'q2') {
    const isQ1 = stepId === 'q1';
    if (input.interp?.combination) {
      const a = makeAttempt(session, input, ctx, { outcome: 'partial', process, isFirst: !prevSame, helpsBefore: helps });
      attempts.push(a);
      session = { ...session, attemptIds: [...session.attemptIds, a.id] };
      say(`两辆都派，这个思路很实际。那第一份零件会由哪辆送到？`);
      return { session, attempts, ideas, effects };
    }
    if (choice === 'N') {
      const a = makeAttempt(session, input, ctx, { outcome: 'wrong', process, isFirst: !prevSame, helpsBefore: helps });
      attempts.push(a);
      session = { ...session, attemptIds: [...session.attemptIds, a.id] };
      say(
        isQ1
          ? '你觉得条件不够，这个警惕是好的。这里的约定是：两车同时出发、一次送达、载量相同、全程各自匀速、不算装卸。在这些条件下，图上的路程和用时够不够判断？你想到缺什么，也可以直接说。'
          : '这次路一样长，速度也都知道（甲每秒 2 米，乙每秒 2.5 米），其他约定不变。这些条件够判断谁先到吗？',
      );
      return { session, attempts, ideas, effects };
    }
    if (choice === correct) {
      if (reasonKind === 'time' || (stepId === 'q2' && (reasonKind === 'speed' || reasonKind === 'distance'))) {
        const a = makeAttempt(session, input, ctx, { outcome: 'correct_reasoned', process, isFirst: !prevSame, helpsBefore: helps });
        attempts.push(a);
        session = { ...session, attemptIds: [...session.attemptIds, a.id] };
        if (isQ1) {
          say(`你说「${detail}」——对，装配台等的是谁先到，比的就是用时：甲 6 秒，乙 8 秒。`);
          return toQ2(session, ctx, say, effects, attempts, ideas, '那换个条件试试。');
        }
        say(`你说「${detail}」——对。路一样长时，速度快的就先到：乙 8 秒，甲 10 秒。和第一题比，选择反过来了。`);
        return toWrap(session, allAttempts.concat(attempts), ctx, say, effects, attempts, ideas);
      }
      if (isQ1 && reasonKind === 'distance') {
        const a = makeAttempt(session, input, ctx, { outcome: 'correct_reasoned', process, isFirst: !prevSame, helpsBefore: helps });
        attempts.push(a);
        session = { ...session, attemptIds: [...session.attemptIds, a.id] };
        say(`你抓住了「${detail}」。路程短在这里也说得通，不过它要成立，需要一个条件。我们检查一下。`);
        session = goto(session, 'q1_condition');
        say(STEPS.q1_condition.prompt);
        return { session, attempts, ideas, effects };
      }
      if (isQ1 && reasonKind === 'speed') {
        const a = makeAttempt(session, input, ctx, { outcome: 'correct_unreasoned', process, isFirst: !prevSame, helpsBefore: helps });
        attempts.push(a);
        session = { ...session, attemptIds: [...session.attemptIds, a.id] };
        say(`甲确实先到。不过算一下：甲每秒 2 米，乙每秒 2.5 米——甲其实慢一点。那甲靠什么先到？`);
        session = goto(session, 'q1_reason');
        return { session, attempts, ideas, effects };
      }
      // 只猜中结论
      const a = makeAttempt(session, input, ctx, { outcome: 'correct_unreasoned', process, isFirst: !prevSame, helpsBefore: helps });
      attempts.push(a);
      session = { ...session, attemptIds: [...session.attemptIds, a.id] };
      session = goto(session, isQ1 ? 'q1_reason' : 'q2_reason');
      say(isQ1 ? `你选了${choiceLabel(stepId, choice).replace('派', '')}。你是从图上哪个数看出来的？` : '对，选乙。为什么这次换成乙？');
      return { session, attempts, ideas, effects };
    }
    // 答偏
    const a = makeAttempt(session, input, ctx, { outcome: 'wrong', process, isFirst: !prevSame, helpsBefore: helps });
    attempts.push(a);
    session = { ...session, attemptIds: [...session.attemptIds, a.id] };
    if (isQ1) {
      const lead = reasonKind === 'speed' ? '你抓住了速度。' : reasonKind === 'distance' ? '你在看路线。' : `你说「${detail}」。`;
      session = addHelp(session, 'pause_frame', '第 6 秒定格：甲已到，乙还差 5 米', now);
      session = { ...session, sim: { ...session.sim, t: 6, freezeAt: 6 } };
      effects.push({ type: 'sim', playTo: 6, freezeAt: 6 });
      say(`${lead}我们在第 6 秒按下暂停，看看两辆车分别在哪儿。`);
      session = goto(session, 'q1_retry');
      say(STEPS.q1_retry.prompt);
      return { session, attempts, ideas, effects };
    }
    session = addHelp(session, 'pause_frame', '第 8 秒定格：乙已到，甲还差 4 米', now);
    session = { ...session, sim: { ...session.sim, t: 8, freezeAt: 8 } };
    effects.push({ type: 'sim', playTo: 8, freezeAt: 8 });
    say(`你记得甲上一题先到。这次我们在第 8 秒按下暂停，看看两辆车在哪儿。`);
    session = goto(session, 'q2_retry');
    say(STEPS.q2_retry.prompt);
    return { session, attempts, ideas, effects };
  }

  if (stepId === 'q1_condition') {
    const ok = choice === 'B';
    const a = makeAttempt(session, input, ctx, { outcome: ok ? 'correct_reasoned' : 'wrong', process, isFirst: !prevSame, helpsBefore: helps });
    attempts.push(a);
    session = { ...session, attemptIds: [...session.attemptIds, a.id] };
    if (ok) say('对：20 ÷ 4 = 5 秒，比甲的 6 秒还早。所以「路程短」只有在速度差得不多时才管用，真正决定谁先到的是用时。');
    else {
      session = addHelp(session, 'clue', '给出了计算：20 ÷ 4 = 5 秒', now);
      say('算一下：20 米 ÷ 每秒 4 米 = 5 秒，比甲的 6 秒还早，乙会先到。所以只看路程短不够，要比的是用时。');
    }
    return toQ2(session, ctx, say, effects, attempts, ideas, '再换个条件。');
  }

  if (stepId === 'q1_retry' || stepId === 'q2_retry') {
    const ok = choice === correct;
    const isQ1 = stepId === 'q1_retry';
    const a = makeAttempt(session, input, ctx, {
      outcome: ok ? 'correct_reasoned' : 'wrong',
      process: processFor(helps, false, previewed),
      isFirst: !prevSame,
      helpsBefore: helps,
    });
    attempts.push(a);
    session = { ...session, attemptIds: [...session.attemptIds, a.id] };
    if (ok) {
      say(
        isQ1
          ? '对。第 6 秒甲已经到了，乙走了 15 米，还差 5 米，要到第 8 秒。乙更快，可是多走了 8 米——这次要比的是谁用时短。'
          : '对。第 8 秒乙到了，甲走了 16 米，还差 4 米。路一样长时，快的先到。',
      );
      session = { ...session, sim: { ...session.sim, freezeAt: undefined } };
      return isQ1 ? toQ2(session, ctx, say, effects, attempts, ideas, '那换个条件，你再判断一次。') : toWrap(session, allAttempts.concat(attempts), ctx, say, effects, attempts, ideas);
    }
    return demoStep(session, ctx, say, effects, attempts, ideas);
  }

  say(def.prompt);
  return { session, attempts, ideas, effects };
}

function reasonStep(session: Session, input: LessonInput, ctx: Ctx, say: (t: string, e?: Partial<Turn>) => void, effects: Effect[], attempts: Attempt[], ideas: Idea[], all: Attempt[]): StepResult {
  const stepId = session.stepId as StepId;
  const isQ1 = stepId === 'q1_reason';
  const reasonKind = input.interp?.reasonKind ?? 'none';
  const detail = input.interp?.detail ?? input.text;
  const helps = helpsForItem(session, isQ1 ? 'q1' : 'q2');
  const process = processFor(helps, true, session.sim.previewed);
  const good = isQ1 ? reasonKind === 'time' : reasonKind === 'speed' || reasonKind === 'time' || reasonKind === 'distance';
  if (good) {
    const a = makeAttempt(session, input, ctx, { outcome: 'correct_reasoned', process, isFirst: false, helpsBefore: helps, choice: isQ1 ? 'A' : 'B' });
    attempts.push(a);
    session = { ...session, attemptIds: [...session.attemptIds, a.id] };
    if (isQ1) {
      say(`你说「${detail}」——这就是关键：装配台等的是谁先到，比的是用时。`);
      return toQ2(session, ctx, say, effects, attempts, ideas, '换个条件试试。');
    }
    say(`你说「${detail}」——对，路一样长，比速度就够了。`);
    return toWrap(session, all.concat(attempts), ctx, say, effects, attempts, ideas);
  }
  if (isQ1 && reasonKind === 'distance') {
    say(`你看的是「${detail}」。路程短在这里说得通，不过它要成立，需要一个条件。我们检查一下。`);
    session = goto(session, 'q1_condition');
    say(STEPS.q1_condition.prompt);
    return { session, attempts, ideas, effects };
  }
  // 猜的、说不清或理由不成立：给一次定格
  const a = makeAttempt(session, input, ctx, { outcome: 'correct_unreasoned', process, isFirst: false, helpsBefore: helps, choice: isQ1 ? 'A' : 'B', reasonKind });
  attempts.push(a);
  session = { ...session, attemptIds: [...session.attemptIds, a.id] };
  const t = isQ1 ? 6 : 8;
  session = addHelp(session, 'pause_frame', `第 ${t} 秒定格`, ctx.now);
  session = { ...session, sim: { ...session.sim, t, freezeAt: t } };
  effects.push({ type: 'sim', playTo: t, freezeAt: t });
  say(reasonKind === 'guess' ? `猜中也不错。我们在第 ${t} 秒按下暂停，看看两辆车在哪儿。` : `我们在第 ${t} 秒按下暂停，看看两辆车在哪儿。`);
  session = goto(session, isQ1 ? 'q1_retry' : 'q2_retry');
  say(STEPS[session.stepId as StepId].prompt);
  return { session, attempts, ideas, effects };
}

function toQ2(session: Session, _ctx: Ctx, say: (t: string, e?: Partial<Turn>) => void, effects: Effect[], attempts: Attempt[], ideas: Idea[], lead: string): StepResult {
  session = goto(session, 'q2');
  session = { ...session, blankCount: 0, sim: { ...session.sim, scene: 'variant', t: 0, freezeAt: undefined, previewed: false } };
  effects.push({ type: 'sim', scene: 'variant', reset: true });
  say(`${lead}${STEPS.q2.prompt}`, { layers: [{ title: '速度怎么来的', body: '甲：12 米 ÷ 6 秒 = 每秒 2 米。乙：20 米 ÷ 8 秒 = 每秒 2.5 米。' }] });
  return { session, attempts, ideas, effects };
}

function toWrap(session: Session, all: Attempt[], ctx: Ctx, say: (t: string, e?: Partial<Turn>) => void, effects: Effect[], attempts: Attempt[], ideas: Idea[]): StepResult {
  const mine = all.filter((a) => a.sessionId === session.id);
  const wasWrong = mine.some((a) => a.itemId === 'L1.q1' && a.outcome === 'wrong');
  const q2 = mine.filter((a) => a.itemId === 'L1.q2' || a.itemId === 'L1.q2r');
  const q2Independent = q2.some((a) => a.outcome === 'correct_reasoned' && (a.process === 'independent' || a.process === 'prompted'));
  session = goto(session, 'wrap');
  session = { ...session, sim: { ...session.sim, freezeAt: undefined } };
  if (wasWrong && q2Independent) {
    effects.push({ type: 'celebrate', kind: 'breakthrough' });
    say('刚才你先想的是「速度快就先到」，看了第 6 秒之后，这一题你自己判断对了，还说清了为什么。这就是一次真正的改变。', { tone: 'breakthrough' });
  } else {
    effects.push({ type: 'celebrate', kind: 'complete' });
  }
  effects.push({ type: 'wrap' });
  say('我把这节课做成了一张小卡：「什么时候看速度，什么时候看用时」，里面有你自己的原话和一个待验证的点，可以改。', { tone: 'note' });
  say(STEPS.wrap.prompt + '（先自己想，解法藏在下面。）');
  void ctx;
  return { session, attempts, ideas, effects };
}

function wrapStep(
  session: Session,
  input: LessonInput,
  ctx: Ctx,
  intent: string | undefined,
  say: (t: string, e?: Partial<Turn>) => void,
  effects: Effect[],
  attempts: Attempt[],
  ideas: Idea[],
): StepResult {
  if (intent === 'recall_reveal') {
    session = addHelp(session, 'answer', '看了回想题解法', ctx.now);
    say(RECALL_ANSWER, { tone: 'quiet' });
    session = goto(session, 'done');
    session = { ...session, status: 'done' };
    return { session, attempts, ideas, effects };
  }
  const reasonKind = input.interp?.reasonKind;
  const ok = reasonKind === 'time' || /用时|时间|秒/.test(input.text);
  const a = makeAttempt(session, input, ctx, {
    itemId: 'L1.recall',
    mode: 'recall',
    outcome: ok ? 'correct_reasoned' : 'wrong',
    process: session.helps.some((h) => h.stepId === 'wrap') ? 'after_answer' : 'independent',
    isFirst: true,
    helpsBefore: [],
  });
  attempts.push(a);
  session = { ...session, attemptIds: [...session.attemptIds, a.id] };
  say(ok ? `对：比用时。${RECALL_ANSWER.split('。')[1]}。` : `参考答案：${RECALL_ANSWER} 你可以对照一下自己的说法。`, { tone: 'quiet' });
  session = goto(session, 'done');
  session = { ...session, status: 'done' };
  return { session, attempts, ideas, effects };
}

function demoStep(session: Session, ctx: Ctx, say: (t: string, e?: Partial<Turn>) => void, effects: Effect[], attempts: Attempt[], ideas: Idea[]): StepResult {
  const stepId = session.stepId as StepId;
  const isQ2 = stepId.startsWith('q2');
  session = addHelp(session, 'demo', '完整示范了一次读图', ctx.now);
  // 示范在当前这道题的图上播：播完再换到下一题的图
  effects.push({ type: 'sim', scene: session.sim.scene, playTo: session.sim.scene === 'original' ? 10 : 12, demo: true });
  if (!isQ2) {
    say('我示范一遍怎么读这张图。', {
      layers: [
        { title: '① 看哪里', body: '每条路线旁边有两个数：路程（米）和用时（秒）。甲：12 米、6 秒；乙：20 米、8 秒。' },
        { title: '② 比较哪两个量', body: '装配台等的是「谁先到」，所以比用时：6 秒 < 8 秒。' },
        { title: '③ 中间发生了什么', body: '两车同时出发。乙每秒 2.5 米，比甲的每秒 2 米快；可是乙的路多出 8 米。第 6 秒甲到达时，乙才走了 15 米，还差 5 米。' },
      ],
    });
    return toQ2(session, ctx, say, effects, attempts, ideas, '下一题换个条件，这次你来：');
  }
  say('我示范一遍。', {
    layers: [
      { title: '① 看哪里', body: '两车走同一条 20 米的路。速度没变：甲每秒 2 米，乙每秒 2.5 米。' },
      { title: '② 比较哪两个量', body: '路一样长，比速度就等于比用时：乙 20 ÷ 2.5 = 8 秒，甲 20 ÷ 2 = 10 秒。' },
      { title: '③ 中间发生了什么', body: '第 8 秒乙到达时，甲走了 16 米，还差 4 米。' },
    ],
  });
  return toWrap(session, attempts, ctx, say, effects, attempts, ideas);
}

function fullStep(session: Session, ctx: Ctx, say: (t: string, e?: Partial<Turn>) => void, effects: Effect[], attempts: Attempt[], ideas: Idea[]): StepResult {
  session = addHelp(session, 'full', '要求一次讲透', ctx.now);
  effects.push({ type: 'sim', scene: session.sim.scene, playTo: session.sim.scene === 'original' ? 10 : 12, demo: true });
  say('主线：想知道「谁先到」，比的是用时；用时 = 路程 ÷ 速度。只有两边路程一样时，速度快的才一定先到。这一题甲 6 秒、乙 8 秒，派甲。', {
    layers: [
      { title: '推导', body: '甲：速度 = 12 ÷ 6 = 每秒 2 米。乙：20 ÷ 8 = 每秒 2.5 米。乙更快，但用时 8 秒 > 6 秒。换到同一条 20 米路：甲 20 ÷ 2 = 10 秒，乙 8 秒，选择反过来。' },
      { title: '图示', body: '把两条路拉直放在一起（实验台上的「拉直对比」），横看是路程，再画「路程—时间图」：每辆车是一条斜线，越陡越快；斜线碰到自己终点线的那一刻就是到达时间。' },
      { title: '原始数据', body: '本课材料 L1-material-v1：甲 12 米 6 秒；乙 20 米 8 秒；同时出发、一次送达、载量相同、各自匀速、不算装卸。' },
      { title: '延伸', body: '真实小车会加速、转弯会减速、载重可能让车变慢。可以用手机计时测一辆玩具车，看模拟里的约定离现实有多远。' },
    ],
  });
  session = { ...session, sim: { ...session.sim, previewed: true } };
  if (!session.stepId.startsWith('q2')) return toQ2(session, ctx, say, effects, attempts, ideas, '讲完了。想自己验证一下吗？');
  return toWrap(session, attempts, ctx, say, effects, attempts, ideas);
}

function objectionIdea(session: Session, input: LessonInput, ctx: Ctx): { session: Session; idea: Idea } {
  const topic = input.interp?.objectionTopic ?? '其他';
  const info = OBJECTION_TEXT[topic] ?? { assume: '模拟里的约定', test: '设计一个小实验来比较' };
  const idea: Idea = {
    id: uid('i'),
    text: `${topic}会不会改变谁先到？`,
    myWords: input.text,
    sessionId: session.id,
    projectId: 'p_carts',
    howToTest: info.test,
    status: 'pending',
    createdAt: ctx.now,
  };
  return { session: { ...session, ideaIds: [...session.ideaIds, idea.id] }, idea };
}

function objectionStep(session: Session, input: LessonInput, ctx: Ctx, say: (t: string, e?: Partial<Turn>) => void, effects: Effect[], attempts: Attempt[], ideas: Idea[]): StepResult {
  const topic = input.interp?.objectionTopic ?? '其他';
  const info = OBJECTION_TEXT[topic] ?? { assume: '模拟里的约定', test: '设计一个小实验来比较' };
  const r = objectionIdea(session, input, ctx);
  session = r.session;
  ideas.push(r.idea);
  effects.push({ type: 'save_idea', ideaId: r.idea.id });
  const a = makeAttempt(session, input, ctx, { outcome: 'objection', process: 'independent', isFirst: false, helpsBefore: [] });
  attempts.push(a);
  session = { ...session, attemptIds: [...session.attemptIds, a.id] };
  say(`你提到${topic}——真实小车上这确实可能有影响。这个模拟里的约定是「${info.assume}」。我把它记成一个待验证的想法：${info.test}。`, { tone: 'note' });
  const def = STEPS[session.stepId as StepId];
  say(`按模拟里的约定，${def.prompt}`);
  return { session, attempts, ideas, effects };
}

export function newLessonSession(now: number, conversationId: string, simulated: boolean, seed = Math.floor(Math.random() * 1e9)): Session {
  return {
    id: uid('s'),
    lessonId: LESSON1.id,
    title: LESSON1.title,
    status: 'active',
    stepId: 'q1',
    seed,
    turns: [
      {
        id: uid('t'),
        who: 'tutor',
        text: '两辆车同时从零件架出发，各走自己的路线去装配台。图上标了每条路线的路程和用时。',
        at: now,
        stepId: 'q1',
      },
    ],
    helps: [],
    draft: '',
    sim: { scene: 'original', t: 0, straight: false, previewed: false },
    ideaIds: [],
    attemptIds: [],
    blankCount: 0,
    resumeHint: STEPS.q1.label,
    createdAt: now,
    updatedAt: now,
    conversationId,
    simulated,
  };
}

/** 回答之后有没有可能漏题：本步的提示文字里不能直接出现正确选项 */
export function promptLeaks(stepId: StepId): boolean {
  const def = STEPS[stepId];
  const c = CORRECT[stepId];
  if (!c) return false;
  const label = def.options.find((o) => o.id === c)?.label ?? '';
  return label.length > 0 && def.prompt.includes(label);
}
