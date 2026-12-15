// 今天：打开就有一份能动手的材料和一个具体问题；回来的人先看到准确的接续位置。
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue } from 'framer-motion';
import { useApp, useAppState } from '../ctx';
import { go } from '../router';
import { Bench } from '../bench/Bench';
import { Btn, Icon, Row } from '../components/kit';
import { todayPick, dueReviews, lastMistake, type Candidate } from '../../core/recommend';
import { fmtWhen, localDay } from '../../core/clock';
import { STEPS, type StepId } from '../../core/lesson1';
import { spring } from '../motion';
import { OwnQuestionSheet } from './Sheets';
import { CoastStrip } from './Coast';

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

export function TodayScreen() {
  const { store, select, openSheet } = useApp();
  const state = useAppState();
  const now = store.now();
  const { pick, others } = useMemo(() => todayPick(state, now), [state, now]);
  const [why, setWhy] = useState(false);
  const [swap, setSwap] = useState(false);
  const due = dueReviews(state, now);
  const upcoming = Object.values(state.reviews)
    .filter((r) => r.status === 'scheduled' && r.dueAt > now)
    .sort((a, b) => a.dueAt - b.dueAt)[0];
  const mistake = lastMistake(state);
  const d = new Date(now);
  const heroRef = useRef<HTMLDivElement>(null);

  const start = (c: Candidate) => {
    const tg = c.target;
    const rect = heroRef.current?.querySelector('.bench')?.getBoundingClientRect();
    if (tg.kind === 'lesson') {
      const s = store.startLesson();
      select({ sessionId: s.id, flip: rect, revisitAt: undefined });
      go('lesson');
    } else if (tg.kind === 'session') {
      select({ sessionId: tg.id, flip: rect, revisitAt: undefined });
      go('lesson');
    } else if (tg.kind === 'review') {
      const r = state.reviews[tg.id];
      if (r?.kind === 'retest') {
        const g = store.startRetest(r.id);
        select({ retestId: g.id });
        go('retest');
      } else {
        select({ reviewId: tg.id });
        go('recall');
      }
    } else if (tg.kind === 'activity') {
      go(tg.id as 'notice' | 'coast' | 'timer');
    } else if (tg.kind === 'question') {
      openSheet(<OwnQuestionSheet />);
    }
  };

  const choose = (c: Candidate) => {
    store.setMeta({ todayPickOverride: { day: localDay(now), key: c.key } });
    setSwap(false);
  };

  return (
    <div className="screen tab-screen today">
      <header className="tab-head">
        <h1>今天</h1>
        <span className="muted">
          {d.getMonth() + 1} 月 {d.getDate()} 日 · 周{WEEK[d.getDay()]}
        </span>
      </header>

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.article key={pick.key} className="hero" ref={heroRef} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={spring.soft} id="hero">
          <HeroArt c={pick} onStart={() => start(pick)} />
          <div className="hero-text">
            <h2>{heroTitle(pick, state)}</h2>
            <HeroSub c={pick} />
          </div>
          <div className="hero-actions">
            <Btn kind="primary" id="hero-go" onClick={() => start(pick)}>
              {heroVerb(pick)}
            </Btn>
            <button type="button" className="mini-link" onClick={() => setWhy(!why)} aria-expanded={why} id="hero-why">
              为什么今天做这个
            </button>
            <button type="button" className="mini-link" onClick={() => setSwap(!swap)} aria-expanded={swap} id="hero-swap">
              换一个
            </button>
          </div>
          <AnimatePresence initial={false}>
            {why && (
              <motion.ul className="why" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.soft}>
                {pick.why.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </motion.article>
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {swap && (
          <motion.div className="swap" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.soft}>
            {others.map((c) => (
              <Row key={c.key} title={c.title} sub={c.why[0]} onClick={() => choose(c)} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {due.length > 1 && (
        <section className="section">
          <div className="section-head">
            <h2>到期的回想</h2>
          </div>
          {due.slice(1).map((r) => (
            <Row key={r.id} title={state.cards[r.cardId]?.title ?? '回想题'} sub={r.reason} onClick={() => start({ key: 'review:' + r.id, title: '', why: [], score: 0, target: { kind: 'review', id: r.id } })} />
          ))}
        </section>
      )}

      <div className="today-rows">
        {mistake && (
          <Row
            id="today-mistake"
            title="上次我哪里想错了"
            sub={`「${mistake.attempt.text || STEPS[(mistake.attempt.stepId ?? 'q1') as StepId].options.find((o) => o.id === mistake.attempt.choice)?.label || ''}」→ 回到那一秒`}
            onClick={() => {
              select({ sessionId: mistake.session.id, revisitAt: mistake.attempt.stepId?.startsWith('q2') ? 8 : 6 });
              go('lesson');
            }}
          />
        )}
        {upcoming && !due.length && <Row title={`下次见面：${fmtWhen(upcoming.dueAt, now)}`} sub={upcoming.reason} />}
        <Row id="own-question" title="我有自己的问题" sub="粘贴材料，或描述一件事" onClick={() => openSheet(<OwnQuestionSheet />)} right={<Icon name="plus" size={20} />} />
      </div>
    </div>
  );
}

function heroTitle(c: Candidate, state: ReturnType<typeof useAppState>): string {
  if (c.target.kind === 'lesson') return '装配台等着用第一份零件，你派哪辆车？';
  if (c.target.kind === 'session') {
    const s = state.sessions[c.target.id];
    const step = STEPS[(s?.stepId ?? 'q1') as StepId];
    return step.prompt || c.title;
  }
  return c.title;
}

function heroVerb(c: Candidate): string {
  switch (c.target.kind) {
    case 'lesson':
      return '动手试试';
    case 'session':
      return '接着做';
    case 'review':
      return '开始';
    case 'activity':
      return '打开看看';
    default:
      return '继续';
  }
}

function HeroSub({ c }: { c: Candidate }) {
  const state = useAppState();
  if (c.target.kind === 'session') {
    const s = state.sessions[c.target.id];
    return (
      <p className="hero-sub" id="resume-hint">
        你停在「{s?.resumeHint}」{s?.draft ? <>，还有半句没发：「{s.draft}」</> : '，原题和提示都在'}。
      </p>
    );
  }
  if (c.target.kind === 'lesson') return <p className="hero-sub">两辆车同时出发，图上标了路程和用时。可以点选，也可以直接说。</p>;
  return <p className="hero-sub">{c.why[0]}</p>;
}

/** 首页的主图：课就是那张实验台本身 */
function HeroArt({ c, onStart }: { c: Candidate; onStart: () => void }) {
  const state = useAppState();
  const s = c.target.kind === 'session' ? state.sessions[c.target.id] : undefined;
  const simT = s?.sim.t ?? 0;
  const t = useMotionValue(simT);
  const straight = useMotionValue(0);
  useEffect(() => t.set(simT), [t, simT]);
  if (c.target.kind === 'lesson' || c.target.kind === 'session') {
    return (
      <div className="hero-art" onClick={onStart} role="presentation">
        <Bench scene={s?.sim.scene ?? 'original'} t={t} straight={straight} freezeAt={s?.sim.freezeAt} locked interactive={false} showTools={false} reduced />
      </div>
    );
  }
  if (c.target.kind === 'activity' && c.target.id === 'coast') return <CoastStrip compact />;
  if (c.target.kind === 'activity' && c.target.id === 'notice') {
    return (
      <div className="hero-art paper" onClick={onStart} role="presentation">
        <p className="paper-title">【暖手包来啦】</p>
        <p>时间：12 月 19 日（周六）上午 9:00—11:30</p>
        <p>地点：社区服务站一楼东侧窗口</p>
        <p className="blur">还没预约的居民，12 月 22 日起可以……</p>
        <span className="stamp-mini">AI 改写稿</span>
      </div>
    );
  }
  if (c.target.kind === 'activity' && c.target.id === 'timer') {
    return (
      <div className="hero-art phone-mini" onClick={onStart} role="presentation">
        <span>Stopwatch</span>
        <b>00:00.0</b>
      </div>
    );
  }
  if (c.target.kind === 'review') {
    const r = state.reviews[c.target.id];
    const card = r ? state.cards[r.cardId] : undefined;
    return (
      <div className="hero-art card-art" onClick={onStart} role="presentation">
        <b>{card?.title ?? '回想题'}</b>
        <p>{r?.kind === 'retest' ? '换一组没见过的数字，撤掉提示' : card?.recallQuestion}</p>
      </div>
    );
  }
  return null;
}
