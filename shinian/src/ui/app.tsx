// 外壳：竖屏底部四个标签，横屏和平板改成左侧竖排；全屏页从右侧推入，可被返回手势打断。
// 应用内提醒每 30 秒看一次（同一件事只提醒一次），点提醒直接回到那一步。
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, useAnimate, useDragControls, useMotionValue, useTransform, type PanInfo } from 'framer-motion';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useApp, useAppState, type Toast } from './ctx';
import { go, goBack, isTab, TABS, useRoute, type Tab, type View } from './router';
import { Icon, useRipple } from './components/kit';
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
  const tabDir = useRef(0);
  if (isTab(route) && route !== lastTab.current) {
    // 往右边的标签走，新页从右边滑进来；往左反之
    tabDir.current = Math.sign(TABS.indexOf(route) - TABS.indexOf(lastTab.current));
    lastTab.current = route;
  }
  const tab = lastTab.current;
  // 全屏页的横向位置：进出、边缘拖回都改它；底下的标签页跟着视差移动、变暗
  const [vw, setVw] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setVw(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const fullX = useMotionValue(full0(route) ? 0 : window.innerWidth);
  const under = useTransform(fullX, (v) => -Math.max(0, Math.min(1, 1 - v / vw)) * vw * 0.2);
  const shade = useTransform(fullX, (v) => Math.max(0, Math.min(1, 1 - v / vw)) * 0.28);
  const edge = useDragControls();
  const onEdgeEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x > vw * 0.32 || info.velocity.x > 520) {
      haptic('snap');
      goBack();
    } else animate(fullX, 0, spring.page);
  };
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
        <motion.div className="under" style={{ x: under }}>
          <nav className="tabs" aria-label="主要页面" inert={full ? true : undefined}>
            {TABS.map((t) => (
              <TabButton key={t} t={t} on={t === tab} />
            ))}
          </nav>
          <main className="tab-body" inert={full ? true : undefined}>
            <AnimatePresence mode="popLayout" initial={false} custom={tabDir.current}>
              <motion.div
                key={tab}
                className="tab-page"
                custom={tabDir.current}
                variants={TAB_PAGE}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ x: spring.page, opacity: { duration: 0.2 } }}
              >
                <TabScreen tab={tab} />
              </motion.div>
            </AnimatePresence>
          </main>
          <motion.div className="under-shade" style={{ opacity: shade }} aria-hidden="true" />
        </motion.div>
        <AnimatePresence>
          {full && (
            <motion.div
              key={full}
              className="full"
              style={{ x: fullX }}
              initial={{ x: vw }}
              animate={{ x: 0 }}
              exit={{ x: vw }}
              transition={spring.page}
              drag="x"
              dragListener={false}
              dragControls={edge}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={{ left: 0, right: 1 }}
              dragMomentum={false}
              onDragEnd={onEdgeEnd}
            >
              <ErrorBoundary>
                <FullScreen view={full} />
              </ErrorBoundary>
              {/* 从左边缘按住往右拖：整页跟着手走，松手过三分之一或甩得快就返回，否则弹回 */}
              <div className="edge-back" onPointerDown={(e) => edge.start(e)} aria-hidden="true" />
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {banner && (
            <motion.div
              className="banner"
              role="status"
              id="reminder-banner"
              initial={{ y: -80, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -90, opacity: 0 }}
              transition={spring.sheet}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.9, bottom: 0.12 }}
              onDragEnd={(_, info) => {
                if (info.offset.y < -36 || info.velocity.y < -400) setBanner(null);
              }}
            >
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
              <ToastView key={t.id} t={t} onDismiss={() => dismissToast(t.id)} />
            ))}
          </AnimatePresence>
        </div>
        <AnimatePresence>{sheet && <motion.div key="sheet" className="sheet-host" exit={{ opacity: 1 }}>{sheet}</motion.div>}</AnimatePresence>
      </div>
    </MotionConfig>
  );
}

function full0(route: View) {
  return !isTab(route);
}

/** 标签页切换：顺着方向横移一小段并淡入，像翻到隔壁一页 */
const TAB_PAGE = {
  enter: (d: number) => ({ x: d * 36, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (d: number) => ({ x: d * -36, opacity: 0 }),
};

function TabButton({ t, on }: { t: Tab; on: boolean }) {
  const rp = useRipple();
  return (
    <button
      type="button"
      id={`tab-${t}`}
      className={'tab' + (on ? ' on' : '')}
      aria-current={on ? 'page' : undefined}
      onPointerDown={(e) => {
        rp.start(e);
        if (!on) haptic('tap');
      }}
      onClick={() => go(t)}
    >
      {rp.node}
      {on && <motion.span layoutId="tab-pill" className="tab-pill" transition={{ type: 'spring', stiffness: 520, damping: 36 }} />}
      {/* 选中时图标轻轻一跳 */}
      <motion.span key={on ? 'on' : 'off'} className="tab-icon" initial={on ? { scale: 0.6, y: 4 } : false} animate={{ scale: 1, y: 0 }} transition={spring.stamp}>
        <Icon name={t} size={22} />
      </motion.span>
      <span>{TAB_TEXT[t]}</span>
    </button>
  );
}

/** 提示条：可以左右甩走；跟手移动，越远越淡 */
function ToastView({ t, onDismiss }: { t: Toast; onDismiss: () => void }) {
  const [scope, run] = useAnimate();
  const x = useMotionValue(0);
  const opacity = useTransform(x, [-220, -40, 0, 40, 220], [0, 1, 1, 1, 0]);
  return (
    <motion.div
      ref={scope}
      layout
      className={'toast ' + (t.tone ?? '')}
      style={{ x, opacity }}
      initial={{ y: 16, scale: 0.96 }}
      animate={{ y: 0, scale: 1 }}
      exit={{ y: 8, scale: 0.96, opacity: 0 }}
      transition={spring.soft}
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.9}
      onDragEnd={async (_, info) => {
        if (Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 500) {
          const dir = Math.sign(info.offset.x || info.velocity.x) || 1;
          haptic('tick');
          await run(scope.current, { x: dir * 420 }, { type: 'spring', stiffness: 260, damping: 30, velocity: info.velocity.x });
          onDismiss();
        }
      }}
    >
      <span>{t.text}</span>
      {t.action && (
        <button
          type="button"
          onClick={() => {
            t.action!.run();
            onDismiss();
          }}
        >
          {t.action.label}
        </button>
      )}
    </motion.div>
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
