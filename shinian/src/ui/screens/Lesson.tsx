// 第一课的整页：上面是实验台，下面是导师和你的一问一答。每轮只留一个当前问题，等你回答。
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApp, useAppState } from '../ctx';
import { goBack, go } from '../router';
import { Bench, type BenchApi } from '../bench/Bench';
import { Btn, Chip, Composer, Icon, IconBtn, Sheet, TurnView } from '../components/kit';
import { STEPS, stepOptions, interpretContext, LESSON1, RECALL_ANSWER, CONVENTIONS, type StepId, type Effect, type LessonInput } from '../../core/lesson1';
import { interpret } from '../../core/interpret';
import { interpretPrompt, checkInterpretation } from '../../core/prompts';
import { useAskModel } from '../think';
import { haptic } from '../../platform/haptics';
import { spring } from '../motion';
import { scrollToLatest } from '../scroll';
import { fmtWhen } from '../../core/clock';
import { INTERVAL_TEXT, LADDER } from '../../core/scheduler';
import type { Attempt, Session } from '../../core/types';
import { openSession } from '../../core/recommend';
import { AppealSheet } from './Sheets';
import { CardSheet } from './Notes';

export function LessonScreen() {
  const { store, sel, select } = useApp();
  const state = useAppState();
  const session: Session | undefined = (sel.sessionId && state.sessions[sel.sessionId]) || openSession(state);
  useEffect(() => {
    if (!session) {
      // 没有进行中的课：直接开一节
      const s = store.startLesson();
      select({ sessionId: s.id });
    } else if (sel.sessionId !== session.id) select({ sessionId: session.id });
  }, [session?.id]);
  if (!session) return <div className="screen" />;
  return <Lesson key={session.id} session={session} />;
}

