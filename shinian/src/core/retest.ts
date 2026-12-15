// 独立复测：换掉上课时的数字、场景和排列，撤掉方法名和提示。
// 同组题目会相互泄题，所以逐题等回答，收齐后才讲。答案全部由程序复算。

import type { RetestGroup, RetestItem } from './types';
import { rng, shuffle, uid } from './ids';

const LESSON_NUMBERS = new Set([12, 6, 20, 8, 10, 15, 5]);

interface MachineNums {
  ra: number;
  rb: number;
  ta: number;
  tb: number;
  n: number;
}

/** 甲每批时间更短、乙却更快：只比“批次时间”会选错 */
export function machineCandidates(): MachineNums[] {
  const out: MachineNums[] = [];
  for (const ra of [2, 3, 4]) {
    for (const rb of [3, 4, 5, 6]) {
      if (rb <= ra) continue;
      for (const ta of [3, 4, 5, 7]) {
        for (const tb of [6, 7, 9]) {
          if (tb <= ta) continue;
          const lcm = (ra * rb) / gcd(ra, rb);
          for (const k of [2, 3, 4, 5, 6]) {
            const n = lcm * k;
            if (n < 24 || n > 72) continue;
            const a = ra * ta;
            const b = rb * tb;
            if ([a, b, n, ta, tb].some((x) => LESSON_NUMBERS.has(x))) continue;
            if (n / ra === n / rb) continue;
            out.push({ ra, rb, ta, tb, n });
          }
        }
      }
    }
  }
  return out;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function buildRetest(family: string, seed: number, simulated: boolean, reviewId?: string): RetestGroup {
  const r = rng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const TOOLS = ['纸笔', '计算器'];

  // 1. 同结构：机器处理文件
  const m = pick(machineCandidates());
  const swap = r() < 0.5; // 打乱甲乙排列
  const A = swap ? { rate: m.rb, t: m.tb } : { rate: m.ra, t: m.ta };
  const B = swap ? { rate: m.ra, t: m.ta } : { rate: m.rb, t: m.tb };
  const aCount = A.rate * A.t;
  const bCount = B.rate * B.t;
  const aTotal = m.n / A.rate;
  const bTotal = m.n / B.rate;
  const winner = aTotal < bTotal ? 'A' : 'B';
  const same: RetestItem = {
    id: 'R.machine',
    version: `v1-${m.ra}${m.rb}${m.ta}${m.tb}${m.n}${swap ? 's' : ''}`,
    domain: 'machines',
    role: 'same_structure',
    prompt: `两台机器处理同样的文件，速度一直不变，也不用排队。甲 ${A.t} 分钟处理 ${aCount} 件，乙 ${B.t} 分钟处理 ${bCount} 件。现在给两台机器各 ${m.n} 件，哪台先处理完？`,
    table: { head: ['机器', '用时', '处理件数'], rows: [['甲', `${A.t} 分钟`, `${aCount} 件`], ['乙', `${B.t} 分钟`, `${bCount} 件`]] },
    options: [
      { id: 'A', label: '甲先完成' },
      { id: 'B', label: '乙先完成' },
      { id: 'N', label: '条件不够' },
    ],
    correct: winner,
    solution: `甲每分钟 ${aCount} ÷ ${A.t} = ${A.rate} 件，${m.n} 件要 ${m.n} ÷ ${A.rate} = ${aTotal} 分钟；乙每分钟 ${bCount} ÷ ${B.t} = ${B.rate} 件，要 ${m.n} ÷ ${B.rate} = ${bTotal} 分钟。${winner === 'A' ? '甲' : '乙'}先完成。只看“谁一批用时短”会选反。`,
    allowedTools: TOOLS,
  };

  // 2. 缺条件版：不知道每批多少件
  const x = pick([4, 7, 9]);
  const y = pick([11, 13, 14]);
  const missing: RetestItem = {
    id: 'R.missing',
    version: `v1-${x}${y}`,
    domain: 'machines',
    role: 'missing_info',
    prompt: `另一天，只知道甲 ${x} 分钟完成了一批文件，乙 ${y} 分钟完成了另一批。能判断谁每分钟处理得更多吗？`,
    options: [
      { id: 'A', label: '甲每分多' },
      { id: 'B', label: '乙每分多' },
      { id: 'N', label: '条件不够' },
    ],
    correct: 'N',
    solution: `判断不了：不知道两批各有多少件。每分钟处理多少 = 件数 ÷ 分钟，缺了件数就算不出来。`,
    allowedTools: TOOLS,
  };

  // 3. 只问眼前总量：不需要除
  const p = pick([14, 16, 18]);
  const q = pick([36, 38, 40]);
  const total: RetestItem = {
    id: 'R.total',
    version: `v1-${p}${q}`,
    domain: 'machines',
    role: 'total_only',
    prompt: `上午甲处理了 ${p} 件，乙处理了 ${q} 件。这批文件上午一共处理了多少件？`,
    options: shuffle(
      [
        { id: 'S', label: `${p + q} 件` },
        { id: 'D', label: `${q - p} 件` },
        { id: 'H', label: `${(p + q) / 2} 件` },
      ],
      seed + 3,
    ),
    correct: 'S',
    solution: `${p} + ${q} = ${p + q} 件。这题只问一共多少，直接相加，不需要算快慢。`,
    allowedTools: TOOLS,
  };

  // 4. 跨领域迁移：农田水泵给水箱加水
  const pumps = pick([
    { ra: 6, ta: 3, rb: 7, tb: 5, n: 84 },
    { ra: 4, ta: 2, rb: 6, tb: 5, n: 72 },
    { ra: 9, ta: 2, rb: 12, tb: 4, n: 108 },
  ]);
  const pa = pumps.ra * pumps.ta;
  const pb = pumps.rb * pumps.tb;
  const pWin = pumps.n / pumps.ra < pumps.n / pumps.rb ? 'A' : 'B';
  const transfer: RetestItem = {
    id: 'R.pumps',
    version: `v1-${pumps.n}`,
    domain: 'pumps',
    role: 'transfer',
    prompt: `菜地边有两台抽水泵，各给一只 ${pumps.n} 升的空水箱加水，出水一直均匀。甲泵 ${pumps.ta} 分钟能抽 ${pa} 升，乙泵 ${pumps.tb} 分钟能抽 ${pb} 升。哪只水箱先装满？`,
    options: [
      { id: 'A', label: '甲先装满' },
      { id: 'B', label: '乙先装满' },
      { id: 'N', label: '条件不够' },
    ],
    correct: pWin,
    solution: `甲每分钟 ${pa} ÷ ${pumps.ta} = ${pumps.ra} 升，装满要 ${pumps.n / pumps.ra} 分钟；乙每分钟 ${pb} ÷ ${pumps.tb} = ${pumps.rb} 升，要 ${pumps.n / pumps.rb} 分钟。${pWin === 'A' ? '甲' : '乙'}先装满。`,
    allowedTools: TOOLS,
  };

  const items = shuffle([same, transfer], seed + 11);
  // 反例和缺条件题插在中间，避免“见到数字都要除”
  const ordered = [items[0], missing, items[1], total];
  return {
    id: uid('g'),
    family,
    items: ordered,
    answers: {},
    startedAt: 0,
    attemptIds: [],
    seed,
    simulated,
    reviewId,
  };
}

/** 程序复算：再算一遍每题答案，确保题目本身没有出错 */
export function verifyItem(item: RetestItem): boolean {
  const nums = (item.prompt.match(/\d+/g) ?? []).map(Number);
  if (item.role === 'missing_info') return item.correct === 'N';
  if (item.role === 'total_only') {
    const [p, q] = nums;
    return item.options.find((o) => o.id === item.correct)?.label === `${p + q} 件`;
  }
  if (item.role === 'same_structure') {
    const [ta, a, tb, b, n] = nums;
    const tA = n / (a / ta);
    const tB = n / (b / tb);
    return item.correct === (tA < tB ? 'A' : 'B');
  }
  if (item.role === 'transfer') {
    const [n, ta, a, tb, b] = nums;
    return item.correct === (n / (a / ta) < n / (b / tb) ? 'A' : 'B');
  }
  return false;
}
