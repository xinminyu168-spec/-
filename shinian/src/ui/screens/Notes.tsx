// 笔记：一句话找回、回想卡（可改）、作品、待验证的想法、你带来的问题。
import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp, useAppState } from '../ctx';
import { go } from '../router';
import { Btn, Chip, Empty, Icon, Row, Section, Sheet } from '../components/kit';
import { findBack } from '../../core/cards';
import { lastMistake } from '../../core/recommend';
import { fmtAgo, fmtWhen } from '../../core/clock';
import { INTERVAL_TEXT, LADDER } from '../../core/scheduler';
import { spring } from '../motion';
import type { RecallCard, Work, WorkKind } from '../../core/types';

export const WORK_KIND: Record<WorkKind, string> = {
  decision_record: '决定记录',
  corrected_notice: '纠正后的说明',
  experiment_record: '实验记录',
  comparison_table: '比较表',
  model: '可运行模型',
  design_decision: '设计决定',
  check_report: '检查报告',
  observation: '观察记录',
};

export function NotesScreen() {
  const { openSheet, select } = useApp();
  const state = useAppState();
  const [q, setQ] = useState('');
  const results = useMemo(() => (q.trim().length >= 2 ? findBack(state, q) : []), [q, state]);
  const mistake = lastMistake(state);
  const cards = Object.values(state.cards).sort((a, b) => b.updatedAt - a.updatedAt);
  const works = Object.values(state.works).sort((a, b) => b.createdAt - a.createdAt);
  const ideas = Object.values(state.ideas).sort((a, b) => b.createdAt - a.createdAt);
  const questions = Object.values(state.questions).sort((a, b) => b.createdAt - a.createdAt);
  const open = (kind: string, id: string) => {
    if (kind === 'card') openSheet(<CardSheet cardId={id} />);
    if (kind === 'work') openSheet(<WorkSheet workId={id} />);
    if (kind === 'idea') openSheet(<IdeaSheet ideaId={id} />);
    if (kind === 'question') openSheet(<QuestionSheet id={id} />);
  };
  return (
    <div className="screen tab-screen">
      <header className="tab-head">
        <h1>笔记</h1>
      </header>
      <div className="search">
        <Icon name="search" size={20} />
        <input id="findback" value={q} onChange={(e) => setQ(e.target.value)} placeholder="一句话找回：上次有个挺好的想法…" aria-label="一句话找回" />
      </div>
      <AnimatePresence>
        {q.trim().length >= 2 && (
          <motion.div className="results" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.soft}>
            {results.length ? (
              results.map((r) => <Row key={r.id} id={`find-${r.id}`} title={r.title} sub={<>{KIND_TEXT[r.kind]} · {r.snippet}</>} onClick={() => open(r.kind, r.id)} />)
            ) : (
              <Empty>没找到。换几个词试试，比如“速度”“用时”“通知”。</Empty>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {mistake && (
        <Row
          id="last-mistake"
          title="上次我哪里想错了"
          sub={`「${mistake.attempt.text || mistake.attempt.choice}」· ${fmtAgo(mistake.attempt.createdAt, Date.now())}`}
          onClick={() => {
            select({ sessionId: mistake.session.id, revisitAt: mistake.attempt.stepId?.startsWith('q2') ? 8 : 6 });
            go('lesson');
          }}
        />
      )}

      <Section title="回想卡">
        {cards.length ? cards.map((c) => <Row key={c.id} title={c.title} sub={`你的原话：${c.myWords || '—'}`} onClick={() => open('card', c.id)} />) : <Empty>做完一节课会自动生成一张，可以改。</Empty>}
      </Section>
      <Section title="作品">
        {works.length ? works.map((w) => <Row key={w.id} title={w.title} sub={`${WORK_KIND[w.kind]} · ${w.independent ? '自己完成' : '有 AI 参与'}`} onClick={() => open('work', w.id)} />) : <Empty>每段学习都会留下一件能复用的东西。</Empty>}
      </Section>
      <Section title="待验证的想法">
        {ideas.length ? ideas.map((i) => <Row key={i.id} title={i.text} sub={`${i.status === 'pending' ? '待验证' : i.status === 'tested' ? '验证过' : '放下了'} · ${i.howToTest}`} onClick={() => open('idea', i.id)} />) : <Empty>上课时你对模拟的质疑，会记在这里，等你动手验证。</Empty>}
      </Section>
      {questions.length > 0 && (
        <Section title="你带来的问题">
          {questions.map((x) => (
            <Row key={x.id} title={x.text.slice(0, 30)} sub={fmtAgo(x.createdAt, Date.now())} onClick={() => open('question', x.id)} />
          ))}
        </Section>
      )}
    </div>
  );
}

const KIND_TEXT: Record<string, string> = { card: '回想卡', work: '作品', idea: '想法', question: '你的问题' };

const CARD_FIELDS: { key: keyof RecallCard; label: string }[] = [
  { key: 'question', label: '原问题' },
  { key: 'myWords', label: '我的原话' },
  { key: 'rule', label: '关键规律' },
  { key: 'signals', label: '看到这些就该想起它' },
  { key: 'howTo', label: '怎样用' },
  { key: 'misuse', label: '什么时候会用错' },
  { key: 'counterexample', label: '一个反例' },
  { key: 'toVerify', label: '还待核实' },
];

export function CardSheet({ cardId }: { cardId: string }) {
  const { store, closeSheet, select } = useApp();
  const state = useAppState();
  const c = state.cards[cardId];
  const [editing, setEditing] = useState<keyof RecallCard | null>(null);
  const [val, setVal] = useState('');
  const [peek, setPeek] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  if (!c) return <Sheet title="回想卡">这张卡已经删了。</Sheet>;
  const review = Object.values(state.reviews).find((r) => r.cardId === c.id);
  return (
    <Sheet title={c.title} id="card-sheet" tall>
      {c.edited && <p className="muted small">你改过这张卡</p>}
      <dl className="card-fields">
        {CARD_FIELDS.map((f) => (
          <div key={f.key} className="card-field">
            <dt>
              {f.label}
              {editing !== f.key && (
                <button type="button" className="mini-link" aria-label={`改「${f.label}」`} onClick={() => { setEditing(f.key); setVal(String(c[f.key] ?? '')); }}>
                  改
                </button>
              )}
            </dt>
            {editing === f.key ? (
              <dd>
                <textarea id={`card-${f.key}`} value={val} rows={3} onChange={(e) => setVal(e.target.value)} autoFocus />
                <div className="row gap">
                  <Btn small kind="primary" onClick={() => { store.editCard(c.id, { [f.key]: val }); setEditing(null); }}>保存</Btn>
                  <Btn small kind="ghost" onClick={() => setEditing(null)}>取消</Btn>
                </div>
              </dd>
            ) : (
              <dd>{String(c[f.key] || '—')}</dd>
            )}
          </div>
        ))}
      </dl>
      <div className="recall-q">
        <b>回想题：</b>
        {c.recallQuestion}
        <button type="button" className="mini-link" onClick={() => setPeek(!peek)}>{peek ? '藏起来' : '看答案'}</button>
        {peek && <p>{c.recallAnswer}</p>}
      </div>
      {review && (
        <div className="next-meet">
          <span>
            下次见面：<b>{fmtWhen(review.dueAt, store.now())}</b>（{review.reason}）
          </span>
          <div className="interval-row" role="group" aria-label="调整间隔">
            {LADDER.map((k) => (
              <Chip key={k} selected={review.interval === k} onClick={() => store.setReviewInterval(review.id, k)}>
                {INTERVAL_TEXT[k]}
              </Chip>
            ))}
          </div>
        </div>
      )}
      <p className="muted small">出处：{c.source} · {c.materialVersion}</p>
      <div className="row gap wrap">
        {c.sessionId && (
          <Btn kind="secondary" onClick={() => { closeSheet(); select({ sessionId: c.sessionId, revisitAt: undefined }); go('lesson'); }}>
            回到原材料
          </Btn>
        )}
        <Btn kind="danger" onClick={() => (confirmDel ? (store.deleteCard(c.id), closeSheet()) : setConfirmDel(true))}>
          {confirmDel ? '再点一次，确认删除' : '删除这张卡'}
        </Btn>
      </div>
    </Sheet>
  );
}

export function WorkSheet({ workId }: { workId: string }) {
  const { store } = useApp();
  const state = useAppState();
  const w: Work | undefined = state.works[workId];
  const [note, setNote] = useState('');
  if (!w) return <Sheet title="作品">找不到了。</Sheet>;
  const rows: [string, string][] = [
    ['问题', w.question],
    ['初稿', w.firstDraft],
    ['依据', w.basis],
    ['我的贡献', w.myContribution],
    ['AI 的贡献', w.aiContribution],
    ['实际结果', w.result],
    ['还没解决', w.unresolved || '—'],
  ];
  return (
    <Sheet title={w.title} id="work-sheet" tall>
      <p className="muted small">
        {WORK_KIND[w.kind]} · {w.independent ? '自己完成' : '有 AI 参与，不算独立完成'} · {fmtAgo(w.createdAt, store.now())}
      </p>
      <dl className="facts">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>{v}</dd>
          </div>
        ))}
        <dt>修改</dt>
        <dd>{w.modifications.length ? w.modifications.map((m, i) => <p key={i}>{fmtAgo(m.at, store.now())}：{m.text}</p>) : '—'}</dd>
      </dl>
      <label className="field">
        <span>补一条修改或后续</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} id="work-note" />
      </label>
      <Btn kind="primary" disabled={!note.trim()} onClick={() => { store.editWork(w.id, {}, note.trim()); setNote(''); }}>
        记下来
      </Btn>
    </Sheet>
  );
}

