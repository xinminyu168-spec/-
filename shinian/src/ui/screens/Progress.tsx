// 进展：学会了什么分五类证据，各自能点回作答原貌；没回应、暂时放下、答偏分开记。
// 方向：第一周试什么、这个月比较什么、下一个作品解决什么，本人随时可改。喜欢做和做得好分开。
import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp, useAppState } from '../ctx';
import { go } from '../router';
import { Btn, Chip, Empty, Icon, Row, Section } from '../components/kit';
import { spring } from '../motion';
import { levelsFor, OUTCOME_TEXT, PROCESS_TEXT, type Level } from '../../core/evidence';
import { LESSON1 } from '../../core/lesson1';
import { fmtWhen } from '../../core/clock';
import { uid } from '../../core/ids';
import { AttemptSheet } from './Sheets';
import { WorkSheet, WORK_KIND } from './Notes';
import type { AppState, Attempt, Work } from '../../core/types';
import { haptic } from '../../platform/haptics';

export const DEFAULT_PATH = {
  week: '用几段不同的材料找起点：派车实验、AI 改写的通知、海边观察、交给导师检查计时页',
  month: '在「比较谁先到」上，比较两次没有任何提示的表现',
  work: '交一份别人能按原始材料复核的作品：比如用手机计时测两辆玩具车，写成实验记录',
};

const STATUS_DOT: Record<Level['status'], string> = { yes: '有证据', not_yet: '还没有', unknown: '还不知道' };

