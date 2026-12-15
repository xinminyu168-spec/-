// 到期的回想题：先自己想，解法藏着；答完按实际情况安排下一次见面，间隔可以自己调。
import { useState } from 'react';
import { motion } from 'framer-motion';
import { useApp, useAppState } from '../ctx';
import { goBack } from '../router';
import { Btn, Chip, Composer, IconBtn, Toggle } from '../components/kit';
import { RevealCover } from './Lesson';
import { fmtWhen } from '../../core/clock';
import { INTERVAL_TEXT, LADDER } from '../../core/scheduler';
import { spring } from '../motion';
import { haptic } from '../../platform/haptics';

export function RecallScreen() {
  const { store, sel } = useApp();
  const state = useAppState();
  const r = sel.reviewId ? state.reviews[sel.reviewId] : undefined;
  const card = r ? state.cards[r.cardId] : undefined;
  const [revealed, setRevealed] = useState(false);
  const [tired, setTired] = useState(false);
  const [res, setRes] = useState<ReturnType<typeof store.recallAnswer>>(undefined);
  const [mine, setMine] = useState('');
  if (!r || !card) {
    return (
      <div className="screen">
        <header className="topbar">
          <IconBtn icon="back" label="返回" onClick={() => goBack()} />
        </header>
        <p className="pad">这道回想题已经不在了。</p>
      </div>
    );
  }
  const answer = (text: string) => {
    setMine(text);
    const out = store.recallAnswer(r.id, text, revealed, tired);
    haptic(out?.result === 'independent' ? 'success' : 'tap');
    setRes(out);
  };
  return (
    <div className="screen recall">
      <header className="topbar">
        <IconBtn icon="back" label="返回" onClick={() => goBack()} id="recall-back" />
        <div className="topbar-title">
          <strong>回想一下</strong>
          <span className="sub">{card.title}</span>
        </div>
      </header>
      <div className="pad">
        <motion.div className="recall-card" initial={{ rotateX: -8, opacity: 0, y: 20 }} animate={{ rotateX: 0, opacity: 1, y: 0 }} transition={spring.soft}>
          <p className="big">{card.recallQuestion}</p>
          <p className="muted small">先自己想，不用翻笔记。</p>
        </motion.div>
        {!res ? (
          <>
            <RevealCover answer={card.recallAnswer} onReveal={() => setRevealed(true)} />
            <Composer id="recall-input" placeholder="用自己的话答一句" onSend={(v) => answer(v)} />
            <Toggle id="recall-tired" label="有点累了" sub="会把下一次排得近一点、轻一点" on={tired} onChange={setTired} />
            <Btn kind="ghost" onClick={() => answer('')} id="recall-skip">
              {revealed ? '看过了，记一笔' : '今天跳过'}
            </Btn>
          </>
        ) : (
          <motion.div className="recall-result" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring.soft} id="recall-result">
            {mine && <div className="turn me"><p>{mine}</p></div>}
            <p className="verdict">
              {res.result === 'independent' ? '自己想起来了。' : res.result === 'with_help' ? '看了解法，算有帮助。' : res.result === 'failed' ? `参考答案：${card.recallAnswer}` : '跳过了，没关系。'}
            </p>
            <p>
              下次：<b>{fmtWhen(store.state.reviews[r.id]?.dueAt ?? 0, store.now())}</b> · {res.reason}
            </p>
            <div className="interval-row" role="group" aria-label="调整间隔">
              {LADDER.map((k) => (
                <Chip key={k} selected={store.state.reviews[r.id]?.interval === k} onClick={() => store.setReviewInterval(r.id, k)}>
                  {INTERVAL_TEXT[k]}
                </Chip>
              ))}
            </div>
            <Btn kind="primary" onClick={() => goBack()}>好</Btn>
          </motion.div>
        )}
      </div>
    </div>
  );
}
