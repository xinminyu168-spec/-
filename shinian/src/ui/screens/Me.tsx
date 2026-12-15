// 我的：提醒、导师记住的事、模型、数据、许可、显示、档案。每一项都能看、能改、能关。
import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp, useAppState, type ModelMode } from '../ctx';
import { Btn, Chip, Empty, Row, Section, Sheet, Toggle } from '../components/kit';
import { spring } from '../motion';
import { APPLIES_TEXT, SCOPE_TEXT, STATUS_TEXT } from '../../core/memory';
import { describeReminders } from '../../core/reminders';
import { exportReadable, keyFields } from '../../core/backup';
import { fmtWhen, localDay } from '../../core/clock';
import { HELD_OUT, interpretPrompt, checkInterpretation, matchesExpectation } from '../../core/prompts';
import { interpret } from '../../core/interpret';
import { STEPS, interpretContext, LESSON1, CONVENTIONS } from '../../core/lesson1';
import { seedSample } from '../../core/sample';
import { saveFile, copyText, readFile } from '../../platform/files';
import { askNotify, notifyState } from '../../platform/notify';
import { haptic, hapticsSupported } from '../../platform/haptics';
import { useAskModel } from '../think';
import type { Memory, MemoryApplies, ProfileId } from '../../core/types';

const PROFILE_TEXT: Record<ProfileId, string> = { me: '我自己', sample: '样例', test: '测试' };

export function MeScreen() {
  const state = useAppState();
  const pid = state.meta.profileId;
  return (
    <div className="screen me tab-screen">
      <header className="tab-head">
        <h1>我的</h1>
        <p className="muted">档案：{PROFILE_TEXT[pid]}</p>
      </header>
      <div className="pad">
        <Reminders />
        <Memories />
        <ModelPanel />
        <DataPanel />
        <Consents />
        <Display />
        <Profiles />
      </div>
    </div>
  );
}

// ---------- 提醒 ----------

