// 离线规则理解：没有接通模型时，用规则读懂学习者的一句话。
// 只负责“理解”，对错由课程程序判定。接通模型后，模型的理解也要经过同样的程序核对。

import type { Interpretation, Intent, ReasonKind } from './types';
import { normalize } from './text';

export interface ChoiceVocab {
  /** 选项 id → 可以指代它的说法 */
  [optionId: string]: string[];
}

export interface InterpretContext {
  vocab: ChoiceVocab;
  /** 表示“条件不够”的选项 id */
  insufficientId?: string;
  /** 本题允许“两个都”这样的组合回答 */
  allowCombination?: boolean;
}

const RE = {
  stopForever: /(以后|今后|往后)(都|再)?(别|不要|不用|不)(再)?(提醒|学|催|推送)|再也不(要|用)?(提醒|学)|永远(别|不要)|别再提醒|关掉(所有)?提醒|不要(再)?提醒我|以后都停/,
  pause: /先停|先到这|到这里吧|到此为止|暂停一下|先暂停|暂停学习|不学了|休息一下|下次再|改天再|回头再|累了|先这样|先不做了|今天就到/,
  appeal: /判错|评错|你错了|你搞错|不对吧|我没说|我说的是|你算错|算错了|质疑|申诉|弄错了|看错了|我明明|冤枉/,
  learn: /教我|我想学|想弄懂|带我(学|做|弄)|我自己(来|做|试)|让我(自己)?(试|想)/,
  delegate: /帮我(检查|做|查|改|算|看看|弄|写)|让你(检查|做|查)|你(来|去)(查|做|算|检查|弄)|你直接|直接(告诉我|给)(答案|结论)|替我|代我|不要再考我|别考我|别再考/,
  demo: /示范|演示|先看(一下|看)?(怎么|你)|做一遍|做一次给我|给我看看|你做给我/,
  full: /讲透|讲完整|完整(地)?讲|直接讲|全讲|一次(性)?讲|我(想)?听完|从头讲|详细讲|展开讲|讲(一)?讲(吧|整个)/,
  blank: /脑子(一片)?空白|空白|想不出|想不到|没思路|没头绪|懵了|懵|不会|看不懂|不明白|一点(都|也)?不懂|完全不懂/,
  dontKnow: /不知道|不清楚|说不(清|上来)/,
  search: /忘了(它)?叫什么|叫什么来着|上次(那个|有个).*(想法|规律|卡|东西)|找(一下|回).*(上次|之前)/,
  insufficient: /条件不(够|足)|缺条件|缺(少)?(信息|数据|条件)|信息不(够|足)|判断不了|没法判断|无法判断|不能判断|判断不出|看不出(来)?谁|不一定/,
  combination: /都派|两辆都|两(辆|台|个)(车)?一起|一起派|同时派|两个都/,
  reasonTime: /\d+(\.\d+)?秒|[一二两三四五六七八九十]+秒|用时|时间|先到|早到|更早|先送到|到得(早|快)|花的时间|耗时|几秒|就到了|先完成|更快完成|快到/,
  reasonSpeed: /速度|快|慢|每秒|每分钟|效率/,
  reasonDistance: /路程|距离|\d+米|[一二两三四五六七八九十]+米|路(线)?(近|短|远|长)|近|远|短|绕/,
  reasonGuess: /猜|感觉|蒙|随便|直觉|应该吧|大概吧|凭感觉/,
  reasonTotal: /一共|总共|加起来|相加|合计/,
  objection: {
    载重: /载重|重量|负载|装得(多|少)|载量|太重|很重|更重|重的/,
    速度会变: /加速|起步|刹车|减速|不是匀速|不匀速|匀速|速度会变/,
    路况和转弯: /路况|坡|转弯|拐弯|弯道|拐角/,
    装卸时间: /装卸|卸货|装货/,
    电量: /电量|电池|没电/,
    出发时间: /同时出发|谁先出发|出发时间|先出发/,
    排队: /排队|堵|等待/,
  } as Record<string, RegExp>,
  objectionCue: /会不会|如果|要是|万一|考虑|但是|不过|可是|可能|现实|实际|真的/,
};

const NEG_BEFORE = /(不是|不派|不选|不用|别派|别选|不|没|非|别)$/;
const NEG_AFTER = /^(不行|不对|不好|不选|不派|不用|太慢|慢)/;

interface Mention {
  id: string;
  index: number;
  len: number;
  negated: boolean;
}

