// 页面只用 #名字 路由（Claude 页面的要求）。具体打开哪一条记录放在界面状态里。
import { useSyncExternalStore } from 'react';

export type Tab = 'today' | 'notes' | 'progress' | 'me';
export type View = Tab | 'lesson' | 'retest' | 'recall' | 'notice' | 'coast' | 'timer';
export const TABS: Tab[] = ['today', 'notes', 'progress', 'me'];
const VIEWS: View[] = [...TABS, 'lesson', 'retest', 'recall', 'notice', 'coast', 'timer'];

function read(): View {
  const h = (typeof location !== 'undefined' ? location.hash : '').replace(/^#/, '');
  return (VIEWS as string[]).includes(h) ? (h as View) : 'today';
}

let current = read();
/** 这一页是不是从应用里推进来的（直接打开链接时，返回不能退出应用） */
let pushed = 0;
const subs = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    current = read();
    if (isTab(current)) pushed = 0;
    subs.forEach((f) => f());
  });
}

export function useRoute(): View {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => current,
  );
}

export function isTab(v: View): v is Tab {
  return (TABS as string[]).includes(v);
}

/** 全屏页：压入历史，返回手势能退回来 */
export function go(v: View) {
  if (current === v) return;
  if (isTab(v) && isTab(current)) {
    location.replace('#' + v);
  } else {
    pushed++;
    location.hash = v;
  }
}

/** 从全屏页退回 */
export function goBack(fallback: Tab = 'today') {
  if (pushed > 0 && !isTab(current)) {
    pushed--;
    history.back();
  } else location.replace('#' + fallback);
}
