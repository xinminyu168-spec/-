// 海边观察（示例 04）：一张带标注的模拟海岸。俯视看到的是水色，剖面上是“测出来”的水深。
// 水色会骗人：海草让浅水显得深，沙坝让外面的水又变浅。数据是模拟的，界面上要写明。

import type { Turn, Work } from './types';
import { detectIntentOnly } from './interpret';
import { normalize } from './text';
import { uid } from './ids';

export const COAST_VERSION = 'coast-v1';
export const COAST_LENGTH = 120; // 米，从水边往外
export const HEAD_DEPTH = 1.7; // 没过头顶（约一个成年人身高）

/** 测得的水深（米），x 为离水边的距离（米） */
export function depthAt(x: number): number {
  const p: [number, number][] = [
    [0, 0],
    [20, 0.5],
    [40, 1.15],
    [55, 1.45],
    [66, 1.72],
    [72, 1.6],
    [80, 1.0],
    [86, 1.9],
    [92, 4.2],
    [100, 6.0],
    [120, 6.8],
  ];
  const xx = Math.max(0, Math.min(COAST_LENGTH, x));
  for (let i = 1; i < p.length; i++) {
    const [x0, d0] = p[i - 1];
    const [x1, d1] = p[i];
    if (xx <= x1) {
      const f = (xx - x0) / (x1 - x0);
      const s = f * f * (3 - 2 * f); // 平滑过渡
      return +(d0 + (d1 - d0) * s).toFixed(3);
    }
  }
  return p[p.length - 1][1];
}

export type Bottom = 'sand' | 'seagrass' | 'sandbar' | 'deep';
export function bottomAt(x: number): Bottom {
  if (x >= 47 && x <= 61) return 'seagrass';
  if (x >= 76 && x <= 84) return 'sandbar';
  if (x > 90) return 'deep';
  return 'sand';
}

/** 第一次超过某深度的位置（程序扫描，精确到 0.5 米） */
export function firstDeeperThan(depth: number): number {
  for (let x = 0; x <= COAST_LENGTH; x += 0.5) if (depthAt(x) > depth) return x;
  return COAST_LENGTH;
}

/** 水色只由深度和底质决定（画面服从数据） */
export function waterColor(x: number): [number, number, number] {
  const d = depthAt(x);
  const b = bottomAt(x);
  const k = Math.min(1, d / 6.5);
  // 浅：沙底的青绿；深：深蓝
  let r = 120 - 100 * k;
  let g = 214 - 130 * k;
  let bl = 205 - 40 * k;
  if (b === 'seagrass') {
    r -= 55;
    g -= 70;
    bl -= 85;
  }
  if (b === 'sandbar') {
    r += 30;
    g += 22;
    bl += 10;
  }
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return [c(r), c(g), c(bl)];
}

/** 浪在浅处破碎：沙坝上方有一道白浪（“实际运动”的证据） */
export function breaksAt(x: number): boolean {
  return x >= 77 && x <= 83;
}

export const COAST_LABELS = [
  { x: 10, text: '沙底' },
  { x: 54, text: '海草' },
  { x: 80, text: '沙坝' },
  { x: 106, text: '深水' },
];

/** “你来查”：导师自己从材料里找证据，整理成一份记录 */
export function coastFindings() {
  const head = firstDeeperThan(HEAD_DEPTH);
  return {
    head,
    items: [
      `水深第一次超过 ${HEAD_DEPTH} 米（约没过头顶）在离岸约 ${head} 米处。`,
      `47–61 米的深色是海草，那里水深只有 ${depthAt(47).toFixed(1)}–${depthAt(61).toFixed(1)} 米：颜色深不等于水深。`,
      `76–84 米有沙坝，最浅只有 ${depthAt(80).toFixed(1)} 米，浪在那里破碎成白线；沙坝后面 ${firstDeeperThan(4)} 米起突然超过 4 米。`,
      `100 米外约 ${depthAt(100).toFixed(0)}–${depthAt(120).toFixed(1)} 米深。`,
    ],
    source: `模拟剖面 ${COAST_VERSION}：教学用的虚构数据，不对应真实海域。真实海边要看海图或用测深杆实测。`,
  };
}

// ---------- 活动流程：观察 → 一个小判断 → 测量对照 ----------

export interface CoastState {
  stage: 'observe' | 'guess' | 'measured';
  turns: Turn[];
  observation?: string;
  demoShown: boolean;
  delegated: boolean;
  guessX?: number;
  paused: boolean;
  workId?: string;
  updatedAt: number;
}

export const COAST_Q1 = '从岸边往外走，水会怎么变？说一句你看到的就行。';
export const COAST_Q2 = `你猜走到离岸多远，水会第一次没过头顶（约 ${HEAD_DEPTH} 米）？把小旗拖到你猜的位置，再点「测一测」。`;

export function newCoast(now: number): CoastState {
  return {
    stage: 'observe',
    turns: [{ id: uid('t'), who: 'tutor', text: '这是一段海边的俯视图，左边是沙滩。' + COAST_Q1, at: now, stepId: 'observe' }],
    demoShown: false,
    delegated: false,
    paused: false,
    updatedAt: now,
  };
}

const BLANK = /脑子(一片)?空白|空白|想不出|没思路|不知道|懵|看不出/;
const DELEGATE = /你来查|你查|帮我查|你去查|你找|直接告诉我/;

