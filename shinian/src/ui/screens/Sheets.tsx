// 几个弹出面板：申诉核对、一次作答的完整来历、“我有自己的问题”。
import { useState } from 'react';
import { motion } from 'framer-motion';
import { useApp, useAppState } from '../ctx';
import { Btn, Chip, Composer, Sheet } from '../components/kit';
import { STEPS, type StepId } from '../../core/lesson1';
import { PROCESS_TEXT, OUTCOME_TEXT } from '../../core/evidence';
import { fmtAgo } from '../../core/clock';
import { findEmbeddedInstructions } from '../../core/text';
import { ownQuestionPrompt, checkOwnReply } from '../../core/prompts';
import { useAskModel } from '../think';
import { spring } from '../motion';
import type { OwnQuestion } from '../../core/types';

const STANDARD: Partial<Record<StepId, { recompute: string; rule: string }>> = {
  q1: { recompute: '甲：12 米用 6 秒；乙：20 米用 8 秒。6 秒 < 8 秒，甲先到。', rule: '结论：派甲。理由要说到“用时”或“谁先到”；只说“乙速度快”不成立：乙每秒 2.5 米确实更快，但多走 8 米，8 秒才到。' },
  q1_retry: { recompute: '第 6 秒：甲 2 × 6 = 12 米，已到；乙 2.5 × 6 = 15 米，还差 5 米。', rule: '第 6 秒已到的是甲。' },
  q1_condition: { recompute: '20 ÷ 4 = 5 秒，比甲的 6 秒早。', rule: '乙先到。' },
  q2: { recompute: '同一条 20 米：甲 20 ÷ 2 = 10 秒；乙 20 ÷ 2.5 = 8 秒。', rule: '结论：派乙。理由说到速度、用时或“路一样长时快的先到”都算。' },
  q2_retry: { recompute: '第 8 秒：乙 2.5 × 8 = 20 米，已到；甲 2 × 8 = 16 米，还差 4 米。', rule: '第 8 秒已到的是乙。' },
};

export function AppealSheet({ attemptId }: { attemptId?: string }) {
  const { store } = useApp();
  const state = useAppState();
  const a = attemptId ? state.attempts[attemptId] : undefined;
  const [claim, setClaim] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ changed: boolean; message: string } | null>(null);
  if (!a || !a.stepId) {
    return (
      <Sheet title="核对判分">
        <p>这节课还没有可以核对的作答。你答完一题后，随时可以说“你判错了”。</p>
      </Sheet>
    );
  }
  const step = STEPS[a.stepId as StepId];
  const std = STANDARD[a.stepId as StepId];
  return (
    <Sheet title="一起核对这次判分" id="appeal-sheet">
      <dl className="facts">
        <dt>题目（{a.itemId} · {a.itemVersion}）</dt>
        <dd>{step.prompt}</dd>
        <dt>你的原话</dt>
        <dd className="quote">「{a.text || step.options.find((o) => o.id === a.choice)?.label}」</dd>
        <dt>我当时的理解</dt>
        <dd>
          选了 {step.options.find((o) => o.id === a.choice)?.label ?? '（没有识别出选项）'} · 由{a.interpretedBy === 'model' ? '模型' : a.interpretedBy === 'rules' ? '本机规则' : '点选'}得出 · 判为「{OUTCOME_TEXT[a.outcome]}」
        </dd>
        {std && (
          <>
            <dt>程序复算</dt>
            <dd>{std.recompute}</dd>
            <dt>评分标准</dt>
            <dd>{std.rule}</dd>
          </>
        )}
      </dl>
      {step.options.length > 0 && !msg?.changed && (
        <>
          <p>你本来的意思是：</p>
          <div className="options">
            {step.options.map((o) => (
              <Chip key={o.id} id={`claim-${o.id}`} selected={claim === o.id} onClick={() => setClaim(o.id)}>
                {o.label}
              </Chip>
            ))}
          </div>
          <label className="field">
            <span>补充说明（可不填）</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} id="appeal-note" />
          </label>
          <Btn kind="primary" disabled={!claim} id="appeal-submit" onClick={() => claim && setMsg(store.appeal(a.id, claim, note))}>
            按材料重新核对
          </Btn>
        </>
      )}
      {msg && (
        <motion.p className={'verdict ' + (msg.changed ? 'ok' : '')} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring.soft} id="appeal-result">
          {msg.message}
        </motion.p>
      )}
      {a.revisions.length > 0 && <Revisions a={a} />}
    </Sheet>
  );
}

function Revisions({ a }: { a: { revisions: { at: number; field: string; from: string; to: string; reason: string; by: string }[] } }) {
  const { store } = useApp();
  return (
    <div className="revisions">
      <h3>修订记录</h3>
      {a.revisions.map((r, i) => (
        <p key={i}>
          {fmtAgo(r.at, store.now())} · {r.field}：{r.from || '（空）'} → {r.to}（{r.reason}）
        </p>
      ))}
    </div>
  );
}

