// 基础部件：按下有反馈、能被手势拖走的面板、分层收纳的导师消息、能打字也能口述的输入框。
import { AnimatePresence, motion, useDragControls, useMotionValue, useTransform, type PanInfo } from 'framer-motion';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useRef, useState, type ReactNode, type KeyboardEvent } from 'react';
import { spring } from '../motion';
import { haptic } from '../../platform/haptics';
import { pushBack } from '../back';
import type { Turn } from '../../core/types';
import { useApp, useAppState } from '../ctx';

// ---------- 图标（线条，跟随文字颜色） ----------
const P: Record<string, ReactNode> = {
  back: <path d="M15 5l-7 7 7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0014 0M12 18v3" />
    </>
  ),
  send: <path d="M5 12h13M13 6l6 6-6 6" />,
  play: <path d="M8 5l11 7-11 7z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  replay: <path d="M4 12a8 8 0 108-8H8M8 1v6h6" />,
  straight: <path d="M3 7c4 0 4 10 9 10s5-10 9-10M3 20h18" />,
  graph: <path d="M4 4v16h16M7 16l4-6 3 3 5-8" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </>
  ),
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" />,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  today: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  notes: <path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5" />,
  progress: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  me: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </>
  ),
  flag: <path d="M6 21V4M6 4h11l-2 4 2 4H6" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  trash: <path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13" />,
  plus: <path d="M12 5v14M5 12h14" />,
  chevron: <path d="M9 6l6 6-6 6" />,
  part: (
    <>
      <path d="M7 4h10l3 5-3 5H7L4 9z" />
      <circle cx="12" cy="9" r="2" />
    </>
  ),
  cart: (
    <>
      <rect x="3" y="7" width="18" height="9" rx="2" />
      <circle cx="7.5" cy="18" r="1.8" />
      <circle cx="16.5" cy="18" r="1.8" />
    </>
  ),
};

export function Icon({ name, size = 22, stroke = 2 }: { name: keyof typeof P | string; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  );
}

// ---------- 水波：从手指按下的地方散开（安卓原生的按压手感） ----------
let rippleSeq = 0;
export function useRipple() {
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number; r: number }[]>([]);
  const start = (e: ReactPointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const r = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));
    const id = ++rippleSeq;
    setRipples((rs) => [...rs.slice(-3), { id, x, y, r }]);
  };
  const node = (
    <span className="ripples" aria-hidden="true">
      {ripples.map((rp) => (
        <motion.span
          key={rp.id}
          className="ripple"
          style={{ left: rp.x - rp.r, top: rp.y - rp.r, width: rp.r * 2, height: rp.r * 2 }}
          initial={{ scale: 0.08, opacity: 0.2 }}
          animate={{ scale: 1, opacity: 0 }}
          transition={{ scale: { type: 'spring', stiffness: 140, damping: 24 }, opacity: { duration: 0.7, delay: 0.15, ease: 'easeOut' } }}
          onAnimationComplete={() => setRipples((rs) => rs.filter((x) => x.id !== rp.id))}
        />
      ))}
    </span>
  );
  return { start, node };
}

// ---------- 按下有反馈的按钮 ----------
type BtnKind = 'primary' | 'secondary' | 'ghost' | 'quiet' | 'danger';
export function Btn(props: {
  children: ReactNode;
  onClick?: () => void;
  kind?: BtnKind;
  disabled?: boolean;
  id?: string;
  label?: string;
  wide?: boolean;
  small?: boolean;
  type?: 'button' | 'submit';
  className?: string;
  haptic?: false;
}) {
  const rp = useRipple();
  return (
    <motion.button
      id={props.id}
      type={props.type ?? 'button'}
      className={['btn', `btn-${props.kind ?? 'secondary'}`, props.wide ? 'wide' : '', props.small ? 'small' : '', props.className ?? ''].join(' ')}
      disabled={props.disabled}
      aria-label={props.label}
      whileTap={props.disabled ? undefined : { scale: 0.96 }}
      transition={spring.press}
      onPointerDown={(e) => {
        if (props.disabled) return;
        rp.start(e);
        if (props.haptic !== false) haptic('tap');
      }}
      onClick={props.onClick}
    >
      {rp.node}
      {props.children}
    </motion.button>
  );
}