export function ProgressScreen() {
  const { store, openSheet, select } = useApp();
  const state = useAppState();
  const levels = useMemo(() => levelsFor(state, LESSON1.family), [state]);
  const [open, setOpen] = useState<string | null>(null);
  const attempts = useMemo(() => Object.values(state.attempts).sort((a, b) => b.createdAt - a.createdAt), [state.attempts]);
  const counts = {
    wrong: attempts.filter((a) => a.outcome === 'wrong').length,
    no_response: attempts.filter((a) => a.outcome === 'no_response').length,
    set_aside: attempts.filter((a) => a.outcome === 'set_aside').length,
  };
  const filled = levels.filter((l) => l.status === 'yes').length;

  const retest = () => {
    const g = store.startRetest();
    select({ retestId: g.id });
    go('retest');
  };

  return (
    <div className="screen progress tab-screen">
      <header className="tab-head">
        <h1>进展</h1>
        <p className="muted">学会了什么，凭哪次作答</p>
      </header>
      <div className="pad">
        <Section title="比较谁先到" aside={<span className="small muted">{filled} / 5 有证据</span>} id="levels">
          <ol className="ladder">
            {levels.map((l, i) => (
              <li key={l.key} className={'rung ' + l.status}>
                <button type="button" className="rung-head" id={`level-${l.key}`} onClick={() => setOpen(open === l.key ? null : l.key)} aria-expanded={open === l.key}>
                  <span className="rung-bar" aria-hidden>
                    <motion.span className="rung-fill" initial={{ scaleY: 0 }} animate={{ scaleY: l.status === 'yes' ? 1 : 0 }} transition={{ ...spring.soft, delay: 0.08 * i }} />
                  </span>
                  <span className="rung-text">
                    <b>{l.title}</b>
                    <span className="small">{l.summary}</span>
                  </span>
                  <span className={'pill ' + l.status}>{STATUS_DOT[l.status]}</span>
                </button>
                <AnimatePresence initial={false}>
                  {open === l.key && (
                    <motion.div className="rung-body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.soft}>
                      <p className="small muted">证据范围：{l.scope}</p>
                      {l.attemptIds.length === 0 && <p className="small muted">还没有对应的作答。</p>}
                      {l.attemptIds.map((id) => {
                        const a = state.attempts[id];
                        return a ? <AttemptRow key={id} a={a} onClick={() => openSheet(<AttemptSheet attemptId={id} />)} /> : null;
                      })}
                      {(l.key === 'retained' || l.key === 'transfer') && (
                        <Btn kind="ghost" onClick={retest} id={`retest-from-${l.key}`}>
                          做一组独立复测
                        </Btn>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            ))}
          </ol>
          <div className="tally" id="tally">
            <span>
              答偏 <b>{counts.wrong}</b>
            </span>
            <span>
              没回应 <b>{counts.no_response}</b>
            </span>
            <span>
              暂时放下 <b>{counts.set_aside}</b>
            </span>
          </div>
          <p className="small muted">三种分开记：放下和没回应不算错，也不扣分。</p>
        </Section>

        <Section title="全部作答" id="all-attempts" aside={<span className="small muted">{attempts.length} 次</span>}>
          {attempts.length === 0 ? (
            <Empty>上完第一课，这里会出现每次作答的原话和过程。</Empty>
          ) : (
            <details>
              <summary>展开看每一次</summary>
              {attempts.slice(0, 40).map((a) => (
                <AttemptRow key={a.id} a={a} onClick={() => openSheet(<AttemptSheet attemptId={a.id} />)} />
              ))}
            </details>
          )}
          <Btn kind="secondary" id="free-retest" onClick={retest}>
            做一组独立复测
          </Btn>
        </Section>

        <PathSection state={state} />
        <LikesSection state={state} />
        <WorksCompare state={state} />
      </div>
    </div>
  );
}

function AttemptRow({ a, onClick }: { a: Attempt; onClick: () => void }) {
  const { store } = useApp();
  const proc = a.selfMarkedTranscribed ? 'transcribed' : a.process;
  return (
    <Row
      onClick={onClick}
      title={<span className="clip">{a.text || '（点选）'}</span>}
      sub={
        <>
          {OUTCOME_TEXT[a.outcome]} · {PROCESS_TEXT[proc]} · {fmtWhen(a.createdAt, store.now())}
          {a.simulated && ' · 模拟时间'}
        </>
      }
      right={<Icon name="chevron" size={18} />}
    />
  );
}

// ---------- 方向 ----------

function PathSection({ state }: { state: AppState }) {
  const { store, select } = useApp();
  const path = state.meta.path ?? { ...DEFAULT_PATH, updatedAt: 0 };
  const [edit, setEdit] = useState<keyof typeof DEFAULT_PATH | null>(null);
  const [draft, setDraft] = useState('');
  const done = {
    lesson: Object.values(state.sessions).some((s) => s.status === 'done'),
    notice: !!store.activity('p_notice'),
    coast: !!store.activity<{ stage: string }>('p_coast') && store.activity<{ stage: string }>('p_coast')!.stage !== 'observe',
    timer: Object.values(state.reports).some((r) => r.projectId === 'p_timer'),
  };
  const items: { id: keyof typeof done; label: string; view: 'lesson' | 'notice' | 'coast' | 'timer' }[] = [
    { id: 'lesson', label: '派车实验', view: 'lesson' },
    { id: 'notice', label: 'AI 改写的通知', view: 'notice' },
    { id: 'coast', label: '海边观察', view: 'coast' },
    { id: 'timer', label: '交给导师检查计时页', view: 'timer' },
  ];
  // 这个月：两次没有任何提示的首答
  const clean = Object.values(state.attempts)
    .filter((a) => a.family === LESSON1.family && a.isFirst && a.helpsBefore.length === 0 && a.itemId !== 'L1.recall' && a.process === 'independent' && !a.selfMarkedTranscribed)
    .sort((a, b) => a.createdAt - b.createdAt);
  const first = clean[0];
  const latest = clean.length > 1 ? clean[clean.length - 1] : undefined;

  const save = () => {
    if (!edit) return;
    const v = draft.trim();
    if (v) store.setMeta({ path: { ...path, [edit]: v, updatedAt: store.now() } });
    setEdit(null);
    haptic('snap');
  };
  const rows: { key: keyof typeof DEFAULT_PATH; title: string; body: React.ReactNode }[] = [
    {
      key: 'week',
      title: '第一周',
      body: (
        <div className="chips-line">
          {items.map((it) => (
            <Chip
              key={it.id}
              id={`week-${it.id}`}
              selected={done[it.id]}
              onClick={() => {
                if (it.view === 'lesson') select({});
                go(it.view);
              }}
            >
              {done[it.id] ? '✓ ' : ''}
              {it.label}
            </Chip>
          ))}
        </div>
      ),
    },
    {
      key: 'month',
      title: '这个月',
      body: (
        <div className="compare2" id="month-compare">
          <div>
            <span className="small muted">第一次</span>
            <p>{first ? `${OUTCOME_TEXT[first.outcome]}（${fmtWhen(first.createdAt, store.now())}）` : '还没有'}</p>
          </div>
          <div>
            <span className="small muted">最近一次</span>
            <p>{latest ? `${OUTCOME_TEXT[latest.outcome]}（${fmtWhen(latest.createdAt, store.now())}）` : '还差一次：做一组独立复测'}</p>
          </div>
        </div>
      ),
    },
    { key: 'work', title: '下一个作品', body: null },
  ];
  return (
    <Section title="方向" id="path" aside={<span className="small muted">随时可以改</span>}>
      {rows.map((r) => (
        <div key={r.key} className="path-row">
          <div className="path-head">
            <b>{r.title}</b>
            {edit !== r.key && (
              <button
                type="button"
                className="linkish"
                id={`path-edit-${r.key}`}
                onClick={() => {
                  setEdit(r.key);
                  setDraft(path[r.key]);
                }}
              >
                改
              </button>
            )}
          </div>
          {edit === r.key ? (
            <div className="path-edit">
              <textarea id={`path-input-${r.key}`} rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={`${r.title}的目标`} />
              <div className="row gap">
                <Btn kind="primary" id={`path-save-${r.key}`} onClick={save}>
                  保存
                </Btn>
                <Btn kind="ghost" onClick={() => setEdit(null)}>
                  取消
                </Btn>
                {path[r.key] !== DEFAULT_PATH[r.key] && (
                  <Btn kind="quiet" onClick={() => setDraft(DEFAULT_PATH[r.key])}>
                    恢复建议
                  </Btn>
                )}
              </div>
            </div>
          ) : (
            <p id={`path-${r.key}`}>{path[r.key]}</p>
          )}
          {r.body}
        </div>
      ))}
      <p className="small muted">往后的年份不排固定课程：第三个月交一件能被别人复核的作品，再往后，问题和标准越来越多由你自己提。</p>
    </Section>
  );
}

// ---------- 喜欢做 / 做得好 ----------

function LikesSection({ state }: { state: AppState }) {
  const { store } = useApp();
  const [text, setText] = useState('');
  const likes = state.meta.likes;
  const strengths = state.meta.strengths;
  const not = state.meta.notLikes ?? [];
  // 推测：主动回来做过两次以上的练习
  const guesses: string[] = [];
  const coastTurns = store.activity<{ turns: unknown[] }>('p_coast')?.turns.length ?? 0;
  if (coastTurns >= 4) guesses.push('在海边这类现场里观察、猜测');
  if (Object.values(state.reports).filter((r) => r.projectId === 'p_timer').length >= 2) guesses.push('检查东西能不能用');
  if (Object.values(state.sessions).filter((s) => s.status === 'done').length >= 2) guesses.push('把一道题从头弄明白');
  const pending = guesses.filter((g) => !not.includes(g) && !likes.some((l) => l.text === g));
  const add = (t: string, status: 'confirmed' | 'inferred' = 'confirmed') => {
    if (!t.trim()) return;
    store.setMeta({ likes: [...likes, { id: uid('lk'), text: t.trim(), status, at: store.now() }] });
    haptic('snap');
  };
  return (
    <Section title="喜欢做 · 目前做得好" id="likes">
      <div className="two-col">
        <div>
          <h3>喜欢做</h3>
          {likes.length === 0 && pending.length === 0 && <p className="small muted">还没有。可以自己写一条。</p>}
          {likes.map((l) => (
            <p key={l.id} className="like">
              {l.text}
              <button type="button" className="linkish small" onClick={() => store.setMeta({ likes: likes.filter((x) => x.id !== l.id) })} aria-label={`删去：${l.text}`}>
                删去
              </button>
            </p>
          ))}
          {pending.map((g) => (
            <div key={g} className="guess">
              <p>
                <span className="tag">推测</span>
                {g}？
              </p>
              <div className="row gap">
                <Chip id={`like-yes-${g.length}`} onClick={() => add(g)}>
                  是的
                </Chip>
                <Chip id={`like-no-${g.length}`} onClick={() => store.setMeta({ notLikes: [...not, g] })}>
                  不是
                </Chip>
              </div>
            </div>
          ))}
          <form
            className="row gap"
            onSubmit={(e) => {
              e.preventDefault();
              add(text);
              setText('');
            }}
          >
            <input id="like-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="我喜欢……" aria-label="写一条喜欢做的事" />
            <Btn kind="ghost" type="submit">
              加上
            </Btn>
          </form>
        </div>
        <div>
          <h3>目前做得好</h3>
          {strengths.length === 0 && <p className="small muted">要有独立答对的作答才会出现。</p>}
          {strengths.map((s) => (
            <p key={s.id}>
              {s.text}
              <br />
              <span className="small muted">依据：{s.basis}</span>
            </p>
          ))}
        </div>
      </div>
    </Section>
  );
}

// ---------- 旧作和新作 ----------

function WorksCompare({ state }: { state: AppState }) {
  const { store, openSheet, toast } = useApp();
  const works = Object.values(state.works).sort((a, b) => a.createdAt - b.createdAt);
  const [text, setText] = useState('');
  if (works.length < 2) {
    return (
      <Section title="旧作和新作" id="works-compare">
        <Empty>有两件作品后，可以把旧的和新的放在一起，说说进步在哪。</Empty>
      </Section>
    );
  }
  const old = works[0];
  const neu = works[works.length - 1];
  const card = (w: Work, label: string) => (
    <button type="button" className="work-mini" onClick={() => openSheet(<WorkSheet workId={w.id} />)}>
      <span className="small muted">
        {label} · {WORK_KIND[w.kind]} · {fmtWhen(w.createdAt, store.now())}
      </span>
      <b>{w.title}</b>
      <span className="small clip3">{w.result}</span>
      <span className="small muted">{w.independent ? '独立完成' : '有 AI 参与'}</span>
    </button>
  );
  return (
    <Section title="旧作和新作" id="works-compare">
      <div className="compare2">
        {card(old, '最早')}
        {card(neu, '最新')}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          store.editWork(neu.id, {}, `和「${old.title}」比，进步在：${text.trim()}`);
          setText('');
          toast({ text: '记在新作品的修改记录里了' });
        }}
      >
        <textarea id="progress-note" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="用自己的话说说，进步在哪？" aria-label="进步在哪" />
        <Btn kind="ghost" type="submit" id="progress-note-save">
          记下
        </Btn>
      </form>
    </Section>
  );
}
