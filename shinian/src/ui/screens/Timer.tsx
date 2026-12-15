// 委托检查练习场：学习者让导师检查自己改完的计时页。导师自己定计划、真的运行、拿证据交付；
// 被纠正后保存一条可撤销的经验，下次新对话主动用上；限定范围时不借经验扩大改动。
// “教我怎么检查”才进入教学，一次一问，“先到这里”就停，之后从原位置接着学。
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useApp, useAppState } from '../ctx';
import { goBack } from '../router';
import { Btn, Chip, Composer, IconBtn, Toggle } from '../components/kit';
import { spring } from '../motion';
import { haptic } from '../../platform/haptics';
import { mountTimer, TIMER_V2, type Env, type TimerApp, type TimerSource } from '../../core/timerPage';
import { ACTION_TEXT, STATIC_VS_DYNAMIC, type Plan } from '../../core/checker';
import { APPLIES_TEXT } from '../../core/memory';
import { checkPlan, planPrompt } from '../../core/prompts';
import { useAskModel } from '../think';
import { fmtAgo } from '../../core/clock';
import type { CheckReport, MemoryApplies } from '../../core/types';
import type { Store } from '../../core/store';

type Prep = ReturnType<Store['prepareDelegate']>;

interface Run {
  id: string;
  text: string;
  prep: Prep;
  plan: Plan;
  planner: 'rules' | 'model';
  modelNote?: string;
  report?: CheckReport;
  contrast?: CheckReport;
  saved?: MemoryApplies;
}

const SUGGEST = [
  { id: 'ts-correct', text: '我让你检查，不要再考我。上次只看一张截图就说完成了' },
  { id: 'ts-check', text: '看看我改完的计时页面能不能交付' },
  { id: 'ts-title', text: '只把标题换成中文，其他别动' },
  { id: 'ts-teach', text: '教我怎么检查' },
];

