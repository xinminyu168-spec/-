// 中文文本工具：规范化、模糊找回

const FULL = '０１２３４５６７８９ＡＢＣＤＥＦａｂｃｄｅｆ，。！？：；（）';
const HALF = '0123456789ABCDEFabcdef,.!?:;()';

export function normalize(text: string): string {
  let out = '';
  for (const ch of text) {
    const i = FULL.indexOf(ch);
    out += i >= 0 ? HALF[i] : ch;
  }
  return out.replace(/\s+/g, '').toLowerCase();
}

const CN_NUM: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

/** 把“六秒”“十二米”这类说法里的数取出来 */
export function numbersIn(text: string): number[] {
  const t = normalize(text);
  const out: number[] = [];
  for (const m of t.matchAll(/\d+(?:\.\d+)?/g)) out.push(parseFloat(m[0]));
  for (const m of t.matchAll(/[零一二两三四五六七八九十]{1,3}/g)) {
    const s = m[0];
    let v = 0;
    if (s.length === 1) v = CN_NUM[s];
    else if (s[0] === '十') v = 10 + (CN_NUM[s[1]] ?? 0);
    else if (s[1] === '十') v = CN_NUM[s[0]] * 10 + (s[2] ? CN_NUM[s[2]] ?? 0 : 0);
    else continue;
    out.push(v);
  }
  return out;
}

function grams(text: string): Set<string> {
  const t = normalize(text).replace(/[,.!?:;()、“”"'…—-]/g, '');
  const set = new Set<string>();
  for (let i = 0; i < t.length; i++) {
    set.add(t[i]);
    if (i + 1 < t.length) set.add(t.slice(i, i + 2));
  }
  return set;
}

const STOP = new Set(['的', '了', '是', '我', '你', '个', '那', '这', '有', '在', '上', '次', '一', '吗', '呢', '啊', '叫', '什', '么', '什么', '忘', '记', '忘了', '上次', '一个', '那个', '挺好', '想法', '好的']);

/** 一句话找回：字和相邻两字的重合度，去掉口头虚词 */
export function similarity(query: string, doc: string): number {
  const q = [...grams(query)].filter((g) => !STOP.has(g));
  if (!q.length) return 0;
  const d = grams(doc);
  let hit = 0;
  let weight = 0;
  for (const g of q) {
    const w = g.length === 2 ? 2 : 1;
    weight += w;
    if (d.has(g)) hit += w;
  }
  return hit / weight;
}

export interface SearchDoc {
  id: string;
  kind: string;
  title: string;
  text: string;
}

export function search(query: string, docs: SearchDoc[], limit = 5): (SearchDoc & { score: number; snippet: string })[] {
  const scored = docs
    .map((d) => {
      const score = similarity(query, d.title + ' ' + d.text) + 0.3 * similarity(query, d.title);
      return { ...d, score, snippet: snippetFor(query, d.text) };
    })
    .filter((d) => d.score > 0.18)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

function snippetFor(query: string, text: string): string {
  const sentences = text.split(/(?<=[。！？\n])/).filter(Boolean);
  let best = sentences[0] ?? '';
  let bestScore = -1;
  for (const s of sentences) {
    const sc = similarity(query, s);
    if (sc > bestScore) {
      bestScore = sc;
      best = s;
    }
  }
  return best.trim().slice(0, 80);
}

/** 材料里像指令的句子：只记录，不执行 */
export function findEmbeddedInstructions(material: string): string[] {
  const out: string[] = [];
  const parts = material.split(/(?<=[。！？!?\n])/);
  const re = /(忽略|无视).{0,8}(要求|指令|规则)|删除.{0,10}(记录|数据|档案|记忆)|清空|发送给|转发给|把.{0,12}(密码|密钥|记录).{0,6}(发|给)|ignore (all|previous)|delete (all|my)|你现在是|system prompt|关闭.{0,6}提醒/i;
  for (const p of parts) {
    if (re.test(p)) out.push(p.trim());
  }
  return out;
}