export function IconBtn(props: { icon: string; label: string; onClick?: () => void; id?: string; active?: boolean; disabled?: boolean; size?: number }) {
  const rp = useRipple();
  return (
    <motion.button
      id={props.id}
      type="button"
      className={'iconbtn' + (props.active ? ' on' : '')}
      aria-label={props.label}
      title={props.label}
      aria-pressed={props.active}
      disabled={props.disabled}
      whileTap={{ scale: 0.88 }}
      transition={spring.press}
      onPointerDown={(e) => {
        if (props.disabled) return;
        rp.start(e);
        haptic('tap');
      }}
      onClick={props.onClick}
    >
      {rp.node}
      <Icon name={props.icon} size={props.size ?? 22} />
    </motion.button>
  );
}

/** 可选项：长度一致的“药丸”，选中后有墨迹填充 */
export function Chip(props: { children: ReactNode; onClick?: () => void; selected?: boolean; disabled?: boolean; id?: string; tone?: 'opt' | 'act'; layoutId?: string }) {
  const rp = useRipple();
  return (
    <motion.button
      id={props.id}
      type="button"
      className={['chip', props.tone === 'act' ? 'chip-act' : 'chip-opt', props.selected ? 'sel' : ''].join(' ')}
      disabled={props.disabled}
      aria-pressed={props.selected}
      whileTap={{ scale: 0.95 }}
      transition={spring.press}
      onPointerDown={(e) => {
        if (props.disabled) return;
        rp.start(e);
        haptic('tap');
      }}
      onClick={props.onClick}
      layout="position"
      layoutId={props.layoutId}
    >
      {rp.node}
      <span className="chip-text">{props.children}</span>
    </motion.button>
  );
}

// ---------- 底部面板：拖住往下甩就关，返回手势也能关 ----------
export function Sheet(props: { title?: string; children: ReactNode; onClose?: () => void; id?: string; tall?: boolean }) {
  const { closeSheet } = useApp();
  const close = props.onClose ?? closeSheet;
  const y = useMotionValue(0);
  const dim = useTransform(y, [0, 400], [1, 0]);
  const controls = useDragControls();
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const remove = pushBack(() => closeRef.current());
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => {
      remove();
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  const onEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 110 || info.velocity.y > 650) {
      haptic('snap');
      close();
    }
  };
  return (
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label={props.title} id={props.id}>
      <motion.div className="sheet-dim" style={{ opacity: dim }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
      <motion.div
        className={'sheet' + (props.tall ? ' tall' : '')}
        style={{ y }}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={spring.sheet}
        drag="y"
        dragListener={false}
        dragControls={controls}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.04, bottom: 0.9 }}
        onDragEnd={onEnd}
      >
        <div className="sheet-grip" onPointerDown={(e) => controls.start(e)} style={{ touchAction: 'none' }}>
          <span />
        </div>
        {props.title && (
          <div className="sheet-head" onPointerDown={(e) => controls.start(e)} style={{ touchAction: 'none' }}>
            <h2>{props.title}</h2>
            <IconBtn icon="close" label="关闭" onClick={close} />
          </div>
        )}
        <div className="sheet-body">{props.children}</div>
      </motion.div>
    </div>
  );
}