function Reminders() {
  const { store, toast } = useApp();
  const state = useAppState();
  const r = state.reminders;
  const [sysNote, setSysNote] = useState('');
  const set = store.setReminders.bind(store);
  const sys = async (on: boolean) => {
    if (!on) return set({ system: false });
    const s = notifyState() === 'granted' ? 'granted' : await askNotify();
    if (s === 'granted') {
      set({ system: true });
      store.setConsent({ notifications: 'yes' });
      setSysNote('');
    } else {
      store.setConsent({ notifications: 'no' });
      setSysNote(s === 'unsupported' ? '这里不支持系统通知，只能在应用里提醒。' : '没有得到通知许可，只在应用里提醒。');
    }
  };
  return (
    <Section title="提醒" id="reminders" aside={<span className="small muted">{r.stoppedAll ? '已全部停止' : r.snoozedUntil && r.snoozedUntil > store.now() ? `暂停到 ${fmtWhen(r.snoozedUntil, store.now())}` : ''}</span>}>
      {r.stoppedAll ? (
        <div className="callout" id="reminders-stopped">
          <p>学习提醒已全部停止。你自己打开时，没做完的那一步照样在。</p>
          <Btn kind="secondary" id="reminders-restore" onClick={() => set({ stoppedAll: false })}>
            恢复提醒
          </Btn>
        </div>
      ) : (
        <>
          <div className="toggle-time">
            <Toggle id="rem-noon" on={r.noon.on} onChange={(v) => set({ noon: { ...r.noon, on: v } })} label="午间新课" sub="有新内容时提醒一次" />
            {r.noon.on && <input type="time" aria-label="午间新课时间" value={r.noon.time} onChange={(e) => set({ noon: { ...r.noon, time: e.target.value } })} />}
          </div>
          <div className="toggle-time">
            <Toggle id="rem-evening" on={r.evening.on} onChange={(v) => set({ evening: { ...r.evening, on: v } })} label="晚间复习" sub="只在有到期的回想时提醒" />
            {r.evening.on && <input type="time" aria-label="晚间复习时间" value={r.evening.time} onChange={(e) => set({ evening: { ...r.evening, time: e.target.value } })} />}
          </div>
          <Toggle
            id="rem-preset"
            on={r.preset.on}
            onChange={(v) => set({ preset: { ...r.preset, on: v, startDay: r.preset.startDay ?? localDay(store.now()) } })}
            label={`试用预设：隔晚 ${r.preset.time}，共 ${r.preset.total} 次`}
            sub={r.preset.on ? `已提醒 ${r.preset.used} 次` : '两周试用用的，可以不开'}
          />
          <div className="quiet-row">
            <span>安静时段</span>
            <input type="time" aria-label="安静开始" value={r.quiet.start} onChange={(e) => set({ quiet: { ...r.quiet, start: e.target.value } })} />
            <span>到</span>
            <input type="time" aria-label="安静结束" value={r.quiet.end} onChange={(e) => set({ quiet: { ...r.quiet, end: e.target.value } })} />
          </div>
          <Toggle id="rem-system" on={r.system} onChange={sys} label="系统通知" sub="应用开着（哪怕在后台）时能弹出；网页关掉就收不到" />
          {sysNote && <p className="small warn-text">{sysNote}</p>}
          <div className="row gap wrap">
            <Btn
              kind="ghost"
              id="rem-snooze"
              onClick={() => {
                store.snoozeReminders(60);
                toast({ text: '一小时内不提醒' });
              }}
            >
              一小时内别提醒
            </Btn>
            <Btn
              kind="danger"
              id="rem-stop-all"
              onClick={() => {
                store.stopAllReminders();
                toast({ text: '学习提醒已全部停止' });
              }}
            >
              全部停止
            </Btn>
          </div>
        </>
      )}
      <details className="small">
        <summary>现在的设置</summary>
        <ul>
          {describeReminders(r).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="muted">同一件事只提醒一次；点提醒直接回到那一步。只在这里提醒，不会改动你在其他应用里的任务。</p>
      </details>
    </Section>
  );
}

// ---------- 记忆 ----------

const SCOPES: Memory['scope'][] = ['collab', 'personal', 'project', 'experience'];

function Memories() {
  const { openSheet } = useApp();
  const state = useAppState();
  const all = Object.values(state.memories).sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <Section title="导师记住的事" id="memories" aside={<span className="small muted">{all.length} 条</span>}>
      <p className="small muted">只用在你自己的档案里，不跨档案、不跨账号。推测的单独标出，你可以改、停用或删。</p>
      {SCOPES.map((sc) => {
        const ms = all.filter((m) => m.scope === sc);
        return (
          <div key={sc} className="mem-group">
            <h3>{SCOPE_TEXT[sc]}</h3>
            {ms.length === 0 ? (
              <p className="small muted">还没有</p>
            ) : (
              ms.map((m) => (
                <Row
                  key={m.id}
                  id={`mem-${m.id}`}
                  title={
                    <>
                      {m.status === 'inferred' && <span className="tag">推测</span>}
                      {m.title}
                    </>
                  }
                  sub={`${STATUS_TEXT[m.status]} · ${APPLIES_TEXT[m.applies]}`}
                  onClick={() => openSheet(<MemorySheet id={m.id} />)}
                />
              ))
            )}
          </div>
        );
      })}
    </Section>
  );
}

