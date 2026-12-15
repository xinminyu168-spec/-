// 时钟：真实时间 + 测试用的偏移。偏移不为 0 时产生的记录都标为“模拟时间”，
// 并且只允许在演示样本和测试档案里使用，不写进本人的学习记录。

export interface Clock {
  now(): number;
  offsetMs: number;
  simulated: boolean;
}

export function makeClock(offsetMs = 0): Clock {
  return {
    offsetMs,
    simulated: offsetMs !== 0,
    now: () => Date.now() + offsetMs,
  };
}

/** 本地日期（不用 toISOString：东八区凌晨会算成前一天） */
export function localDay(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseHM(hm: string): { h: number; m: number } {
  const [h, m] = hm.split(':').map((x) => parseInt(x, 10));
  return { h: Number.isFinite(h) ? h : 0, m: Number.isFinite(m) ? m : 0 };
}

/** 某一天（本地）某个时刻的时间戳 */
export function atLocal(dayMs: number, hm: string): number {
  const d = new Date(dayMs);
  const { h, m } = parseHM(hm);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

export function startOfLocalDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function addLocalDays(ms: number, days: number): number {
  const d = new Date(ms);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export function fmtWhen(ms: number, now: number): string {
  const diff = ms - now;
  const sameDay = localDay(ms) === localDay(now);
  const d = new Date(ms);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (diff <= 0) return '现在';
  if (diff < HOUR) return `${Math.max(1, Math.round(diff / MIN))} 分钟后`;
  if (sameDay) return `今天 ${hm}`;
  if (localDay(ms) === localDay(addLocalDays(now, 1))) return `明天 ${hm}`;
  const days = Math.round((startOfLocalDay(ms) - startOfLocalDay(now)) / DAY);
  if (days < 7) return `${days} 天后 ${hm}`;
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

export function fmtAgo(ms: number, now: number): string {
  const diff = now - ms;
  if (diff < MIN) return '刚刚';
  if (diff < HOUR) return `${Math.round(diff / MIN)} 分钟前`;
  if (localDay(ms) === localDay(now)) return '今天早些时候';
  if (localDay(ms) === localDay(addLocalDays(now, -1))) return '昨天';
  const days = Math.round((startOfLocalDay(now) - startOfLocalDay(ms)) / DAY);
  if (days < 30) return `${days} 天前`;
  const d = new Date(ms);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}