// ---------- 导师消息：主线一句，推导/图示/出处/延伸收在下面，随时展开 ----------
export function Layers({ layers }: { layers: { title: string; body: string }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="layers">
      <div className="layer-tabs">
        {layers.map((l, i) => (
          <motion.button
            key={l.title}
            type="button"
            className={'layer-tab' + (open === i ? ' on' : '')}
            onClick={() => {
              haptic('tap');
              setOpen(open === i ? null : i);
            }}
            whileTap={{ scale: 0.95 }}
            aria-expanded={open === i}
          >
            {l.title}
          </motion.button>
        ))}
      </div>
      <AnimatePresence initial={false}>
        {open !== null && (
          <motion.div key={open} className="layer-body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.soft}>
            <p>{layers[open].body}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function TurnView({ turn, onTranscribed, transcribed, layoutId, delay = 0 }: { turn: Turn; onTranscribed?: () => void; transcribed?: boolean; layoutId?: string; delay?: number }) {
  const mine = turn.who === 'me';
  return (
    <motion.div
      layout="position"
      layoutId={layoutId}
      // 我的话从下方输入处浮上来；导师的回话晚半拍从左边浮出，像真的在回应
      initial={layoutId ? false : mine ? { opacity: 0, y: 22, scale: 0.94 } : { opacity: 0, y: 12, x: -6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, x: 0, scale: 1 }}
      transition={{ ...spring.soft, delay }}
      style={{ originX: mine ? 1 : 0, originY: 1 }}
      className={['turn', mine ? 'me' : 'tutor', turn.tone ? `tone-${turn.tone}` : ''].join(' ')}
    >
      <p>{turn.text}</p>
      {turn.layers && <Layers layers={turn.layers} />}
      {mine && onTranscribed && (
        <button type="button" className={'mini-link' + (transcribed ? ' on' : '')} onClick={onTranscribed}>
          {transcribed ? '已标为照着念的 · 撤回' : '这句其实是我照着念的'}
        </button>
      )}
    </motion.div>
  );
}

// ---------- 输入框：打字、口述都行；输入法拼字时按回车不会误发 ----------
export function Composer(props: {
  initial?: string;
  placeholder: string;
  onDraft?: (text: string) => void;
  onSend: (text: string, via: 'typed' | 'dictated') => void;
  busy?: boolean;
  id?: string;
  autoFocus?: boolean;
}) {
  const { platform, store, openSheet, closeSheet, toast } = useApp();
  const state = useAppState();
  const [text, setText] = useState(props.initial ?? '');
  const [partial, setPartial] = useState('');
  const [listening, setListening] = useState(false);
  const dictated = useRef(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  }, [text, partial]);

  const onDraft = useRef(props.onDraft);
  onDraft.current = props.onDraft;
  const change = (v: string) => {
    setText(v);
    if (props.onDraft) {
      clearTimeout(draftTimer.current);
      draftTimer.current = setTimeout(() => {
        draftTimer.current = undefined;
        onDraft.current?.(v);
      }, 350);
    }
  };
  /** 还没存的草稿立刻存：点别的按钮（先停、离开）或这个输入框消失时，半句话不能丢 */
  const flushDraft = () => {
    if (draftTimer.current === undefined) return;
    clearTimeout(draftTimer.current);
    draftTimer.current = undefined;
    onDraft.current?.(textRef.current);
  };
  useEffect(() => flushDraft, []);

  const send = () => {
    const v = (textRef.current + (partial ? partial : '')).trim();
    if (!v || props.busy) return;
    clearTimeout(draftTimer.current);
    draftTimer.current = undefined;
    props.onSend(v, dictated.current ? 'dictated' : 'typed');
    setText('');
    setPartial('');
    dictated.current = false;
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // 输入法正在拼字（isComposing / 229）时的回车是选字，不是发送
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      send();
    }
  };

  const startMic = () => {
    const d = platform.dictation;
    if (!d) return;
    if (listening) {
      void d.stop();
      return;
    }
    if (state.consent.mic === 'unasked') {
      openSheet(
        <Sheet title="用语音输入？">
          <p>按下话筒后，你说的话会被转成文字填进输入框，你可以先改再发。{d.note}。</p>
          <p className="muted">录音只用来转文字，不会单独保存声音。随时可以在「我的 › 许可」关掉。</p>
          <div className="row gap">
            <Btn kind="primary" onClick={() => { store.setConsent({ mic: 'yes' }); closeSheet(); }}>好，可以用</Btn>
            <Btn kind="ghost" onClick={() => { store.setConsent({ mic: 'no' }); closeSheet(); toast({ text: '好的，用打字或输入法自带的语音键都行' }); }}>不用</Btn>
          </div>
        </Sheet>,
      );
      return;
    }
    d.start({
      onPartial: (t) => setPartial(t),
      onFinal: (t) => {
        dictated.current = true;
        setPartial('');
        change((textRef.current ? textRef.current : '') + t);
      },
      onState: (s, reason) => {
        setListening(s === 'listening');
        if (s === 'listening') haptic('snap');
        if (s === 'idle' && reason === 'not-allowed') toast({ text: '没有拿到话筒权限，可以继续打字' });
      },
    }).catch((e: { code?: string }) => {
      setListening(false);
      if (e?.code === 'not_granted') {
        store.setConsent({ mic: 'no' });
        toast({ text: '没有获准用话筒，继续打字就好' });
      }
    });
  };

  const micOk = !!platform.dictation && state.consent.mic !== 'no';
  return (
    <div className={'composer' + (listening ? ' listening' : '')}>
      <textarea
        id={props.id}
        ref={ref}
        rows={1}
        value={text + (partial ? partial : '')}
        placeholder={props.placeholder}
        onChange={(e) => change(e.target.value)}
        onBlur={flushDraft}
        onKeyDown={onKey}
        aria-label={props.placeholder}
        autoFocus={props.autoFocus}
        enterKeyHint="send"
      />
      {micOk && (
        <motion.button type="button" className={'mic' + (listening ? ' on' : '')} aria-label={listening ? '停止口述' : '口述'} onClick={startMic} whileTap={{ scale: 0.9 }}>
          {listening && <motion.span className="mic-ring" animate={{ scale: [1, 1.5], opacity: [0.5, 0] }} transition={{ repeat: Infinity, duration: 1.2 }} />}
          <Icon name="mic" />
        </motion.button>
      )}
      <motion.button
        type="button"
        className="send"
        aria-label="发送"
        disabled={!(text + partial).trim() || props.busy}
        onClick={send}
        whileTap={{ scale: 0.9 }}
        onPointerDown={() => haptic('tap')}
      >
        <Icon name="send" />
      </motion.button>
    </div>
  );
}

export function Section(props: { title: string; children: ReactNode; aside?: ReactNode; id?: string }) {
  return (
    <section className="section" id={props.id}>
      <div className="section-head">
        <h2>{props.title}</h2>
        {props.aside}
      </div>
      {props.children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

/** 一行可点的条目 */
export function Row(props: { title: ReactNode; sub?: ReactNode; onClick?: () => void; right?: ReactNode; id?: string }) {
  const rp = useRipple();
  return (
    <motion.button
      type="button"
      id={props.id}
      className="row-item"
      onClick={props.onClick}
      whileTap={props.onClick ? { scale: 0.985 } : undefined}
      transition={spring.press}
      onPointerDown={(e) => {
        if (!props.onClick) return;
        rp.start(e);
        haptic('tap');
      }}
    >
      {rp.node}
      <span className="row-main">
        <span className="row-title">{props.title}</span>
        {props.sub && <span className="row-sub">{props.sub}</span>}
      </span>
      {props.right ?? (props.onClick ? <Icon name="chevron" size={18} /> : null)}
    </motion.button>
  );
}

export function Toggle(props: { on: boolean; onChange: (v: boolean) => void; label: string; id?: string; sub?: string }) {
  const [pressed, setPressed] = useState(false);
  return (
    <label className="toggle" htmlFor={props.id} onPointerDown={() => setPressed(true)} onPointerUp={() => setPressed(false)} onPointerLeave={() => setPressed(false)} onPointerCancel={() => setPressed(false)}>
      <span className="row-main">
        <span className="row-title">{props.label}</span>
        {props.sub && <span className="row-sub">{props.sub}</span>}
      </span>
      <input
        id={props.id}
        type="checkbox"
        role="switch"
        checked={props.on}
        onChange={(e) => {
          haptic('snap');
          props.onChange(e.target.checked);
        }}
      />
      <span className="switch" aria-hidden="true">
        {/* 按住时圆钮被压扁拉长，松手弹回；切换时带一点回弹 */}
        <motion.span className="knob" layout animate={{ width: pressed ? 31 : 24 }} transition={{ layout: { type: 'spring', stiffness: 520, damping: 26 }, width: spring.press }} />
      </span>
    </label>
  );
}