function Lesson({ session }: { session: Session }) {
  const { store, sel, select, toast, openSheet, closeSheet, platform } = useApp();
  const state = useAppState();
  const askModel = useAskModel();
  const sysReduced = useReducedMotion();
  const reduced = state.settings.reducedMotion === 'on' || (state.settings.reducedMotion === 'system' && !!sysReduced);
  const stepId = session.stepId as StepId;
  const def = STEPS[stepId];
  const revisit = sel.revisitAt;
  // 示范在它讲的那道题的图上播完，再换到下一题的图
  const [demoScene, setDemoScene] = useState<'original' | 'variant' | null>(null);
  const scene = revisit !== undefined ? 'original' : demoScene ?? session.sim.scene;
  const t = useMotionValue(revisit ?? session.sim.t ?? 0);
  const straight = useMotionValue(session.sim.straight ? 1 : 0);
  const bench = useRef<BenchApi>(null);
  const [pending, setPending] = useState<{ text: string; ctl: AbortController } | null>(null);
  const [celebrate, setCelebrate] = useState<'breakthrough' | 'complete' | null>(null);
  const [fly, setFly] = useState<{ from: DOMRect; to: DOMRect } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const noteBtn = useRef<HTMLDivElement>(null);
  const benchBox = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const attempts = useMemo(() => Object.values(state.attempts).filter((a) => a.sessionId === session.id), [state.attempts, session.id]);
  const freezeAt = revisit ?? session.sim.freezeAt;
  // 这道题派了哪辆车：零件就装在那辆车上
  const loaded = useMemo(() => {
    const item = scene === 'original' ? 'L1.q1' : 'L1.q2';
    const last = attempts.filter((a) => a.itemId === item && (a.choice === 'A' || a.choice === 'B')).sort((a, b) => a.createdAt - b.createdAt).at(-1);
    return (last?.choice as 'A' | 'B' | undefined) ?? null;
  }, [attempts, scene]);
  // 新出现的话：导师的回话依次晚半拍出现
  const seenTurns = useRef(new Set(session.turns.map((x) => x.id)));
  useEffect(() => {
    for (const x of session.turns) seenTurns.current.add(x.id);
  }, [session.turns]);

  // 共享元素：从首页那张实验台“长大”到这里
  useLayoutEffect(() => {
    const from = sel.flip;
    const el = benchBox.current;
    if (!from || !el || reduced) return;
    const to = el.getBoundingClientRect();
    const sx = from.width / to.width;
    const sy = from.height / to.height;
    el.style.transformOrigin = '0 0';
    el.style.transform = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sx}, ${sy})`;
    const c = animate(el, { transform: 'translate(0px, 0px) scale(1, 1)' }, spring.page);
    select({ flip: undefined });
    return () => c.stop();
  }, []);

  // 换条件时：回到第 0 秒，新场景
  const prevScene = useRef(scene);
  useEffect(() => {
    if (prevScene.current !== scene) {
      prevScene.current = scene;
      t.set(0);
    }
  }, [scene]);

  useEffect(() => {
    // 新的一轮话出现后，滚到当前问题
    scrollToLatest(dialog.current, reduced);
  }, [session.turns.length, pending]);

  const itemAttempted = (itemId?: string) => !!itemId && attempts.some((a) => a.itemId === itemId);
  const locked = revisit === undefined && (stepId === 'q1' || stepId === 'q2') && !session.sim.previewed && !itemAttempted(def.itemId);
  const isActive = session.status === 'active';
  const done = stepId === 'done' || session.status === 'done';

  const runEffects = async (effects: Effect[]) => {
    for (const e of effects) {
      if (e.type === 'sim') {
        if (e.reset) {
          bench.current?.stop();
          t.set(0);
        }
        if (e.playTo !== undefined) {
          const away = e.demo && e.scene && e.scene !== store.state.sessions[session.id]?.sim.scene;
          if (away) {
            setDemoScene(e.scene!);
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          }
          await bench.current?.playTo(e.playTo, { freeze: e.freezeAt !== undefined, from: e.demo ? 0 : undefined });
          if (away) {
            // 停在最后一帧让人看清，再换图
            await new Promise((r) => setTimeout(r, reduced ? 300 : 1400));
            setDemoScene(null);
          } else store.setSim(session.id, { t: e.freezeAt ?? e.playTo });
        }
      }
      if (e.type === 'celebrate') {
        haptic(e.kind === 'breakthrough' ? 'breakthrough' : 'success');
        setCelebrate(e.kind);
        setTimeout(() => setCelebrate(null), e.kind === 'breakthrough' ? 2200 : 1300);
      }
      if (e.type === 'wrap') {
        const from = benchBox.current?.getBoundingClientRect();
        const to = noteBtn.current?.getBoundingClientRect();
        if (from && to && !reduced) setFly({ from, to });
        toast({ text: '做成了一张小卡，收进笔记了', action: { label: '看看', run: () => openCard() } });
      }
      if (e.type === 'save_idea') toast({ text: '记成了一个待验证的想法，在笔记里', tone: 'quiet' });
      if (e.type === 'stop_reminders') toast({ text: '所有学习提醒已关闭', action: { label: '核对', run: () => go('me') } });
      if (e.type === 'appeal') openSheet(<AppealSheet attemptId={e.attemptId} />);
    }
  };

  const openCard = () => {
    const card = Object.values(store.state.cards).find((c) => c.sessionId === session.id);
    if (card) openSheet(<CardSheet cardId={card.id} />);
  };

  const send = (input: LessonInput) => {
    const res = store.respond(session.id, input);
    if (res.duplicate) return;
    void runEffects(res.effects);
  };

  const sendText = async (text: string, via: 'typed' | 'dictated') => {
    // 先把原话存成草稿：模型慢、断网、关掉页面都不会丢
    store.saveDraft(session.id, text);
    const rules = interpret(text, interpretContext(stepId));
    let interp = rules;
    if (platform.model && state.consent.cloudModel !== 'no') {
      const ctl = new AbortController();
      setPending({ text, ctl });
      const input = { lesson: LESSON1.title, step: def.label, prompt: def.prompt, options: def.options, conventions: CONVENTIONS, text };
      const r = await askModel(interpretPrompt(input), ctl.signal);
      if (r.raw !== undefined) {
        const checked = checkInterpretation(r.raw, input, rules);
        if (checked) interp = checked;
        else toast({ text: '模型的理解没通过核对，这次用规则理解', tone: 'quiet' });
      } else if (r.note) toast({ text: r.note, tone: 'quiet' });
      setPending(null);
    }
    send({ kind: 'answer', text, via, interp });
  };

  const act = (action: NonNullable<LessonInput['action']>) => send({ kind: 'action', action, text: '', via: 'tapped' });

  const turns = session.turns;
  const lastMine = turns.map((x) => x.who).lastIndexOf('me');
  const head = showAll ? 0 : Math.max(0, lastMine >= 0 ? lastMine : turns.length - 2);
  const visible = turns.slice(head);
  const meCount = turns.filter((x) => x.who === 'me').length;
  const attemptFor = (text: string, step: string): Attempt | undefined => attempts.find((a) => a.text === text && a.stepId === step);
  const options = useMemo(() => stepOptions(def, session.seed), [stepId, session.seed]);
  const review = Object.values(state.reviews).find((r) => r.cardId && state.cards[r.cardId]?.sessionId === session.id);
  const card = Object.values(state.cards).find((c) => c.sessionId === session.id);

  const pick = (a: NonNullable<LessonInput['action']>) => {
    closeSheet();
    act(a);
  };
  const menu = () =>
    openSheet(
      <Sheet title="现在想怎么做">
        <div className="menu">
          <Btn wide onClick={() => pick('demo')} id="menu-demo">先看示范</Btn>
          <Btn wide onClick={() => pick('full')} id="menu-full">直接讲透（完整讲解）</Btn>
          <Btn wide onClick={() => pick('pause')} id="menu-pause">先停</Btn>
          <Btn wide kind="ghost" onClick={() => pick('stop_forever')} id="menu-stop">以后都别提醒我</Btn>
          <Btn wide kind="ghost" onClick={() => pick('appeal')} id="menu-appeal">我觉得判错了</Btn>
        </div>
      </Sheet>,
    );

  return (
    <div className="screen lesson" data-step={stepId}>
      <header className="topbar">
        <IconBtn icon="back" label="返回" onClick={() => { if (isActive && !done) act('leave'); goBack(); }} id="lesson-back" />
        <div className="topbar-title">
          <strong>{session.title}</strong>
          <span className="sub">{revisit !== undefined ? '回到上次想错的地方' : def.label}</span>
        </div>
        <motion.div ref={noteBtn} className="note-bump" animate={fly ? { scale: [1, 1, 1.25, 1] } : { scale: 1 }} transition={{ duration: 0.9, times: [0, 0.6, 0.8, 1] }}>
          <IconBtn icon="notes" label="这节课的卡片" onClick={openCard} disabled={!card} />
        </motion.div>
        <IconBtn icon="more" label="更多：示范、讲透、先停" onClick={menu} id="lesson-menu" />
      </header>

      <div className="lesson-body">
        <div className="lesson-bench" ref={benchBox}>
          <Bench
            ref={bench}
            id="bench"
            scene={scene}
            t={t}
            straight={straight}
            freezeAt={freezeAt}
            locked={locked}
            reduced={reduced}
            loaded={loaded}
            onPreview={() => act('preview')}
            onScrubEnd={(v) => store.setSim(session.id, { t: v })}
            dispatch={(stepId === 'q1' || stepId === 'q2') && isActive ? { onDrop: (c) => send({ kind: 'answer', optionId: c, text: '', via: 'tapped' }) } : undefined}
          />
        </div>

        <motion.div className="lesson-talk" ref={dialog} layoutScroll>
          <div className="dialog" aria-live="polite">
            {head > 0 && (
              <button type="button" className="mini-link more-turns" onClick={() => setShowAll(true)}>
                前面还有 {head} 句
              </button>
            )}
            {(() => {
              let k = 0;
              return visible.map((turn) => {
                const a = turn.who === 'me' ? attemptFor(turn.text, turn.stepId) : undefined;
                const fresh = !seenTurns.current.has(turn.id);
                const delay = fresh && turn.who === 'tutor' ? 0.28 + 0.16 * k++ : 0;
                // 点选的那个选项本身变成我说的这句话
                const opt = turn.who === 'me' && fresh ? STEPS[turn.stepId as StepId]?.options.find((o) => o.label === turn.text) : undefined;
                const layoutId = opt ? `say-${turn.stepId}-${opt.id}-${meCount - 1}` : undefined;
                return <TurnView key={turn.id} turn={turn} layoutId={layoutId} delay={delay} transcribed={a?.selfMarkedTranscribed} onTranscribed={a ? () => store.markTranscribed(a.id, !a.selfMarkedTranscribed) : undefined} />;
              });
            })()}
            {pending && (
              <motion.div className="turn me pending" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <p>{pending.text}</p>
                <span className="thinking">
                  正在理解…
                  <button type="button" className="mini-link" onClick={() => pending.ctl.abort()}>
                    不等了
                  </button>
                </span>
              </motion.div>
            )}
          </div>

          {revisit !== undefined ? (
            <div className="answer-area">
              <p className="muted">这是你上次答偏后看到的第 {revisit} 秒。拖动时间可以前后看。</p>
              <div className="row gap">
                <Btn kind="primary" onClick={() => { select({ revisitAt: undefined, sessionId: undefined }); const s = store.startLesson(); select({ sessionId: s.id }); }}>
                  换个顺序再做一次
                </Btn>
                <Btn kind="ghost" onClick={() => { select({ revisitAt: undefined }); goBack(); }}>回去</Btn>
              </div>
            </div>
          ) : session.status === 'paused' ? (
            <div className="answer-area paused">
              <p>停在「{session.resumeHint}」。原题、草稿和给过的提示都在，今天不会再催你。</p>
              {session.draft && <p className="draft">没发出的话：「{session.draft}」</p>}
              <div className="row gap">
                <Btn kind="primary" id="lesson-resume" onClick={() => act('resume')}>
                  接着做
                </Btn>
                <Btn kind="ghost" onClick={() => { act('leave'); goBack(); }}>先放着</Btn>
              </div>
            </div>
          ) : done ? (
            <DonePanel session={session} reviewId={review?.id} onCard={openCard} />
          ) : (
            <div className="answer-area">
              {stepId === 'wrap' && <RevealCover onReveal={() => act('recall_reveal')} answer={RECALL_ANSWER} />}
              {options.length > 0 && (
                <div className="options" role="group" aria-label="选项" key={`opts-${stepId}`}>
                  {options.map((o, i) => (
                    <motion.div key={o.id} className="opt-cell" initial={{ opacity: 0, y: 10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ ...spring.soft, delay: 0.35 + i * 0.06 }}>
                      <Chip id={`opt-${o.id}`} layoutId={`say-${stepId}-${o.id}-${meCount}`} onClick={() => send({ kind: 'answer', optionId: o.id, text: '', via: 'tapped' })} disabled={!!pending}>
                        {o.label}
                      </Chip>
                    </motion.div>
                  ))}
                </div>
              )}
              <Composer
                key={stepId}
                id="answer-input"
                initial={session.draft}
                busy={!!pending}
                placeholder={stepId === 'wrap' ? '用自己的话答一句' : options.length ? '或者说说你的想法和理由' : '说说你的依据'}
                onDraft={(v) => store.saveDraft(session.id, v)}
                onSend={(v, via) => void sendText(v, via)}
              />
              <div className="quick">
                {stepId !== 'wrap' && (
                  <>
                    <Chip tone="act" id="act-blank" onClick={() => act('blank')}>脑子空白</Chip>
                    <Chip tone="act" id="act-demo" onClick={() => act('demo')}>先看示范</Chip>
                    <Chip tone="act" id="act-full" onClick={() => act('full')}>讲透</Chip>
                  </>
                )}
                <Chip tone="act" id="act-pause" onClick={() => act('pause')}>先停</Chip>
              </div>
            </div>
          )}
        </motion.div>
      </div>

      <AnimatePresence>{celebrate && <Celebrate kind={celebrate} />}</AnimatePresence>
      {fly && <FlyCard from={fly.from} to={fly.to} onDone={() => setFly(null)} />}
    </div>
  );
}

/** 回想题：解法藏在纸片下面。往上推纸片（或点按钮）才看得到，看了会记一笔。 */
export function RevealCover({ onReveal, answer }: { onReveal: () => void; answer: string }) {
  const [shown, setShown] = useState(false);
  const reveal = () => {
    if (shown) return;
    setShown(true);
    haptic('reveal');
    onReveal();
  };
  return (
    <div className="reveal">
      <div className="reveal-answer" aria-hidden={!shown}>
        {shown ? answer : '解法在这里'}
      </div>
      <AnimatePresence>
        {!shown && (
          <motion.div
            className="reveal-cover"
            drag="y"
            dragConstraints={{ top: -120, bottom: 0 }}
            dragElastic={0.2}
            onDragEnd={(_, info) => {
              if (info.offset.y < -50 || info.velocity.y < -500) reveal();
            }}
            exit={{ y: -140, opacity: 0, rotate: -4 }}
            transition={spring.soft}
            style={{ touchAction: 'none' }}
          >
            <span>先自己想 · 想好了把纸片往上推</span>
            <button type="button" className="mini-link" id="reveal-btn" onClick={reveal}>
              看解法
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DonePanel({ session, reviewId, onCard }: { session: Session; reviewId?: string; onCard: () => void }) {
  const { store } = useApp();
  const state = useAppState();
  const r = reviewId ? state.reviews[reviewId] : undefined;
  const now = store.now();
  return (
    <motion.div className="answer-area done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring.soft}>
      <p>
        这节课做完了。可以随时离开，进度都存好了。
        {session.ideaIds.length > 0 && ` 你提的 ${session.ideaIds.length} 个想法记在笔记里，等你去验证。`}
      </p>
      {r && (
        <div className="next-meet">
          <span>
            下次见面：<b>{fmtWhen(r.dueAt, now)}</b>，{r.kind === 'retest' ? '换一组新数字独立做' : '一道回想题'}
          </span>
          <span className="muted">{r.reason}</span>
          <div className="interval-row" role="group" aria-label="调整间隔">
            {LADDER.slice(0, 7).map((k) => (
              <Chip key={k} selected={r.interval === k} onClick={() => store.setReviewInterval(r.id, k)}>
                {INTERVAL_TEXT[k]}
              </Chip>
            ))}
          </div>
        </div>
      )}
      <div className="row gap">
        <Btn kind="primary" onClick={onCard} id="done-card">
          看看这张小卡
        </Btn>
        <Btn kind="ghost" onClick={() => goBack()}>
          回到今天
        </Btn>
      </div>
    </motion.div>
  );
}

const BURST = Array.from({ length: 16 }, (_, i) => {
  const ang = (i / 16) * Math.PI * 2 + (i % 2 ? 0.18 : -0.1);
  const r = 90 + ((i * 37) % 60);
  return { x: Math.cos(ang) * r, y: Math.sin(ang) * r, c: ['a', 'b', 'mark'][i % 3] };
});

function Celebrate({ kind }: { kind: 'breakthrough' | 'complete' }) {
  return (
    <motion.div className="celebrate" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-live="polite">
      {kind === 'breakthrough' ? (
        <>
          {/* 印章落下的一瞬间，墨点向四周溅开 */}
          <div className="burst" aria-hidden="true">
            {BURST.map((b, i) => (
              <motion.span
                key={i}
                className={'speck speck-' + b.c}
                initial={{ x: 0, y: 0, scale: 0.4, opacity: 0 }}
                animate={{ x: b.x, y: b.y, scale: [0.4, 1.2, 0.6], opacity: [0, 1, 0] }}
                transition={{ duration: 0.9, delay: 0.12, ease: [0.15, 0.8, 0.3, 1] }}
              />
            ))}
          </div>
          <motion.div className="stamp" initial={{ scale: 1.8, rotate: -14, opacity: 0 }} animate={{ scale: 1, rotate: -6, opacity: 1 }} transition={spring.stamp}>
            <span>突破</span>
            <small>你自己改过来了</small>
          </motion.div>
        </>
      ) : (
        <motion.div className="tick-badge" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.stamp}>
          <Icon name="check" size={34} stroke={3} />
        </motion.div>
      )}
    </motion.div>
  );
}

/** 小卡从实验台飞进右上角的笔记 */
function FlyCard({ from, to, onDone }: { from: DOMRect; to: DOMRect; onDone: () => void }) {
  const cx = from.left + from.width / 2 - 60;
  const cy = from.top + from.height / 2 - 40;
  return (
    <motion.div
      className="fly-card"
      initial={{ x: cx, y: cy, scale: 1, opacity: 0, rotate: -4 }}
      animate={{ x: [cx, cx, to.left + to.width / 2 - 60], y: [cy, cy - 30, to.top + to.height / 2 - 40], scale: [0.9, 1, 0.12], opacity: [0, 1, 0.6], rotate: [-4, 2, 0] }}
      transition={{ duration: 1.1, times: [0, 0.35, 1], ease: [0.3, 0, 0.2, 1] }}
      onAnimationComplete={onDone}
    >
      <b>什么时候看速度，什么时候看用时</b>
      <span>你的原话 · 待验证 1 项</span>
    </motion.div>
  );
}