function MemorySheet({ id }: { id: string }) {
  const { store, closeSheet, toast } = useApp();
  const state = useAppState();
  const m = state.memories[id];
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(m?.body ?? '');
  const [confirmDel, setConfirmDel] = useState(false);
  if (!m) return null;
  const revise = (patch: Partial<Memory>, reason: string) => {
    store.reviseMemory(m.id, patch, reason);
    haptic('snap');
  };
  const off = m.status === 'disabled' || m.status === 'revoked';
  return (
    <Sheet title={m.title} onClose={closeSheet} id="memory-sheet" tall>
      <p className="small muted">
        {SCOPE_TEXT[m.scope]} · {STATUS_TEXT[m.status]} · {APPLIES_TEXT[m.applies]}
      </p>
      {editing ? (
        <div>
          <textarea id="mem-body" rows={4} value={body} onChange={(e) => setBody(e.target.value)} aria-label="内容" />
          <div className="row gap">
            <Btn
              kind="primary"
              id="mem-save"
              onClick={() => {
                revise({ body: body.trim() }, '本人更正');
                setEditing(false);
              }}
            >
              保存
            </Btn>
            <Btn kind="ghost" onClick={() => setEditing(false)}>
              取消
            </Btn>
          </div>
        </div>
      ) : (
        <p>
          {m.body}{' '}
          <button type="button" className="linkish" id="mem-edit" onClick={() => setEditing(true)}>
            改
          </button>
        </p>
      )}
      <dl className="facts">
        <dt>依据</dt>
        <dd>{m.basis}</dd>
        {m.happened && (
          <>
            <dt>发生了什么</dt>
            <dd>{m.happened}</dd>
          </>
        )}
        {m.cause && (
          <>
            <dt>原因</dt>
            <dd>{m.cause}</dd>
          </>
        )}
        {m.action && (
          <>
            <dt>以后怎么做</dt>
            <dd>{m.action}</dd>
          </>
        )}
        {m.nextTrigger && (
          <>
            <dt>下次什么时候用</dt>
            <dd>{m.nextTrigger}</dd>
          </>
        )}
        {m.verify && (
          <>
            <dt>怎么验证</dt>
            <dd>{m.verify}</dd>
          </>
        )}
        {m.notApplicable && (
          <>
            <dt>不适用</dt>
            <dd>{m.notApplicable.replace(/^narrow_scope：/, '')}</dd>
          </>
        )}
      </dl>
      {m.verifications.length > 0 && (
        <details>
          <summary>用过 {m.verifications.length} 次</summary>
          <ul className="small">
            {m.verifications.map((v, i) => (
              <li key={i}>
                {fmtWhen(v.at, store.now())}：{v.note}
              </li>
            ))}
          </ul>
        </details>
      )}
      {m.revisions.length > 0 && (
        <details>
          <summary>改过 {m.revisions.length} 次</summary>
          <ul className="small">
            {m.revisions.map((r, i) => (
              <li key={i}>
                {fmtWhen(r.at, store.now())} · {r.reason}：{r.field} 从 {r.from} 改成 {r.to}
              </li>
            ))}
          </ul>
        </details>
      )}
      {m.scope === 'experience' && (
        <div className="row gap wrap" aria-label="适用范围">
          {(['session', 'project', 'user'] as MemoryApplies[]).map((a) => (
            <Chip key={a} id={`mem-applies-${a}`} selected={m.applies === a} onClick={() => revise({ applies: a, conversationId: a === 'session' ? m.conversationId ?? store.conversationId : undefined, projectId: a === 'project' ? m.projectId ?? 'p_timer' : undefined }, '本人调整适用范围')}>
              {APPLIES_TEXT[a]}
            </Chip>
          ))}
        </div>
      )}
      <div className="row gap wrap">
        {m.status === 'inferred' && (
          <>
            <Btn kind="primary" id="mem-confirm" onClick={() => revise({ status: 'confirmed' }, '本人确认')}>
              对，是这样
            </Btn>
            <Btn kind="ghost" id="mem-wrong" onClick={() => revise({ status: 'invalid' }, '本人说不对')}>
              不对
            </Btn>
          </>
        )}
        {off ? (
          <Btn kind="secondary" id="mem-enable" onClick={() => revise({ status: m.scope === 'experience' ? 'pending' : 'confirmed' }, '本人重新启用')}>
            重新启用
          </Btn>
        ) : (
          <Btn kind="ghost" id="mem-disable" onClick={() => revise({ status: 'disabled' }, '本人停用')}>
            停用
          </Btn>
        )}
        <Btn
          kind="danger"
          id="mem-delete"
          onClick={() => {
            if (!confirmDel) return setConfirmDel(true);
            store.deleteMemory(m.id);
            closeSheet();
            toast({ text: '删掉了' });
          }}
        >
          {confirmDel ? '再点一次，确定删除' : '删除'}
        </Btn>
      </div>
    </Sheet>
  );
}

// ---------- 模型 ----------

interface ReviewRow {
  text: string;
  rules: boolean;
  model: boolean | null;
  note?: string;
}

