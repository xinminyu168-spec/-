// 界面共享的东西：状态中心、模型、听写、当前打开的是哪一条记录、提示条和弹层。
import { createContext, useCallback, useContext, useRef, useSyncExternalStore, useState, type ReactNode } from 'react';
import type { Store } from '../core/store';
import type { AppState } from '../core/types';
import type { ModelAdapter, TestModelKind } from '../platform/model';
import type { Dictation } from '../platform/dictation';
import type { KV } from '../core/store';

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  tone?: 'normal' | 'quiet' | 'warn';
}

export interface UiSel {
  sessionId?: string;
  reviewId?: string;
  retestId?: string;
  /** 从哪个位置“飞”进全屏页（共享元素过渡） */
  flip?: DOMRect;
  /** 回到操作现场：打开会话时定格在哪一秒 */
  revisitAt?: number;
}

export interface Platform {
  model: ModelAdapter | null;
  dictation: Dictation | null;
  kv: KV;
  host: 'page' | 'web';
}

interface Ctx {
  store: Store;
  platform: Platform;
  sel: UiSel;
  select: (s: UiSel) => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  sheet: ReactNode | null;
  openSheet: (n: ReactNode) => void;
  closeSheet: () => void;
  switchProfile: (p: AppState['meta']['profileId']) => void;
  /** 只在测试档案里可切：模拟模型超时或不可用 */
  modelMode: ModelMode;
  setModelMode: (m: ModelMode) => void;
}

export type ModelMode = 'real' | TestModelKind;

const C = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error('no ctx');
  return c;
}

export function useAppState(): AppState {
  const { store } = useApp();
  return useSyncExternalStore(store.subscribe, store.getState);
}

export function AppProvider(props: { store: Store; platform: Platform; switchProfile: Ctx['switchProfile']; modelMode: ModelMode; setModelMode: (m: ModelMode) => void; children: ReactNode }) {
  const [sel, setSel] = useState<UiSel>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [sheet, setSheet] = useState<ReactNode | null>(null);
  const seq = useRef(0);
  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++seq.current;
    setToasts((xs) => [...xs.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((xs) => xs.filter((x) => x.id !== id)), t.action ? 7000 : 3600);
  }, []);
  const value: Ctx = {
    store: props.store,
    platform: props.platform,
    sel,
    select: (s) => setSel((p) => ({ ...p, ...s })),
    toast,
    toasts,
    dismissToast: (id) => setToasts((xs) => xs.filter((x) => x.id !== id)),
    sheet,
    openSheet: setSheet,
    closeSheet: () => setSheet(null),
    switchProfile: props.switchProfile,
    modelMode: props.modelMode,
    setModelMode: props.setModelMode,
  };
  return <C.Provider value={value}>{props.children}</C.Provider>;
}