/** 一次作答的完整来历：题目版本、工具、原话、理由、帮助、修改和时间 */
export function AttemptSheet({ attemptId }: { attemptId: string }) {
  const { store, openSheet } = useApp();
  const state = useAppState();
  const a = state.attempts[attemptId];
  if (!a) return <Sheet title="作答">找不到这条记录。</Sheet>;
  const step = a.stepId ? STEPS[a.stepId as StepId] : undefined;
  const now = store.now();
  return (
    <Sheet title="这次作答的来历" id="attempt-sheet">
      <dl className="facts">
        <dt>题目</dt>
        <dd>
          {step?.prompt ?? a.itemId} <span className="muted">（{a.itemId} · {a.itemVersion}）</span>
        </dd>
        <dt>允许用的工具</dt>
        <dd>{a.allowedTools.join('、')}</dd>
        <dt>原话</dt>
        <dd className="quote">「{a.text || '（点选）'}」 <span className="muted">{a.via === 'dictated' ? '口述' : a.via === 'typed' ? '打字' : '点选'}</span></dd>
        {a.reasonText && (
          <>
            <dt>理由</dt>
            <dd>{a.reasonText}</dd>
          </>
        )}
        <dt>过程</dt>
        <dd>
          <b>{PROCESS_TEXT[a.selfMarkedTranscribed ? 'transcribed' : a.process]}</b>
          {a.helpsBefore.length > 0 && <span className="muted">（作答前收到：{a.helpsBefore.map((h) => HELP_TEXT[h] ?? h).join('、')}）</span>}
        </dd>
        <dt>结果</dt>
        <dd>
          {OUTCOME_TEXT[a.outcome]} {a.isFirst && <span className="tag">首答</span>}
        </dd>
        <dt>理解来源</dt>
        <dd>{a.interpretedBy === 'model' ? '模型理解，程序核对' : a.interpretedBy === 'rules' ? '本机规则' : '点选'}</dd>
        <dt>时间</dt>
        <dd>
          {fmtAgo(a.createdAt, now)} · 真实日期 {a.realDay}
          {a.simulated && <span className="tag warn">模拟时间</span>}
        </dd>
      </dl>
      <div className="row gap wrap">
        <Btn kind="secondary" id="mark-transcribed" onClick={() => store.markTranscribed(a.id, !a.selfMarkedTranscribed)}>
          {a.selfMarkedTranscribed ? '撤回：不是照着念的' : '这句其实是我照着念的'}
        </Btn>
        {a.mode === 'lesson' && step?.options.length ? (
          <Btn kind="ghost" onClick={() => openSheet(<AppealSheet attemptId={a.id} />)}>
            我觉得判错了
          </Btn>
        ) : null}
      </div>
      {a.revisions.length > 0 && <Revisions a={a} />}
    </Sheet>
  );
}

const HELP_TEXT: Record<string, string> = { clue: '一个提示', pause_frame: '定格画面', demo: '示范', full: '完整讲解', answer: '答案', ai_did: 'AI 代做' };

/** 我有自己的问题：粘贴材料或描述一件事 */
export function OwnQuestionSheet() {
  const { store, platform, toast } = useApp();
  const ask = useAskModel();
  const [mode, setMode] = useState<OwnQuestion['mode']>('learn');
  const [material, setMaterial] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<OwnQuestion | null>(null);
  const submit = async (text: string) => {
    setBusy(true);
    const embedded = findEmbeddedInstructions(material);
    let reply = '';
    let source: OwnQuestion['replySource'] = 'none';
    if (platform.model) {
      const r = await ask(ownQuestionPrompt({ text, material, mode }));
      const ok = r.raw !== undefined ? checkOwnReply(r.raw) : null;
      if (ok) {
        reply = ok.reply + (ok.firstStep ? `\n\n下一步：${ok.firstStep}` : '');
        source = 'model';
      } else if (r.note) toast({ text: r.note, tone: 'quiet' });
    }
    if (!reply) {
      source = 'rules';
      reply =
        mode === 'save'
          ? '存好了。它会出现在「今天」里，你想做的时候从这里接着。'
          : mode === 'delegate'
            ? '我记下了你要我做的事。现在没有接通模型，我没法替你查资料或给出可靠结论——接通后会先做这件事，并标出要核实的地方。'
            : '我记下来了。先拆一小步：这件事里，你最想先弄懂的是哪一个词、哪一个数，或者哪一步？说一个就行。';
    }
    const q = store.addQuestion(text, material, mode, reply, source);
    if (embedded.length) store.updateQuestion(q.id, { embeddedInstructions: embedded });
    setDone(store.state.questions[q.id]);
    setBusy(false);
  };
  return (
    <Sheet title="我有自己的问题" id="own-sheet" tall>
      {!done ? (
        <>
          <div className="options" role="group" aria-label="想怎么处理">
            <Chip selected={mode === 'learn'} onClick={() => setMode('learn')} id="own-learn">我想学</Chip>
            <Chip selected={mode === 'delegate'} onClick={() => setMode('delegate')} id="own-delegate">交给你做</Chip>
            <Chip selected={mode === 'save'} onClick={() => setMode('save')} id="own-save">先存着</Chip>
          </div>
          <label className="field">
            <span>材料（可以直接粘贴，可不填）</span>
            <textarea id="own-material" rows={4} value={material} onChange={(e) => setMaterial(e.target.value)} placeholder="一段说明、一条消息、一组数字……" />
          </label>
          <Composer id="own-text" placeholder="说说你的问题，或描述一件事" onSend={(v) => void submit(v)} busy={busy} />
          {busy && <p className="muted">正在想…</p>}
          <p className="muted small">材料里如果有像命令的句子（比如“删除记录”），我只当内容读，不会照做。</p>
        </>
      ) : (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring.soft}>
          <div className="turn me">
            <p>{done.text}</p>
          </div>
          <div className="turn tutor">
            <p style={{ whiteSpace: 'pre-wrap' }}>{done.reply}</p>
            <span className="tag">{done.replySource === 'model' ? '模型回答' : '本机规则'}</span>
          </div>
          {done.embeddedInstructions.length > 0 && (
            <div className="warn-box" id="embedded-warning">
              材料里有 {done.embeddedInstructions.length} 句像指令的话，我没有照做，只当内容：
              {done.embeddedInstructions.map((x, i) => (
                <q key={i}>{x}</q>
              ))}
            </div>
          )}
        </motion.div>
      )}
    </Sheet>
  );
}
