// 独立复测：换掉数字、场景和排列，撤掉方法名和提示。同组题会相互泄题，所以一题一题收，收齐了才讲。
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp, useAppState } from '../ctx';
import { goBack } from '../router';
import { Btn, Chip, IconBtn } from '../components/kit';
import { levelsFor, OUTCOME_TEXT } from '../../core/evidence';
import { LESSON1 } from '../../core/lesson1';
import { spring } from '../motion';
import { haptic } from '../../platform/haptics';

export function RetestScreen() {
  const { store, sel } = useApp();
  const state = useAppState();
  const g = sel.retestId ? state.retests[sel.retestId] : undefined;
  const [choice, setChoice] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  if (!g) {
    return (
      <div className="screen">
        <header className="topbar">
          <IconBtn icon="back" label="返回" onClick={() => goBack()} />
        </header>
        <p className="pad">这组复测不在了。</p>
      </div>
    );
  }
  const idx = g.items.findIndex((it) => g.answers[it.id] === undefined);
  const item = idx >= 0 ? g.items[idx] : undefined;
  const finished = !!g.finishedAt;
  const submit = () => {
    if (!item || !choice) return;
    haptic('snap');
    store.answerRetestItem(g.id, item.id, choice, reason.trim());
    setChoice(null);
    setReason('');
  };
  const graded = g.attemptIds.map((id) => state.attempts[id]).filter(Boolean);
  const levels = finished ? levelsFor(state, LESSON1.family) : [];
  return (
    <div className="screen retest">
      <header className="topbar">
        <IconBtn icon="back" label="返回（答过的会留着）" onClick={() => goBack()} id="retest-back" />
        <div className="topbar-title">
          <strong>独立复测</strong>
          <span className="sub">{finished ? '收齐了，统一讲解' : `第 ${Math.min(idx + 1, g.items.length)} / ${g.items.length} 题 · 先不讲，收齐再看`}</span>
        </div>
      </header>
      <div className="dots" aria-hidden="true">
        {g.items.map((it, i) => (
          <motion.span key={it.id} className={'dot' + (g.answers[it.id] !== undefined ? ' done' : i === idx ? ' now' : '')} layout transition={spring.press} />
        ))}
      </div>
      <div className="pad">
        {g.simulated && <p className="tag warn">这组复测发生在模拟时间里</p>}
        <AnimatePresence mode="wait">
          {!finished && item && (
            <motion.div key={item.id} className="item" initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -40, opacity: 0 }} transition={spring.soft}>
              <p className="big">{item.prompt}</p>
              {item.table && (
                <div className="scroll">
                  <table className="data">
                    <thead>
                      <tr>{item.table.head.map((h) => <th key={h}>{h}</th>)}</tr>
                    </thead>
                    <tbody>
                      {item.table.rows.map((r, i) => (
                        <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="muted small">可以用：{item.allowedTools.join('、')}</p>
              <div className="options" role="group" aria-label="选项">
                {item.options.map((o) => (
                  <Chip key={o.id} id={`rt-${o.id}`} selected={choice === o.id} onClick={() => setChoice(o.id)}>
                    {o.label}
                  </Chip>
                ))}
              </div>
              <label className="field">
                <span>怎么想的（可不填）</span>
                <textarea id="rt-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              <div className="row gap wrap">
                <Btn kind="primary" disabled={!choice} onClick={submit} id="rt-submit">
                  交这一题
                </Btn>
                <Btn kind="ghost" onClick={() => store.setAsideRetestItem(g.id, item.id)} id="rt-aside">
                  暂时放下
                </Btn>
              </div>
            </motion.div>
          )}
          {!finished && !item && (
            <motion.div key="collect" className="item" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <p className="big">都收齐了。</p>
              <Btn kind="primary" id="rt-finish" onClick={() => { haptic('success'); store.finishRetest(g.id); }}>
                看讲解和结果
              </Btn>
            </motion.div>
          )}
        </AnimatePresence>
        {finished && (
          <div className="results-list">
            {g.items.map((it, i) => {
              const a = graded.find((x) => x.itemId === it.id);
              const ok = a?.outcome.startsWith('correct');
              return (
                <motion.div key={it.id} className={'result ' + (ok ? 'ok' : 'no')} initial={{ opacity: 0, rotateX: -70, y: 10 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} transition={{ ...spring.soft, delay: i * 0.18 }}>
                  <p className="result-head">
                    <b>{ROLE[it.role]}</b> {a ? OUTCOME_TEXT[a.outcome] : '没有回应'}
                  </p>
                  <p>{it.prompt}</p>
                  <p className="muted">你的选择：{it.options.find((o) => o.id === a?.choice)?.label ?? '—'} · 正确：{it.options.find((o) => o.id === it.correct)?.label}</p>
                  <p className="solution">{it.solution}</p>
                </motion.div>
              );
            })}
            <div className="levels-mini">
              {levels
                .filter((l) => l.key === 'retained' || l.key === 'transfer')
                .map((l) => (
                  <p key={l.key}>
                    <b>{l.title}</b>：{l.summary}
                  </p>
                ))}
            </div>
            <Btn kind="primary" onClick={() => goBack()}>回去</Btn>
          </div>
        )}
      </div>
    </div>
  );
}

const ROLE: Record<string, string> = { same_structure: '同一类问题', missing_info: '条件够不够', total_only: '只问总量', transfer: '换个领域' };