function ModelPanel() {
  const { store, platform, modelMode } = useApp();
  const state = useAppState();
  const askModel = useAskModel();
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const ctl = useRef<AbortController | null>(null);
  const saved = store.activity<{ at: number; label: string; rules: number; model: number; total: number }>('p_model_review');
  const used = state.meta.modelCallsDay === localDay(store.now()) ? state.meta.modelCalls : 0;
  const run = async () => {
    setBusy(true);
    ctl.current = new AbortController();
    const out: ReviewRow[] = [];
    for (const h of HELD_OUT) {
      if (ctl.current.signal.aborted) break;
      const def = STEPS[h.stepId];
      const input = { lesson: LESSON1.title, step: def.label, prompt: def.prompt, options: def.options, conventions: CONVENTIONS, text: h.text };
      const rules = interpret(h.text, interpretContext(h.stepId));
      const r = await askModel(interpretPrompt(input), ctl.current.signal);
      let model: boolean | null = null;
      let note = r.note;
      if (r.raw !== undefined) {
        const checked = checkInterpretation(r.raw, input, rules);
        model = checked ? matchesExpectation(checked, h) : false;
        if (!checked) note = '结果没通过核对';
      }
      out.push({ text: h.text, rules: matchesExpectation(rules, h), model, note });
      setRows([...out]);
      if (r.raw === undefined && !r.note) break; // 没同意使用
    }
    const modelOk = out.filter((x) => x.model).length;
    if (out.some((x) => x.model !== null)) store.setActivity('p_model_review', '模型复核', { at: store.now(), label: platform.model?.label ?? '', rules: out.filter((x) => x.rules).length, model: modelOk, total: out.length });
    setBusy(false);
  };
  return (
    <Section title="模型" id="model">
      <p id="model-status">
        {platform.model ? platform.model.label : '没有接上 Claude：用本机规则理解你的话，口语说法可能听不太懂。'}
        {modelMode !== 'real' && <span className="tag warn">测试模式</span>}
      </p>
      <p className="small muted">
        今天用了 {used} / {state.settings.dailyModelLimit} 次。只在你打字或口述时请它帮忙理解；对错由程序按材料判定。
      </p>
      {platform.model && (
        <details id="model-review">
          <summary>复核：它能不能听懂没见过的说法</summary>
          <p className="small">用 {HELD_OUT.length} 句开发时没用来调规则的说法，比较本机规则和 Claude 的理解。要用 {HELD_OUT.length} 次。</p>
          {saved && (
            <p className="small muted">
              上次（{fmtWhen(saved.at, store.now())}）：规则 {saved.rules}/{saved.total}，Claude {saved.model}/{saved.total}
            </p>
          )}
          {busy ? (
            <Btn kind="ghost" onClick={() => ctl.current?.abort()} id="model-review-stop">
              停下
            </Btn>
          ) : (
            <Btn kind="secondary" onClick={run} id="model-review-run">
              开始复核
            </Btn>
          )}
          {rows && (
            <table className="review">
              <thead>
                <tr>
                  <th>说法</th>
                  <th>规则</th>
                  <th>Claude</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.text}>
                    <td>{r.text}</td>
                    <td>{r.rules ? '✓' : '✕'}</td>
                    <td title={r.note}>{r.model === null ? (r.note ? '—' : '…') : r.model ? '✓' : '✕'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </details>
      )}
    </Section>
  );
}

// ---------- 数据 ----------

function DataPanel() {
  const { store, platform, toast } = useApp();
  const state = useAppState();
  const [stage, setStage] = useState<'idle' | 'confirm' | 'done'>('idle');
  const [remaining, setRemaining] = useState<number | null>(null);
  const [paste, setPaste] = useState('');
  const [importNote, setImportNote] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const day = localDay(store.now());
  const f = keyFields(state);
  const saveAs = async (name: string, data: string, type: string) => {
    const r = await saveFile(name, data, type);
    toast({ text: r === 'saved' ? `存好了：${name}` : r === 'declined' ? '没有保存' : '这里存不了文件，可以用「复制备份」' });
  };
  const restore = async (text: string) => {
    try {
      const r = await store.importJSON(text);
      setImportNote(`恢复好了：${r.fields.attempts} 次作答、${r.fields.cards} 张卡片、${r.fields.works} 件作品。${r.warnings.join(' ')}`);
      haptic('success');
    } catch (e) {
      setImportNote('这份内容恢复不了：' + (e instanceof Error ? e.message : '格式不对'));
      haptic('warn');
    }
  };
  return (
    <Section title="数据" id="data">
      <p className="small" id="data-where">
        存在：{platform.kv.label}
        {store.saving === 'error' && <span className="warn-text">（上次保存没成功，会自动再试）</span>}
      </p>
      <p className="small muted">
        现在有 {f.attempts} 次作答、{f.cards} 张卡片、{f.works} 件作品、{f.memories} 条记忆。
      </p>
      <div className="row gap wrap">
        <Btn kind="secondary" id="export-readable" onClick={() => saveAs(`十年之约-记录-${day}.txt`, exportReadable(state), 'text/plain')}>
          导出看得懂的记录
        </Btn>
        <Btn kind="secondary" id="export-backup" onClick={() => saveAs(`十年之约-备份-${day}.json`, store.exportJSON(), 'application/json')}>
          下载备份
        </Btn>
        <Btn
          kind="ghost"
          id="copy-backup"
          onClick={async () => {
            const ok = await copyText(store.exportJSON());
            toast({ text: ok ? '备份内容已复制' : '复制不了' });
          }}
        >
          复制备份
        </Btn>
      </div>
      <details id="restore">
        <summary>从备份恢复</summary>
        <p className="small muted">恢复进当前档案，会替换这个档案现有的记录。</p>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          id="restore-file"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) await restore(await readFile(file));
            if (fileRef.current) fileRef.current.value = '';
          }}
        />
        <textarea id="restore-paste" rows={3} placeholder="或者把备份内容粘贴进来" value={paste} onChange={(e) => setPaste(e.target.value)} />
        <Btn kind="ghost" id="restore-paste-go" disabled={!paste.trim()} onClick={() => restore(paste)}>
          用粘贴的内容恢复
        </Btn>
        {importNote && (
          <p className="small" id="restore-result">
            {importNote}
          </p>
        )}
      </details>
      <AnimatePresence mode="wait" initial={false}>
        {stage === 'idle' && (
          <motion.div key="idle" {...fadeIn}>
            <Btn kind="danger" id="delete-all" onClick={() => setStage('confirm')}>
              删除这个档案的全部记录
            </Btn>
          </motion.div>
        )}
        {stage === 'confirm' && (
          <motion.div key="confirm" className="callout danger" {...fadeIn}>
            <p>会删掉这个档案里所有作答、卡片、作品、记忆和设置，删了找不回来。要先下载一份备份吗？</p>
            <div className="row gap wrap">
              <Btn kind="secondary" onClick={() => saveAs(`十年之约-备份-${day}.json`, store.exportJSON(), 'application/json')}>
                先下载备份
              </Btn>
              <Btn
                kind="danger"
                id="delete-all-confirm"
                onClick={async () => {
                  const r = await store.deleteAll();
                  setRemaining(r.remaining);
                  setStage('done');
                  haptic('warn');
                }}
              >
                确定删除
              </Btn>
              <Btn kind="ghost" onClick={() => setStage('idle')}>
                不删了
              </Btn>
            </div>
          </motion.div>
        )}
        {stage === 'done' && (
          <motion.div key="done" className="callout" id="delete-result" {...fadeIn}>
            <p>{remaining === 0 ? '删完又查了一遍：这个档案里没有学习记录了。' : `删完查到还剩 ${remaining} 条，请再试一次。`}</p>
            <Btn kind="ghost" onClick={() => setStage('idle')}>
              好
            </Btn>
          </motion.div>
        )}
      </AnimatePresence>
    </Section>
  );
}

