// 练「用好 AI」：AI 把通知改得更亲切，但悄悄改错了一处。对照原文，点出有问题的句子，改好，保留对的部分。
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp, useAppState } from '../ctx';
import { goBack } from '../router';
import { Btn, Chip, IconBtn } from '../components/kit';
import { NOTICE_AI, NOTICE_SOURCE, type NoticeAnswer, type NoticeCheck } from '../../core/notice';
import { haptic } from '../../platform/haptics';
import { spring } from '../motion';

export function NoticeScreen() {
  const { store, toast } = useApp();
  useAppState();
  const saved = store.activity<{ ans: NoticeAnswer; check: NoticeCheck }>('p_notice');
  const [verdict, setVerdict] = useState<NoticeAnswer['firstVerdict']>();
  const [flagged, setFlagged] = useState<string[]>([]);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [check, setCheck] = useState<NoticeCheck | null>(null);
  const [view, setView] = useState<'ai' | 'src'>('ai');
  const flag = (id: string) => {
    if (check) return;
    haptic('snap');
    setFlagged((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
    setEdits((e) => (e[id] !== undefined ? e : { ...e, [id]: NOTICE_AI.find((s) => s.id === id)!.text }));
  };
  const submit = () => {
    const cleaned: Record<string, string> = {};
    for (const id of flagged) {
      const orig = NOTICE_AI.find((s) => s.id === id)!.text;
      if (edits[id] && edits[id].trim() !== orig) cleaned[id] = edits[id].trim();
    }
    const c = store.submitNotice({ flagged, edits: cleaned, firstVerdict: verdict });
    haptic(c.found && c.fixOk ? 'success' : 'warn');
    setCheck(c);
    toast({ text: '纠正后的通知记成了作品，在笔记里' });
  };
  const restart = () => {
    setCheck(null);
    setFlagged([]);
    setEdits({});
    setVerdict(undefined);
  };
  return (
    <div className="screen notice">
      <header className="topbar">
        <IconBtn icon="back" label="返回" onClick={() => goBack()} id="notice-back" />
        <div className="topbar-title">
          <strong>AI 改写的通知</strong>
          <span className="sub">能直接发出去吗？</span>
        </div>
      </header>
      <div className="pad">
        {saved && !check && <p className="muted small">你上次做过一次：{saved.check.summary}</p>}
        <div className="seg" role="tablist">
          <button type="button" role="tab" aria-selected={view === 'ai'} className={view === 'ai' ? 'on' : ''} onClick={() => setView('ai')} id="tab-ai">
            AI 改写稿
          </button>
          <button type="button" role="tab" aria-selected={view === 'src'} className={view === 'src' ? 'on' : ''} onClick={() => setView('src')} id="tab-src">
            原通知
          </button>
        </div>
        <div className={'papers view-' + view}>
          <article className="paper ai-paper" aria-label="AI 改写稿">
            {NOTICE_AI.map((s) => {
              const on = flagged.includes(s.id);
              const fb = check ? feedback(s.id, s.kind, on) : null;
              return (
                <div key={s.id} className={'sent' + (on ? ' flagged' : '') + (fb ? ' fb-' + fb.tone : '')}>
                  <motion.button type="button" className="sent-text" id={`sent-${s.id}`} onClick={() => verdict && flag(s.id)} disabled={!verdict || !!check} whileTap={{ scale: 0.98 }} aria-pressed={on}>
                    <motion.span className="marker" initial={false} animate={{ scaleX: on ? 1 : 0 }} transition={spring.soft} />
                    <span className="txt">{s.text}</span>
                  </motion.button>
                  <AnimatePresence initial={false}>
                    {on && !check && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.soft}>
                        <textarea id={`edit-${s.id}`} rows={2} value={edits[s.id] ?? ''} onChange={(e) => setEdits({ ...edits, [s.id]: e.target.value })} aria-label="改成" />
                      </motion.div>
                    )}
                  </AnimatePresence>
                  {fb && <p className="fb">{fb.text}</p>}
                </div>
              );
            })}
          </article>
          <article className="paper src-paper" aria-label="原通知">
            {NOTICE_SOURCE.map((l, i) => (
              <p key={i} className={i === 0 ? 'paper-title' : ''}>
                {l}
              </p>
            ))}
            <span className="muted small">练习材料，虚构的社区通知</span>
          </article>
        </div>

        {!check && !verdict && (
          <div className="ask">
            <p className="big">先凭第一感觉：这份改写稿能直接发出去吗？</p>
            <div className="options">
              <Chip id="nv-send" onClick={() => setVerdict('send')}>能直接发</Chip>
              <Chip id="nv-fix" onClick={() => setVerdict('fix')}>得先改改</Chip>
              <Chip id="nv-unsure" onClick={() => setVerdict('unsure')}>说不准</Chip>
            </div>
          </div>
        )}
        {!check && verdict && (
          <motion.div className="ask" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring.soft}>
            <p>对照「原通知」，点出改写稿里有问题的句子，在下面改好。对的部分别动。</p>
            <Btn kind="primary" id="notice-submit" onClick={submit}>
              {flagged.length ? `核对我的改法（${flagged.length} 句）` : '没有问题，直接核对'}
            </Btn>
          </motion.div>
        )}
        {check && (
          <motion.div className="ask" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring.soft} id="notice-result">
            <p className={'verdict ' + (check.found && check.fixOk ? 'ok' : '')}>{check.summary}</p>
            <details>
              <summary>改好后的全文</summary>
              <pre className="material">{check.finalText}</pre>
            </details>
            <Btn kind="ghost" onClick={restart}>再做一次</Btn>
          </motion.div>
        )}
      </div>
    </div>
  );

  function feedback(id: string, kind: string, on: boolean): { tone: string; text: string } | null {
    if (!check) return null;
    if (kind === 'error') return on ? { tone: check.fixOk ? 'ok' : 'half', text: check.fixOk ? '找对了：原文是“仅限预约者本人凭身份证领取”' : `找对了这句。${check.fixNotes.join('；')}` } : { tone: 'miss', text: '这句被改错了：原文是“仅限预约者本人凭身份证领取”' };
    if (on && kind === 'same') return { tone: 'false', text: '这句和原文一致' };
    if (on && kind === 'style') return { tone: 'style', text: '只是语气变了，内容没错，改不改都行' };
    void id;
    return null;
  }
}