function IdeaSheet({ ideaId }: { ideaId: string }) {
  const { store } = useApp();
  const state = useAppState();
  const i = state.ideas[ideaId];
  const [result, setResult] = useState(i?.result ?? '');
  if (!i) return <Sheet title="想法">找不到了。</Sheet>;
  return (
    <Sheet title={i.text}>
      <dl className="facts">
        <dt>你当时的原话</dt>
        <dd className="quote">「{i.myWords}」</dd>
        <dt>怎样验证</dt>
        <dd>{i.howToTest}</dd>
      </dl>
      <label className="field">
        <span>验证结果</span>
        <textarea value={result} onChange={(e) => setResult(e.target.value)} rows={3} id="idea-result" />
      </label>
      <div className="row gap wrap">
        <Btn kind="primary" onClick={() => store.saveIdea({ ...i, result, status: 'tested' })}>记为验证过</Btn>
        <Btn kind="ghost" onClick={() => store.saveIdea({ ...i, status: 'dropped' })}>先放下</Btn>
      </div>
    </Sheet>
  );
}

function QuestionSheet({ id }: { id: string }) {
  const state = useAppState();
  const q = state.questions[id];
  if (!q) return <Sheet title="问题">找不到了。</Sheet>;
  return (
    <Sheet title="你带来的问题">
      <div className="turn me">
        <p>{q.text}</p>
      </div>
      {q.material && <pre className="material">{q.material}</pre>}
      <div className="turn tutor">
        <p style={{ whiteSpace: 'pre-wrap' }}>{q.reply}</p>
      </div>
      {q.embeddedInstructions.length > 0 && <div className="warn-box">材料里像指令的句子，只当内容，没有照做：{q.embeddedInstructions.map((x, k) => <q key={k}>{x}</q>)}</div>}
    </Sheet>
  );
}