const fadeIn = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -4 }, transition: spring.soft };

// ---------- 许可 ----------

function Consents() {
  const { store, platform } = useApp();
  const state = useAppState();
  const c = state.consent;
  return (
    <Section title="许可" id="consents">
      <Toggle id="consent-model" on={c.cloudModel === 'yes'} onChange={(v) => store.setConsent({ cloudModel: v ? 'yes' : 'no' })} label="请 Claude 帮忙理解我的话" sub="只发当前这一步的题目和你刚说的一句" />
      <Toggle
        id="consent-mic"
        on={c.mic === 'yes'}
        onChange={(v) => store.setConsent({ mic: v ? 'yes' : 'no' })}
        label="口述输入"
        sub={platform.dictation ? `${platform.dictation.note}。只在按下话筒时听，不存声音。` : '这里用不了口述，可以用输入法自带的语音键。'}
      />
      <p className="small muted">
        系统通知：{c.notifications === 'yes' ? '允许' : c.notifications === 'no' ? '不允许' : '还没问过'}（在「提醒」里开关）。分享和发布：这一版没有，不会把你的内容发给别人。
      </p>
    </Section>
  );
}

// ---------- 显示 ----------

function Display() {
  const { store } = useApp();
  const state = useAppState();
  const s = state.settings;
  return (
    <Section title="显示和手感" id="display">
      <div className="seg" role="radiogroup" aria-label="动效">
        {(
          [
            ['system', '动效跟随系统'],
            ['on', '少动效'],
            ['off', '完整动效'],
          ] as const
        ).map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={s.reducedMotion === v} className={s.reducedMotion === v ? 'on' : ''} id={`motion-${v}`} onClick={() => store.setSettings({ reducedMotion: v })}>
            {l}
          </button>
        ))}
      </div>
      <div className="seg" role="radiogroup" aria-label="字号">
        {(
          [
            [1, '标准字'],
            [1.15, '大字'],
            [1.3, '特大字'],
          ] as const
        ).map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={s.textScale === v} className={s.textScale === v ? 'on' : ''} id={`text-${v}`} onClick={() => store.setSettings({ textScale: v })}>
            {l}
          </button>
        ))}
      </div>
      <Toggle id="set-haptics" on={s.haptics} onChange={(v) => store.setSettings({ haptics: v })} label="震动反馈" sub={hapticsSupported() ? '拖动、到站、定格、突破时轻轻震一下' : '这台设备或浏览器不支持震动'} />
    </Section>
  );
}