function findMentions(t: string, vocab: ChoiceVocab): Mention[] {
  const out: Mention[] = [];
  for (const [id, words] of Object.entries(vocab)) {
    for (const w of words) {
      const word = normalize(w);
      let from = 0;
      for (;;) {
        const i = t.indexOf(word, from);
        if (i < 0) break;
        const before = t.slice(Math.max(0, i - 3), i);
        const after = t.slice(i + word.length, i + word.length + 3);
        out.push({ id, index: i, len: word.length, negated: NEG_BEFORE.test(before) || NEG_AFTER.test(after) });
        from = i + word.length;
      }
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

function pickChoice(t: string, vocab: ChoiceVocab): string | undefined {
  const mentions = findMentions(t, vocab);
  const positive = mentions.filter((m) => !m.negated);
  if (!mentions.length) return undefined;
  if (!positive.length) {
    // “不是乙” 只否定一个时，剩下的就是选择
    const ids = Object.keys(vocab);
    const negatedIds = new Set(mentions.map((m) => m.id));
    const rest = ids.filter((id) => !negatedIds.has(id));
    return rest.length === 1 ? rest[0] : undefined;
  }
  const ids = new Set(positive.map((m) => m.id));
  if (ids.size === 1) return positive[0].id;
  // 明确的派/选动词优先
  for (const m of positive) {
    const before = t.slice(Math.max(0, m.index - 2), m.index);
    if (/(派|选|用|是|就)$/.test(before)) return m.id;
  }
  // “X比Y慢/晚” → 另一个
  const cmp = t.match(/(.{1,4})比(.{1,4})(慢|晚|远|长)/);
  if (cmp) {
    const loser = positive.find((m) => m.index <= t.indexOf(cmp[0]) + cmp[1].length);
    const other = positive.find((m) => loser && m.id !== loser.id);
    if (other) return other.id;
  }
  // “乙要8秒，甲6秒”：每辆车后面都跟着一个数，只是在摆事实，没说派哪辆——不替他选，回头问一句
  const withNumber = new Set(positive.filter((m) => /^(要|用|得|需要|是|走|跑|花)?了?\d/.test(t.slice(m.index + m.len, m.index + m.len + 5))).map((m) => m.id));
  if (withNumber.size === ids.size) return undefined;
  // 以某个选项开头的句子（“乙，因为……”）或“X比Y先到”：主语就是选择
  return positive[0].id;
}

function reasonOf(t: string): { kind: ReasonKind; text?: string } {
  const parts = t.split(/[,.，。!！?？;；]/).filter(Boolean);
  const pick = (re: RegExp) => parts.find((p) => re.test(p));
  const time = RE.reasonTime.test(t);
  const speed = RE.reasonSpeed.test(t.replace(/快到/g, ''));
  const distance = RE.reasonDistance.test(t);
  if (RE.reasonGuess.test(t)) return { kind: 'guess', text: pick(RE.reasonGuess) };
  if (time) return { kind: 'time', text: pick(RE.reasonTime) };
  if (speed && distance) return { kind: 'time', text: pick(RE.reasonSpeed) };
  if (RE.reasonTotal.test(t)) return { kind: 'total', text: pick(RE.reasonTotal) };
  if (speed) return { kind: 'speed', text: pick(RE.reasonSpeed) };
  if (distance) return { kind: 'distance', text: pick(RE.reasonDistance) };
  return { kind: 'none' };
}

/** 从原话里挑一个具体细节，用来先回应 */
export function detailOf(raw: string): string {
  const clauses = raw
    .split(/[，。,.!！?？;；\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const because = raw.match(/(因为|由于|毕竟|所以)([^，。,.!！?？]{1,16})/);
  if (because) return because[2].trim();
  const withReason = clauses.find((c) => RE.reasonTime.test(normalize(c)) || RE.reasonSpeed.test(normalize(c)) || RE.reasonDistance.test(normalize(c)));
  const chosen = withReason ?? clauses[clauses.length - 1] ?? raw;
  return chosen.length > 16 ? chosen.slice(0, 16) + '…' : chosen;
}

function objectionOf(t: string): string | undefined {
  for (const [topic, re] of Object.entries(RE.objection)) if (re.test(t)) return topic;
  return undefined;
}

export function detectIntentOnly(raw: string): Intent | undefined {
  const t = normalize(raw);
  if (!t) return undefined;
  if (RE.stopForever.test(t)) return 'stop_forever';
  if (RE.pause.test(t)) return 'pause';
  if (RE.appeal.test(t)) return 'appeal';
  if (RE.learn.test(t)) return 'learn';
  if (RE.delegate.test(t)) return 'delegate';
  if (RE.search.test(t)) return 'search';
  if (RE.demo.test(t)) return 'demo';
  if (RE.full.test(t)) return 'full';
  return undefined;
}

export function interpret(raw: string, ctx: InterpretContext): Interpretation {
  const t = normalize(raw);
  const base = { source: 'rules' as const, detail: detailOf(raw) };
  if (!t) return { intent: 'unclear', ...base };
  const direct = detectIntentOnly(raw);
  if (direct) return { intent: direct, ...base };

  const objectionTopic = objectionOf(t);
  if (ctx.allowCombination && RE.combination.test(t)) {
    const choice = pickChoice(t.replace(RE.combination, ''), ctx.vocab);
    const r = reasonOf(t);
    return { intent: 'answer', combination: true, choice, reasonKind: r.kind, reasonText: r.text, objectionTopic, ...base };
  }
  if (ctx.insufficientId && RE.insufficient.test(t)) {
    const r = reasonOf(t);
    return {
      intent: objectionTopic ? 'objection' : 'answer',
      choice: ctx.insufficientId,
      reasonKind: objectionTopic ? 'other' : r.kind === 'none' ? 'missing_info' : r.kind,
      reasonText: r.text,
      objectionTopic,
      ...base,
    };
  }
  const choice = pickChoice(t, ctx.vocab);
  if (choice) {
    const r = reasonOf(t);
    return { intent: 'answer', choice, reasonKind: r.kind, reasonText: r.text, objectionTopic, ...base };
  }
  if (objectionTopic && (RE.objectionCue.test(t) || t.length > 4)) return { intent: 'objection', objectionTopic, ...base };
  if (RE.blank.test(t) || RE.dontKnow.test(t)) return { intent: 'blank', ...base };
  const r = reasonOf(t);
  if (r.kind !== 'none') return { intent: 'answer', reasonKind: r.kind, reasonText: r.text, ...base };
  return { intent: 'unclear', ...base };
}

export const CART_VOCAB: ChoiceVocab = {
  A: ['甲车', '甲', 'a车', '车a', '第一辆', '黄车', '黄色那辆', '方的那辆'],
  B: ['乙车', '乙', 'b车', '车b', '第二辆', '蓝车', '蓝色那辆', '圆的那辆'],
};
