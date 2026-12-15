// 外壳：竖屏底部四个标签，横屏和平板改成左侧竖排；全屏页从右侧推入，可被返回手势打断。
// 应用内提醒每 30 秒看一次（同一件事只提醒一次），点提醒直接回到那一步。
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useApp, useAppState } from './ctx';
import { go, isTab, TABS, useRoute, type Tab, type View } from './router';
import { Icon } from './components/kit';
import { spring } from './motion';
import { TodayScreen } from './screens/Today';
import { NotesScreen } from './screens/Notes';
import { ProgressScreen } from './screens/Progress';
import { MeScreen } from './screens/Me';
import { LessonScreen } from './screens/Lesson';
import { RetestScreen } from './screens/Retest';
import { RecallScreen } from './screens/Recall';
import { NoticeScreen } from './screens/Notice';
import { CoastScreen } from './screens/Coast';
import { TimerScreen } from './screens/Timer';
import { setHaptics, haptic } from '../platform/haptics';
import { showNotification } from '../platform/notify';
import { online } from '../platform/host';
import type { Reminder } from '../core/reminders';
import type { Target } from '../core/types';

const TAB_TEXT: Record<Tab, string> = { today: '今天', notes: '笔记', progress: '进展', me: '我的' };

function TabScreen({ tab }: { tab: Tab }) {
  switch (tab) {
    case 'today':
      return <TodayScreen />;
    case 'notes':
      return <NotesScreen />;
    case 'progress':
      return <ProgressScreen />;
    case 'me':
      return <MeScreen />;
  }
}

function FullScreen({ view }: { view: Exclude<View, Tab> }) {
  switch (view) {
    case 'lesson':
      return <LessonScreen />;
    case 'retest':
      return <RetestScreen />;
    case 'recall':
      return <RecallScreen />;
    case 'notice':
      return <NoticeScreen />;
    case 'coast':
      return <CoastScreen />;
    case 'timer':
      return <TimerScreen />;
  }
}

/** 点提醒或通知：打开那条记录所在的那一步 */
export function useOpenTarget() {
  const { store, select } = useApp();
  return (t?: Target) => {
    if (!t) return go('today');
    if (t.kind === 'session') {
      select({ sessionId: t.id, revisitAt: undefined, flip: undefined });
      return go('lesson');
    }
    if (t.kind === 'review') {
      const r = store.state.reviews[t.id];
      if (r?.kind === 'retest') {
        const g = store.startRetest(r.id);
        select({ retestId: g.id });
        return go('retest');
      }
      select({ reviewId: t.id });
      return go('recall');
    }
    if (t.kind === 'retest') {
      const g = store.startRetest();
      select({ retestId: g.id });
      return go('retest');
    }
    go('notes');
  };
}