// ---------- 档案 ----------

function Profiles() {
  const { store, switchProfile, modelMode, setModelMode, toast } = useApp();
  const state = useAppState();
  const pid = state.meta.profileId;
  const offset = state.meta.clockOffsetMs;
  const H = 60 * 60 * 1000;
  return (
    <Section title="档案" id="profiles">
      <p className="small muted">三个档案的记录完全分开。样例和测试里的时间可以快进，记录会标成「模拟」，不会混进你自己的档案。</p>
      <div className="row gap wrap">
        {(['me', 'sample', 'test'] as ProfileId[]).map((p) => (
          <Chip key={p} id={`profile-${p}`} selected={pid === p} onClick={() => pid !== p && switchProfile(p)}>
            {PROFILE_TEXT[p]}
          </Chip>
        ))}
      </div>
      {pid !== 'me' && (
        <div className="callout" id="sim-tools">
          <p className="small">
            模拟时间：{offset ? `快进了 ${Math.round(offset / H)} 小时` : '和现实一致'}
          </p>
          <div className="row gap wrap">
            <Btn kind="ghost" small id="clock-30m" onClick={() => store.advanceClock(H / 2)}>
              +30 分钟
            </Btn>
            <Btn kind="ghost" small id="clock-1d" onClick={() => store.advanceClock(24 * H)}>
              +1 天
            </Btn>
            <Btn kind="ghost" small id="clock-3d" onClick={() => store.advanceClock(72 * H)}>
              +3 天
            </Btn>
            {offset !== 0 && (
              <Btn kind="quiet" small id="clock-reset" onClick={() => store.resetClock()}>
                回到现在
              </Btn>
            )}
          </div>
          {pid === 'sample' && Object.keys(state.sessions).length === 0 && (
            <Btn
              kind="secondary"
              id="seed-sample"
              onClick={() => {
                seedSample(store);
                toast({ text: '样例数据放好了：一节课、两份练习、一次隔天复测' });
              }}
            >
              放入样例数据
            </Btn>
          )}
          {pid === 'test' && (
            <div className="row gap wrap" aria-label="模型测试">
              {(
                [
                  ['real', '模型照常'],
                  ['test_timeout', '模拟超时'],
                  ['test_down', '模拟不可用'],
                  ['test_misread', '模拟听错'],
                ] as [ModelMode, string][]
              ).map(([m, l]) => (
                <Chip key={m} id={`model-mode-${m}`} selected={modelMode === m} onClick={() => setModelMode(m)}>
                  {l}
                </Chip>
              ))}
            </div>
          )}
        </div>
      )}
      {pid === 'me' && Object.keys(state.sessions).length === 0 && <Empty>你自己的档案还是空的，从「今天」开始第一课。</Empty>}
    </Section>
  );
}