function clip(s: string, n = 14) {
  return s.length > n ? s.slice(0, n) + '…' : s;
}

/** 学习者说了一句话 */
export function coastSay(st: CoastState, text: string, now: number): CoastState {
  const raw = text.trim();
  if (!raw) return st;
  const t = normalize(raw);
  const me: Turn = { id: uid('t'), who: 'me', text: raw, at: now, stepId: st.stage };
  let s: CoastState = { ...st, turns: [...st.turns, me], updatedAt: now };
  const say = (text: string, extra: Partial<Turn> = {}) => {
    s = { ...s, turns: [...s.turns, { id: uid('t'), who: 'tutor', text, at: now, stepId: s.stage, ...extra }] };
  };
  const intent = detectIntentOnly(raw);
  if (intent === 'pause' || intent === 'stop_forever') {
    say('好，停在这里。图和你说过的话都留着，回来时从这一步接着。', { tone: 'quiet' });
    return { ...s, paused: true };
  }
  if (DELEGATE.test(t) || intent === 'delegate' || intent === 'search') {
    const f = coastFindings();
    say('好，我来查。下面是我从这份剖面里找到的证据：', { layers: [{ title: '证据', body: f.items.join('\n') }, { title: '出处', body: f.source }] });
    say('刚才那道题还留着，你想做的时候再做，不做也没关系。', { tone: 'quiet' });
    return { ...s, delegated: true };
  }
  if (s.stage === 'observe') {
    if (BLANK.test(t) || intent === 'demo') {
      if (!s.demoShown) {
        say('没关系，先不用想象，就看这张图。我示范一处：最靠岸的这段水是浅青色，能透出沙子的颜色。', { layers: [{ title: '我是怎么看的', body: '只说看到的：颜色、哪里变了、变得快还是慢。先不去猜原因。' }] });
        say('该你了：再往外看一点，颜色有什么变化？');
        return { ...s, demoShown: true };
      }
      say('那我们换个看法：用手指沿着图从左往右慢慢划，说出第一个让你觉得「变了」的地方。');
      return s;
    }
    s = { ...s, observation: raw };
    say(`你说「${clip(raw)}」——这是你看到的水色。水色能提示深浅，可它还不是量出来的水深：颜色也会受海底是沙子还是海草影响。`, { tone: 'note' });
    say(COAST_Q2);
    return { ...s, stage: 'guess' };
  }
  say(s.stage === 'guess' ? COAST_Q2 : '剖面已经测完了，可以对照着再看看，或者把这次记录收进笔记。');
  return s;
}

/** 学习者放下小旗：程序沿剖面测量并对照 */
export function coastGuess(st: CoastState, x: number, now: number): CoastState {
  const head = firstDeeperThan(HEAD_DEPTH);
  const gx = Math.round(Math.max(0, Math.min(COAST_LENGTH, x)));
  const diff = gx - head;
  const near = Math.abs(diff) <= 6;
  const inGrass = bottomAt(gx) === 'seagrass';
  const lines = [
    `你猜 ${gx} 米，测出来是 ${head} 米处第一次超过 ${HEAD_DEPTH} 米。`,
    near ? '很接近。' : diff < 0 ? `早了 ${-diff} 米。` : `晚了 ${diff} 米。`,
    inGrass ? '你放在海草那片深色上——那里看着深，测出来只有 1.3–1.5 米。' : '',
    `还有一处意外：再往外，${80} 米左右的沙坝上水又变浅到 ${depthAt(80).toFixed(1)} 米，浪在那里碎成白线；过了沙坝突然变深。`,
  ].filter(Boolean);
  const me: Turn = { id: uid('t'), who: 'me', text: `把小旗放在 ${gx} 米`, at: now, stepId: 'guess' };
  const tutor: Turn = { id: uid('t'), who: 'tutor', text: lines.join(''), at: now, stepId: 'measured', layers: [{ title: '剖面数据', body: coastFindings().items.join('\n') }] };
  return { ...st, stage: 'measured', guessX: gx, turns: [...st.turns, me, tutor], updatedAt: now };
}

export function coastWork(st: CoastState, now: number): Work {
  const head = firstDeeperThan(HEAD_DEPTH);
  return {
    id: uid('w'),
    kind: 'observation',
    projectId: 'p_coast',
    title: '海边：看到的水色和测出的水深',
    question: '从岸边往外走，水会怎么变？',
    firstDraft: st.observation ?? '（没有先写观察）',
    basis: coastFindings().source,
    modifications: st.guessX !== undefined ? [{ at: now, text: `猜测没过头顶的位置：${st.guessX} 米；测得 ${head} 米` }] : [],
    myContribution: [st.observation ? `观察：「${st.observation}」` : '', st.guessX !== undefined ? `猜测：${st.guessX} 米` : ''].filter(Boolean).join('；') || '提出了问题',
    aiContribution: [st.demoShown ? '示范了一处观察' : '', st.delegated ? '按你的要求查了剖面证据' : '', '程序沿剖面测量'].filter(Boolean).join('；'),
    result: `第一次没过头顶在约 ${head} 米；海草处看着深其实浅；沙坝上变浅、过后突然变深。`,
    unresolved: '这是模拟数据。真实海边的水深要看海图或实测，还会随潮汐变化。',
    independent: !st.delegated && !st.demoShown,
    createdAt: now,
    updatedAt: now,
  };
}