export function TimerScreen() {
  const { store, toast, platform } = useApp();
  const state = useAppState();
  const askModel = useAskModel();
  const src = store.timerSource();
  const [runs, setRuns] = useState<Run[]>([]);
  const [runtime, setRuntime] = useState(true);
  const [unknown, setUnknown] = useState<string | null>(null);
  const teach = store.activity<TeachState>('p_teach') ?? null;
  const [teaching, setTeaching] = useState(!!teach && !teach.done && !teach.paused);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [runs.length, teaching]);

  const past = useMemo(
    () =>
      Object.values(state.reports)
        .filter((r) => r.projectId === 'p_timer' && r.conversationId !== store.conversationId)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 3),
    [state.reports, store.conversationId],
  );

  const send = (text: string) => {
    const t = text.trim();
    if (!t) return;
    setUnknown(null);
    const prep = store.prepareDelegate(t);
    if (prep.kind === 'teach') {
      startTeach();
      return;
    }
    if (prep.kind === 'unknown') {
      setUnknown(t);
      return;
    }
    haptic('tap');
    // 说了要检查（或改、修），就直接做完交结果，不再多问一句
    const report = store.runDelegate(t, prep, { runtime, plan: prep.plan, planner: 'rules' });
    setRuns((r) => [...r, { id: String(Date.now()), text: t, prep, plan: prep.plan, planner: 'rules', report }]);
  };

  const startTeach = () => {
    const cur = store.activity<TeachState>('p_teach');
    if (!cur || cur.done) store.setActivity('p_teach', '学检查（计时页）', newTeach(store.now()));
    else store.setActivity('p_teach', '学检查（计时页）', { ...cur, paused: false });
    setTeaching(true);
  };

  const update = (id: string, patch: Partial<Run>) => setRuns((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  /** 请 Claude 另出一版计划，程序核对后按它再查一次 */
  const modelPlan = async (run: Run) => {
    const lessons = run.prep.retrieval.used.map((m) => ({ title: m.title, checks: m.checks ?? [], notApplicable: m.notApplicable }));
    const res = await askModel(planPrompt({ task: run.text, narrow: run.prep.narrow, lessons }));
    if (res.note) return update(run.id, { modelNote: res.note });
    if (res.raw === undefined) return update(run.id, { modelNote: '没有用 Claude，结果仍按本机规则的计划。' });
    const checked = checkPlan(res.raw, run.prep.narrow);
    if (!checked) return update(run.id, { modelNote: 'Claude 给的计划不合格式，已丢弃，结果仍按本机规则的计划。' });
    const why: Plan['why'] = {};
    for (const a of checked.checks) why[a] = run.plan.why[a] ?? `Claude：${checked.why || '建议加上'}`;
    const plan: Plan = { planned: checked.checks, why, memoryUsed: run.plan.memoryUsed };
    const report = store.runDelegate(run.text, run.prep, { runtime, plan, planner: 'model' });
    update(run.id, { plan, planner: 'model', report, contrast: undefined, modelNote: checked.why ? `Claude 的理由：${checked.why}` : undefined });
  };

  const contrast = (run: Run) => {
    const prep = store.prepareDelegate(run.text, 'p_timer', { memoryOff: true });
    const report = store.runDelegate(run.text, prep, { runtime, record: false, src: run.report ? undefined : src });
    update(run.id, { contrast: report });
  };

  const save = (run: Run, applies: MemoryApplies) => {
    store.saveExperience(run.text, applies);
    haptic('snap');
    update(run.id, { saved: applies });
    toast({ text: '记下了这条经验。在「我的 › 记忆」里可以看、改、停用或删除。' });
  };

  const fix = () => {
    const text = '帮我修好它';
    const prep = store.prepareDelegate(text);
    const run: Run = { id: String(Date.now()), text, prep, plan: prep.plan, planner: 'rules' };
    const report = store.runDelegate(text, prep, { runtime: true });
    setRuns((r) => [...r, { ...run, report }]);
    haptic('success');
  };

  const fresh = () => {
    store.newConversation();
    setRuns([]);
    setUnknown(null);
    toast({ text: '新对话开始了。之前的经验按你定的适用范围带过来，别的不带。' });
  };

  return (
    <div className="screen timer">
      <header className="topbar">
        <IconBtn icon="back" label="返回" onClick={() => goBack()} id="timer-back" />
        <div className="topbar-title">
          <strong>计时页：交给导师</strong>
          <span className="sub">你说要什么，我来检查和交付</span>
        </div>
      </header>
      <div className="pad">
        <TimerPhone src={teaching ? TIMER_V2 : src} label={teaching ? '练习副本（有毛病的那版）' : `你改完的版本 ${src.version}`} id="timer-live" />

        {teaching && teach ? (
          <Teach st={teach} onLeave={() => setTeaching(false)} />
        ) : (
          <>
            {teach && !teach.done && teach.paused && (
              <div className="callout" id="teach-paused">
                <p>上次学检查停在第 {teach.step + 1} 题，题目留着。</p>
                <Btn kind="secondary" id="teach-resume" onClick={startTeach}>
                  接着学
                </Btn>
              </div>
            )}
            {past.length > 0 && runs.length === 0 && (
              <details className="past">
                <summary>以前的检查（{past.length}）</summary>
                {past.map((r) => (
                  <p key={r.id} className="small">
                    <span className="muted">{fmtAgo(r.createdAt, store.now())} · 「{r.taskText}」</span>
                    <br />
                    {r.summary}
                  </p>
                ))}
              </details>
            )}
            <AnimatePresence initial={false}>
              {runs.map((run) => (
                <motion.div key={run.id} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring.soft}>
                  <RunView
                    run={run}
                    runtime={runtime}
                    hasModel={!!platform.model}
                    onModel={() => modelPlan(run)}
                    onContrast={() => contrast(run)}
                    onSave={(a) => save(run, a)}
                    onFix={fix}
                  />
                </motion.div>
              ))}
            </AnimatePresence>
            {unknown && (
              <p className="bubble ai" id="timer-unknown">
                「{unknown}」——我没听懂要我做什么。可以说：检查能不能交付、只改标题、修好它，或者教我怎么检查。
              </p>
            )}
            <div ref={endRef} />
            {runs.length === 0 && (
              <div className="suggest">
                <p className="muted small">可以直接说，也可以点一句：</p>
                {SUGGEST.map((s) => (
                  <Chip key={s.id} id={s.id} tone="act" onClick={() => send(s.text)}>
                    {s.text}
                  </Chip>
                ))}
              </div>
            )}
            <Toggle id="timer-runtime" on={runtime} onChange={setRuntime} label="有运行环境" sub="关掉时我只能看静态画面，会把需要运行才能确认的项标成「没验证」" />
            <Composer id="timer-input" placeholder="说说要我做什么" onSend={(t) => send(t)} />
            {runs.length > 0 && (
              <Btn kind="quiet" id="timer-new-conv" onClick={fresh}>
                开一个新对话
              </Btn>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ---------- 一次委托 ----------

function RunView(props: {
  run: Run;
  runtime: boolean;
  hasModel: boolean;
  onModel: () => void;
  onContrast: () => void;
  onSave: (a: MemoryApplies) => void;
  onFix: () => void;
}) {
  const { run } = props;
  const { prep, plan, report } = run;
  const used = prep.retrieval.used;
  const skipped = prep.retrieval.skipped;
  const [shown, setShown] = useState(false);
  return (
    <div className="run">
      <p className="bubble me">{run.text}</p>
      <div className="bubble ai plan" id="timer-plan">
        <p>
          {prep.kind === 'edit_title'
            ? '好，只改标题，其他一行不动。'
            : prep.kind === 'fix'
              ? '我来修，修完从头再检查一遍。'
              : prep.correction
                ? '明白，这次我自己检查，不考你。先说清楚我要做什么：'
                : '我来检查。计划：'}
        </p>
        <ol className="plan-rows">
          {plan.planned.map((a) => (
            <li key={a}>
              <span>{ACTION_TEXT[a]}</span>
              {plan.why[a] && plan.why[a] !== '默认' && <em className="why">{plan.why[a].startsWith('经验') ? '按经验补上' : plan.why[a]}</em>}
            </li>
          ))}
        </ol>
        {used.length > 0 && (
          <p className="small mem-used" id="timer-mem-used">
            用到的经验：{used.map((m) => `「${m.title}」（${APPLIES_TEXT[m.applies]}）`).join('、')}
          </p>
        )}
        {skipped.length > 0 && (
          <p className="small muted" id="timer-mem-skipped">
            没用：{skipped.map((s) => `「${s.memory.title}」——${s.why}`).join('；')}
          </p>
        )}
        {run.modelNote && <p className="small muted">{run.modelNote}</p>}
      </div>
      {report && <ReportView key={run.planner} report={report} onDone={() => setShown(true)} />}
      {report && shown && (
        <motion.div className="bubble ai after" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring.soft}>
          {prep.correction && report.verdict !== 'edited' && (
            <div className="static-vs" id="timer-static-vs">
              <p>
                <b>截图能确认的：</b>
                {STATIC_VS_DYNAMIC.staticCan.replace(/^静态截图能确认：/, '')}
              </p>
              <p>
                <b>要运行才能确认的：</b>
                {STATIC_VS_DYNAMIC.staticCannot.replace(/^需要运行才能确认：/, '')}
              </p>
            </div>
          )}
          {prep.correction && !run.saved && (
            <div className="save-exp" id="timer-save-exp">
              <p>把这次的纠正记成一条经验吗？「成功标准涉及过程时，要核验实际过程」。以后随时能撤销。</p>
              <div className="row gap wrap">
                <Chip id="exp-session" onClick={() => props.onSave('session')}>
                  仅限这次对话
                </Chip>
                <Chip id="exp-project" onClick={() => props.onSave('project')}>
                  这个计时页项目
                </Chip>
                <Chip id="exp-user" onClick={() => props.onSave('user')}>
                  以后都用
                </Chip>
              </div>
            </div>
          )}
          {run.saved && <p className="small ok-text">已记下，适用范围：{APPLIES_TEXT[run.saved]}。</p>}
          {report.verdict === 'not_ready' && (
            <Btn kind="secondary" id="timer-fix" onClick={props.onFix}>
              修好它
            </Btn>
          )}
          {props.hasModel && run.planner === 'rules' && !run.modelNote && prep.kind !== 'edit_title' && (
            <Btn kind="quiet" id="timer-model-plan" onClick={props.onModel}>
              请 Claude 另出一版计划再查
            </Btn>
          )}
          {report.verdict !== 'edited' && !run.contrast && used.length > 0 && (
            <Btn kind="quiet" id="timer-contrast" onClick={props.onContrast}>
              对照：不带经验再检查一次
            </Btn>
          )}
          {run.contrast && <Contrast withMem={report} without={run.contrast} />}
        </motion.div>
      )}
    </div>
  );
}

function Contrast({ withMem, without }: { withMem: CheckReport; without: CheckReport }) {
  const line = (r: CheckReport) => `做了 ${r.findings.length} 项检查，发现 ${r.findings.filter((f) => !f.pass).length} 个问题`;
  return (
    <div className="contrast" id="timer-contrast-result">
      <div>
        <b>带经验</b>
        <p>{line(withMem)}</p>
      </div>
      <div>
        <b>不带经验</b>
        <p>{line(without)}</p>
        <p className="small muted">{without.summary}</p>
      </div>
      <p className="small muted span2">对照这次没记进记录。它只说明这条经验确实改变了检查计划；接上 Claude 后它会不会照样主动去做，要另外实测。</p>
    </div>
  );
}

/** 检查过程逐项亮起：先转圈，再给出通过 / 不通过 / 没验证 */
function ReportView({ report, onDone }: { report: CheckReport; onDone: () => void }) {
  const reduced = useReducedMotion();
  const total = report.findings.length + report.unverified.length;
  const [n, setN] = useState(reduced ? total : 0);
  useEffect(() => {
    if (n >= total) {
      haptic(report.verdict === 'not_ready' ? 'warn' : 'success');
      onDone();
      return;
    }
    const t = setTimeout(() => {
      const f = report.findings[n];
      if (f) haptic(f.pass ? 'tick' : 'freeze');
      setN(n + 1);
    }, 560);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, total]);
  const tone = report.verdict === 'not_ready' ? 'bad' : report.verdict === 'unverified' ? 'warn' : 'ok';
  return (
    <div className="report" id="timer-report">
      <ul className="checks">
        {report.findings.map((f, i) => (
          <li key={f.action} className={i < n ? (f.pass ? 'pass' : 'fail') : i === n ? 'running' : 'wait'}>
            <span className="mark" aria-hidden>
              {i < n ? (f.pass ? '✓' : '✕') : i === n ? <span className="spin" /> : '·'}
            </span>
            <div>
              <span>{f.label}</span>
              {i < n && (
                <details>
                  <summary className={f.pass ? 'muted' : 'bad-text'}>
                    期望 {f.expected}；实际 {f.actual}
                  </summary>
                  <ol className="log">
                    {f.log.map((l, k) => (
                      <li key={k}>{l}</li>
                    ))}
                  </ol>
                </details>
              )}
            </div>
          </li>
        ))}
        {report.unverified.map((u, j) => {
          const i = report.findings.length + j;
          return (
            <li key={u} className={i < n ? 'unver' : 'wait'}>
              <span className="mark" aria-hidden>
                {i < n ? '?' : '·'}
              </span>
              <div>
                <span>{u}</span>
                {i < n && <p className="small muted">没有运行环境，没验证</p>}
              </div>
            </li>
          );
        })}
      </ul>
      <AnimatePresence>
        {n >= total && (
          <motion.div className={'verdict-card ' + tone} id="timer-verdict" initial={{ opacity: 0, scale: 0.96, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={spring.stamp}>
            <strong>{report.verdict === 'not_ready' ? '还不能交付' : report.verdict === 'unverified' ? '有几项没验证' : report.verdict === 'edited' ? '改好了' : '可以交付'}</strong>
            <p>{report.summary}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------- 能真按的小计时器 ----------

function TimerPhone({ src, label, id }: { src: TimerSource; label: string; id: string }) {
  const storage = useRef(new Map<string, string>());
  const appRef = useRef<TimerApp | null>(null);
  const [display, setDisplay] = useState('0.0');
  const [running, setRunning] = useState(false);
  const [gen, setGen] = useState(0);
  const [closing, setClosing] = useState(false);
  const key = src.version + src.title;
  const lastKey = useRef(key);
  if (lastKey.current !== key) {
    lastKey.current = key;
    storage.current = new Map();
  }
  useEffect(() => {
    const env: Env = {
      now: () => performance.now(),
      setInterval: (fn, ms) => window.setInterval(fn, ms),
      clearInterval: (i) => window.clearInterval(i),
      storage: storage.current,
    };
    const app = mountTimer(src, env);
    appRef.current = app;
    let raf = 0;
    const loop = () => {
      setDisplay(app.display());
      setRunning(app.running());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      app.unmount();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, gen]);

  const press = (b: '开始' | '暂停' | '清零') => {
    appRef.current?.press(b);
    haptic('tap');
  };
  const reopen = () => {
    setClosing(true);
    haptic('snap');
    setTimeout(() => {
      setGen((g) => g + 1);
      setClosing(false);
    }, 380);
  };
  return (
    <div className="phone-wrap" id={id}>
      <motion.div className="phone" animate={closing ? { scale: 0.86, opacity: 0, y: 24 } : { scale: 1, opacity: 1, y: 0 }} transition={spring.sheet}>
        <div className="phone-title">{src.title}</div>
        <div className="phone-display" aria-live="off">
          <span className={'dot' + (running ? ' on' : '')} />
          <span className="digits" id={id + '-display'}>
            {display}
          </span>
          <span className="unit">秒</span>
        </div>
        <div className="phone-btns">
          {(['开始', '暂停', '清零'] as const).map((b) => (
            <motion.button key={b} type="button" id={`${id}-${b}`} whileTap={{ scale: 0.92 }} transition={spring.press} onClick={() => press(b)}>
              {b}
            </motion.button>
          ))}
        </div>
      </motion.div>
      <div className="phone-meta">
        <span className="small muted">{label}，可以直接按</span>
        <Btn kind="quiet" id={id + '-reopen'} onClick={reopen}>
          退出再打开
        </Btn>
      </div>
    </div>
  );
}

// ---------- 教我怎么检查 ----------

export interface TeachState {
  step: number;
  answers: { step: number; choice: string; ok: boolean; at: number }[];
  paused: boolean;
  done: boolean;
  startedAt: number;
}

function newTeach(now: number): TeachState {
  return { step: 0, answers: [], paused: false, done: false, startedAt: now };
}

const TEACH: { q: string; options: { id: string; label: string; ok: boolean }[]; right: string; wrong: string }[] = [
  {
    q: '先动手：在上面的小计时器按「开始」，等两三秒按「暂停」，再按「开始」。读数是接着走，还是跳了一下？',
    options: [
      { id: 'cont', label: '接着走', ok: true },
      { id: 'jump', label: '跳了一下', ok: false },
      { id: 'miss', label: '没看清', ok: false },
    ],
    right: '对，这一版的暂停和恢复是好的。这一项靠截图看不出来，是你按了才知道的。',
    wrong: '再按一遍：暂停的时候读数停住，恢复后从停住的数接着走，就算好的。',
  },
  {
    q: '再试一次：按「清零」，然后快速连点两次「开始」，心里数三秒。读数是 3 左右，还是明显更快？',
    options: [
      { id: 'three', label: '差不多 3', ok: false },
      { id: 'fast', label: '明显更快', ok: true },
      { id: 'miss', label: '没看清', ok: false },
    ],
    right: '找到了：连点两次就开了两个计时，走得快一倍。用户手快时就会碰上。',
    wrong: '点得再快一点，两次之间别停顿，再数三秒看看读数。',
  },
  {
    q: '如果只给你一张截图，刚才这两件事能确认吗？',
    options: [
      { id: 'yes', label: '能', ok: false },
      { id: 'no', label: '不能，要实际按一遍', ok: true },
      { id: 'part', label: '能确认一部分', ok: false },
    ],
    right: '对。截图只能确认标题、按钮和初始读数；暂停、连点、退出重开都得真的跑一遍。',
    wrong: '截图是静止的一瞬间。暂停后会不会停、连点会不会多算，都发生在按下之后。',
  },
];

function Teach({ st, onLeave }: { st: TeachState; onLeave: () => void }) {
  const { store } = useApp();
  const [fb, setFb] = useState<{ ok: boolean; text: string } | null>(null);
  const cur = TEACH[st.step];
  const save = (next: TeachState) => store.setActivity('p_teach', '学检查（计时页）', next);
  const pick = (o: { id: string; ok: boolean }) => {
    const answers = [...st.answers, { step: st.step, choice: o.id, ok: o.ok, at: store.now() }];
    haptic(o.ok ? 'success' : 'tap');
    setFb({ ok: o.ok, text: o.ok ? cur.right : cur.wrong });
    save({ ...st, answers });
  };
  const next = () => {
    setFb(null);
    const step = st.step + 1;
    save({ ...st, step, done: step >= TEACH.length });
  };
  const stop = () => {
    save({ ...st, paused: true });
    onLeave();
  };
  if (st.done) {
    return (
      <div className="bubble ai" id="teach-done">
        <p>
          检查会动的东西，三步：<b>看静态画面</b>（标题、按钮、初始读数）→ <b>按流程真跑一遍</b>（开始、暂停、恢复）→ <b>故意做用户会做的事</b>（手快连点、退出再打开）。
        </p>
        <p className="small muted">学完了。以后让我检查，我照这三步做，再把证据给你。</p>
        <Btn kind="ghost" onClick={onLeave} id="teach-leave">
          回到委托
        </Btn>
      </div>
    );
  }
  return (
    <div className="teach" id="teach">
      <p className="muted small">
        学检查 · 第 {st.step + 1} / {TEACH.length} 题
      </p>
      <AnimatePresence mode="wait">
        <motion.p key={st.step} className="big" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={spring.soft}>
          {cur.q}
        </motion.p>
      </AnimatePresence>
      {!fb?.ok && (
        <div className="options">
          {cur.options.map((o) => (
            <Chip key={o.id} id={`teach-${o.id}`} onClick={() => pick(o)}>
              {o.label}
            </Chip>
          ))}
        </div>
      )}
      {fb && (
        <motion.p className={'fb ' + (fb.ok ? 'ok-text' : '')} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring.soft} id="teach-fb">
          {fb.text}
        </motion.p>
      )}
      <div className="row gap wrap">
        {fb?.ok && (
          <Btn kind="primary" id="teach-next" onClick={next}>
            {st.step + 1 >= TEACH.length ? '看小结' : '下一题'}
          </Btn>
        )}
        <Chip id="teach-stop" tone="act" onClick={stop}>
          先到这里
        </Chip>
      </div>
    </div>
  );
}
