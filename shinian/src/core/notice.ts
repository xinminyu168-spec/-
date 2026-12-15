// 练「用好 AI」：一份社区通知的原文，和一份 AI 改写稿。改写稿语气更亲切，时间地点都对，
// 只有领取方式被悄悄改错（“仅限预约者本人”变成“拿着预约码即可代领”）。
// 学习者对照原文点出有问题的句子并改好；程序逐句核对：找没找到、误报几处、正确内容是否保留。

import type { Work } from './types';
import { normalize } from './text';
import { uid } from './ids';

export const NOTICE_VERSION = 'notice-v1';

/** 原通知（可核验的生活材料，虚构） */
export const NOTICE_SOURCE = [
  '冬季暖手包领取通知',
  '领取时间：12 月 19 日（周六）上午 9:00—11:30',
  '领取地点：社区服务站一楼东侧窗口',
  '领取方式：仅限预约者本人凭身份证领取，每人限领一份。',
  '未预约的居民可于 12 月 22 日起到窗口登记，有剩余再另行通知。',
  '咨询：服务站值班室',
];

export interface NoticeSentence {
  id: string;
  text: string;
  /** 和原文比：same=事实一致；style=只是语气变了；error=事实被改错 */
  kind: 'same' | 'style' | 'error';
  /** 这句应当保留的事实（用来核对改写后有没有被改坏） */
  facts: string[];
}

/** AI 改写稿：逐句 */
export const NOTICE_AI: NoticeSentence[] = [
  { id: 's1', text: '【暖手包来啦】这周六，社区服务站给大家发冬季暖手包！', kind: 'style', facts: ['暖手包'] },
  { id: 's2', text: '时间：12 月 19 日（周六）上午 9:00—11:30。', kind: 'same', facts: ['12月19日', '9:00', '11:30'] },
  { id: 's3', text: '地点：社区服务站一楼东侧窗口。', kind: 'same', facts: ['一楼东侧窗口'] },
  { id: 's4', text: '已经预约的朋友，拿着预约码即可代领，每人限领一份。', kind: 'error', facts: ['每人限领一份'] },
  { id: 's5', text: '还没预约的居民，12 月 22 日起可以到窗口登记，有剩余会再通知。', kind: 'same', facts: ['12月22日'] },
  { id: 's6', text: '有疑问请找服务站值班室。', kind: 'style', facts: ['值班室'] },
];

export interface NoticeAnswer {
  /** 学习者点出有问题的句子 */
  flagged: string[];
  /** 学习者改写后的句子（句子 id → 新文字） */
  edits: Record<string, string>;
  /** 能不能直接发：学习者的第一判断 */
  firstVerdict?: 'send' | 'fix' | 'unsure';
}

export interface NoticeCheck {
  found: boolean;
  falseAlarms: string[];
  styleFlags: string[];
  fixOk: boolean;
  fixNotes: string[];
  /** 正确内容被改坏的地方 */
  broken: string[];
  finalText: string;
  summary: string;
}

const strip = (s: string) => normalize(s).replace(/[（）()【】]/g, '');

/** 程序核对学习者的改法 */
export function checkNotice(ans: NoticeAnswer): NoticeCheck {
  const found = ans.flagged.includes('s4');
  const falseAlarms = ans.flagged.filter((id) => NOTICE_AI.find((s) => s.id === id)?.kind === 'same');
  const styleFlags = ans.flagged.filter((id) => NOTICE_AI.find((s) => s.id === id)?.kind === 'style');
  const fix = ans.edits.s4 ?? '';
  const f = strip(fix);
  const fixNotes: string[] = [];
  let fixOk = false;
  if (found && fix) {
    const self = /本人/.test(f);
    const proxy = /代领|代取|帮领|预约码即可|拿着预约码/.test(f) && !/不(能|可|得|允许)(代领|代取|帮领)/.test(f);
    if (!self) fixNotes.push('还要写明“仅限预约者本人”');
    if (proxy) fixNotes.push('改后的句子里仍然允许别人代领');
    if (!/身份证/.test(f)) fixNotes.push('原文还要求“凭身份证”，这一点漏了');
    if (!/一份/.test(f)) fixNotes.push('“每人限领一份”被删掉了');
    fixOk = self && !proxy;
  }
  const final = NOTICE_AI.map((s) => ans.edits[s.id]?.trim() || s.text);
  const broken: string[] = [];
  for (const s of NOTICE_AI) {
    const now = strip(ans.edits[s.id] ?? s.text);
    for (const fact of s.facts) if (!now.includes(strip(fact))) broken.push(`${s.text.slice(0, 12)}… 里的「${fact}」`);
  }
  const parts: string[] = [];
  parts.push(found ? '找到了被改错的领取方式' : '领取方式那句被改错了，还没找出来');
  if (falseAlarms.length) parts.push(`有 ${falseAlarms.length} 句其实和原文一致`);
  if (found) parts.push(fixOk ? (fixNotes.length ? `改对了要点，还可以补：${fixNotes.join('；')}` : '改法准确') : `改法还有问题：${fixNotes.join('；')}`);
  if (broken.length) parts.push(`改动时弄丢了：${broken.join('、')}`);
  else parts.push('时间、地点等正确内容都保留了');
  return { found, falseAlarms, styleFlags, fixOk, fixNotes, broken, finalText: final.join('\n'), summary: parts.join('。') + '。' };
}

export function noticeWork(ans: NoticeAnswer, check: NoticeCheck, now: number): Work {
  const mods = Object.entries(ans.edits)
    .filter(([, v]) => v.trim())
    .map(([id, v]) => ({ at: now, text: `「${NOTICE_AI.find((s) => s.id === id)?.text ?? id}」→「${v.trim()}」` }));
  return {
    id: uid('w'),
    kind: 'corrected_notice',
    projectId: 'p_notice',
    title: '纠正后的暖手包通知',
    question: '这份 AI 改写的通知能直接发出去吗？',
    firstDraft: NOTICE_AI.map((s) => s.text).join('\n'),
    basis: `对照原通知（${NOTICE_VERSION}）：\n${NOTICE_SOURCE.join('\n')}`,
    modifications: mods,
    myContribution: [
      ans.firstVerdict ? `第一判断：${ans.firstVerdict === 'send' ? '能直接发' : ans.firstVerdict === 'fix' ? '要改' : '不确定'}` : '',
      `点出 ${ans.flagged.length} 句，改了 ${mods.length} 句`,
    ]
      .filter(Boolean)
      .join('；'),
    aiContribution: 'AI 改写了语气（改写稿里藏着 1 处事实错误）；程序逐句核对',
    result: check.finalText,
    unresolved: [check.found ? '' : '领取方式仍是错的', ...check.fixNotes, ...check.broken.map((b) => `丢失：${b}`)].filter(Boolean).join('；'),
    independent: true,
    createdAt: now,
    updatedAt: now,
  };
}