export function App() {
  const { store, sheet, toasts, dismissToast, toast } = useApp();
  const state = useAppState();
  const route = useRoute();
  const lastTab = useRef<Tab>('today');
  if (isTab(route)) lastTab.current = route;
  const tab = lastTab.current;
  const full = isTab(route) ? null : route;
  const openTarget = useOpenTarget();
  const [banner, setBanner] = useState<Reminder | null>(null);
  const [offline, setOffline] = useState(!online());

  // 设置：动效、震动、字号
  useEffect(() => setHaptics(state.settings.haptics), [state.settings.haptics]);
  useEffect(() => {
    document.documentElement.style.fontSize = `${Math.round(state.settings.textScale * 100)}%`;
  }, [state.settings.textScale]);
  const reduced = state.settings.reducedMotion === 'on' ? 'always' : state.settings.reducedMotion === 'off' ? 'never' : 'user';

  // 应用内提醒
  useEffect(() => {
    const off = store.onEvent((e) => {
      if (e.type !== 'reminder' || !e.reminder) return;
      const r = e.reminder;
      setBanner(r);
      haptic('reveal');
      if (store.state.reminders.system && document.visibilityState === 'hidden') showNotification(r.title, r.body, () => openTarget(r.target));
    });
    const tick = () => store.tickReminders(store.state.reminders.system && document.visibilityState === 'hidden' ? 'system' : 'in_app');
    const first = setTimeout(tick, 1500);
    const id = setInterval(tick, 30_000);
    const vis = () => {
      if (document.visibilityState === 'hidden') void store.flush();
      else tick();
    };
    document.addEventListener('visibilitychange', vis);
    const hide = () => void store.flush();
    window.addEventListener('pagehide', hide);
    return () => {
      off();
      clearTimeout(first);
      clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('pagehide', hide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  useEffect(() => {
    const on = () => {
      setOffline(false);
      toast({ text: '又联网了', tone: 'quiet' });
    };
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [toast]);

  const pid = state.meta.profileId;
  return (
    <MotionConfig reducedMotion={reduced}>
      <div className={'app' + (full ? ' has-full' : '')} data-profile={pid}>
        {pid !== 'me' && (
          <div className="profile-band" id="profile-band">
            {pid === 'sample' ? '样例档案' : '测试档案'}
            {state.meta.clockOffsetMs ? ' · 模拟时间' : ''} · 记录不进你自己的档案
          </div>
        )}
        {offline && (
          <div className="offline-band" role="status" id="offline-band">
            没联网：课和练习照常能做，Claude 暂时用不了，会改用本机规则。
          </div>
        )}
        <nav className="tabs" aria-label="主要页面" inert={full ? true : undefined}>
          {TABS.map((t) => (
            <button key={t} type="button" id={`tab-${t}`} className={'tab' + (t === tab ? ' on' : '')} aria-current={t === tab ? 'page' : undefined} onClick={() => go(t)}>
              {t === tab && <motion.span layoutId="tab-pill" className="tab-pill" transition={spring.soft} />}
              <Icon name={t} size={22} />
              <span>{TAB_TEXT[t]}</span>
            </button>
          ))}
        </nav>
        <main className="tab-body" inert={full ? true : undefined}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={tab} className="tab-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring.soft}>
              <TabScreen tab={tab} />
            </motion.div>
          </AnimatePresence>
        </main>
        <AnimatePresence>
          {full && (
            <motion.div key={full} className="full" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={spring.page}>
              <ErrorBoundary>
                <FullScreen view={full} />
              </ErrorBoundary>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {banner && (
            <motion.div className="banner" role="status" id="reminder-banner" initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -80, opacity: 0 }} transition={spring.sheet}>
              <div>
                <b>{banner.title}</b>
                <p>{banner.body}</p>
              </div>
              <div className="row gap">
                <button
                  type="button"
                  className="btn btn-primary small"
                  id="reminder-go"
                  onClick={() => {
                    openTarget(banner.target);
                    setBanner(null);
                  }}
                >
                  去做
                </button>
                <button type="button" className="btn btn-quiet small" onClick={() => setBanner(null)}>
                  关掉
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="toasts" aria-live="polite">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div key={t.id} layout className={'toast ' + (t.tone ?? '')} initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={spring.soft}>
                <span>{t.text}</span>
                {t.action && (
                  <button
                    type="button"
                    onClick={() => {
                      t.action!.run();
                      dismissToast(t.id);
                    }}
                  >
                    {t.action.label}
                  </button>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <AnimatePresence>{sheet && <motion.div key="sheet" className="sheet-host" exit={{ opacity: 1 }}>{sheet}</motion.div>}</AnimatePresence>
      </div>
    </MotionConfig>
  );
}

/** 某一页出错时不让整个应用白屏：数据还在，可以回到今天 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="screen pad crash" role="alert">
        <h2>这一页出了问题</h2>
        <p>你的记录都还在。可以先回到「今天」，再试一次。</p>
        <p className="small muted">{this.state.error.message}</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            this.setState({ error: null });
            location.replace('#today');
          }}
        >
          回到今天
        </button>
      </div>
    );
  }
}
