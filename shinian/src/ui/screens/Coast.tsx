// 海边观察：俯视看到的是水色；剖面是“测出来”的水深。先说看到的，再放小旗猜，最后测一测对照。
import { useEffect, useMemo, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useMotionValueEvent, useTransform } from 'framer-motion';
import { useApp, useAppState } from '../ctx';
import { goBack } from '../router';
import { Btn, Chip, Composer, IconBtn, TurnView } from '../components/kit';
import { COAST_LENGTH, COAST_LABELS, HEAD_DEPTH, breaksAt, depthAt, firstDeeperThan, waterColor, type CoastState } from '../../core/coast';
import { haptic } from '../../platform/haptics';
import { scrollToLatest } from '../scroll';

const W = 360;
const STRIP_H = 110;
const SAND = 36; // 左边沙滩宽度（像素）
const xm = (m: number) => SAND + (m / COAST_LENGTH) * (W - SAND - 6);

/** 俯视图：颜色只由水深和海底决定 */
export function CoastStrip({ compact, labels, children }: { compact?: boolean; labels?: boolean; children?: React.ReactNode }) {
  const slices = useMemo(() => Array.from({ length: COAST_LENGTH }, (_, i) => ({ x: i, c: waterColor(i + 0.5) })), []);
  return (
    <div className={'coast-strip' + (compact ? ' compact hero-art' : '')}>
      <svg viewBox={`0 0 ${W} ${STRIP_H}`} role="img" aria-label="海边俯视图：左边是沙滩，往右是海">
        <rect x="0" y="0" width={SAND + 2} height={STRIP_H} className="sand" />
        {slices.map((s) => (
          <rect key={s.x} x={xm(s.x)} y="0" width={(W - SAND - 6) / COAST_LENGTH + 0.6} height={STRIP_H} fill={`rgb(${s.c.join(',')})`} />
        ))}
        {/* 沙坝上的白浪：一直在动，是“实际运动”的证据 */}
        <motion.path
          d={`M${xm(78)},4 Q${xm(80)},30 ${xm(79)},55 T${xm(80)},106`}
          className="foam"
          animate={{ x: [0, 3, 0], opacity: [0.9, 0.5, 0.9] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        />
        {labels &&
          COAST_LABELS.map((l) => (
            <text key={l.text} x={xm(l.x)} y={STRIP_H - 8} textAnchor="middle" className="coast-lbl">
              {l.text}
            </text>
          ))}
        {!compact && [0, 20, 40, 60, 80, 100, 120].map((m) => (
          <text key={m} x={xm(m)} y="12" textAnchor="middle" className="coast-m">
            {m}
          </text>
        ))}
        {children}
      </svg>
      <span className="coast-note">模拟材料 · 不是真实海域</span>
    </div>
  );
}

export function CoastScreen() {
  const { store, toast } = useApp();
  useAppState();
  const st: CoastState = store.coast();
  const flagM = useMotionValue(st.guessX ?? 30);
  const [flagLabel, setFlagLabel] = useState(Math.round(flagM.get()));
  const stripRef = useRef<HTMLDivElement>(null);
  const measured = st.stage === 'measured';
  const showProfile = measured || st.delegated;
  const sweep = useMotionValue(showProfile ? 1 : 0);
  const clipW = useTransform(sweep, (v) => v * W);

  useEffect(() => {
    if (showProfile && sweep.get() < 1) animate(sweep, 1, { duration: 1.4, ease: [0.3, 0, 0.2, 1] });
  }, [showProfile]);

  useMotionValueEvent(flagM, 'change', (v) => {
    const r = Math.round(v);
    if (r !== flagLabel) {
      if (r % 5 === 0) haptic('tick');
      setFlagLabel(r);
    }
  });

  const dragFlag = (clientX: number) => {
    const el = stripRef.current?.querySelector('svg');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * W;
    flagM.set(Math.max(0, Math.min(COAST_LENGTH, ((px - SAND) / (W - SAND - 6)) * COAST_LENGTH)));
  };
  const dragging = useRef(false);
  const talk = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollToLatest(talk.current, false);
  }, [st.turns.length, st.stage, st.paused]);

  const measure = () => {
    haptic('success');
    store.coastGuess(flagM.get());
    toast({ text: '这次观察记成了作品，在笔记里' });
  };

  return (
    <div className="screen coast">
      <header className="topbar">
        <IconBtn icon="back" label="返回" onClick={() => goBack()} id="coast-back" />
        <div className="topbar-title">
          <strong>海边：水会怎么变？</strong>
          <span className="sub">{st.stage === 'observe' ? '先说看到的' : st.stage === 'guess' ? '放小旗猜一猜' : '测出来对照'}</span>
        </div>
      </header>
      <div className="coast-body">
        <div
          ref={stripRef}
          className="coast-stage"
          onPointerDown={(e) => {
            if (st.stage !== 'guess') return;
            dragging.current = true;
            (e.target as Element).setPointerCapture?.(e.pointerId);
            dragFlag(e.clientX);
          }}
          onPointerMove={(e) => dragging.current && dragFlag(e.clientX)}
          onPointerUp={() => (dragging.current = false)}
          style={{ touchAction: st.stage === 'guess' ? 'none' : 'auto' }}
        >
          <CoastStrip labels={showProfile}>
            {(st.stage === 'guess' || st.guessX !== undefined) && <Flag m={flagM} />}
          </CoastStrip>
          {st.stage === 'guess' && (
            <div className="flag-read" id="flag-read">
              小旗：离岸 <b>{flagLabel}</b> 米 <span className="muted">（左右拖）</span>
            </div>
          )}
          <div className={'profile' + (showProfile ? ' on' : '')}>
            <svg viewBox={`0 0 ${W} 120`} role="img" aria-label="测得的水深剖面">
              <defs>
                <clipPath id="sweep">
                  <motion.rect x="0" y="0" height="120" style={{ width: clipW }} />
                </clipPath>
              </defs>
              <g clipPath="url(#sweep)">
                <path d={profilePath()} className="seabed" />
                <line x1={SAND} x2={W - 6} y1={dy(HEAD_DEPTH)} y2={dy(HEAD_DEPTH)} className="headline" />
                <text x={W - 8} y={dy(HEAD_DEPTH) - 4} textAnchor="end" className="coast-m">
                  没过头顶 {HEAD_DEPTH} 米
                </text>
                <circle cx={xm(firstDeeperThan(HEAD_DEPTH))} cy={dy(HEAD_DEPTH)} r="4.5" className="hit" />
                {st.guessX !== undefined && <line x1={xm(st.guessX)} x2={xm(st.guessX)} y1="8" y2="116" className="guessline" />}
              </g>
              {!showProfile && (
                <text x={W / 2} y="64" textAnchor="middle" className="coast-m">
                  水深还没测
                </text>
              )}
            </svg>
            {showProfile && <ProbeReadout />}
          </div>
        </div>

        <div className="lesson-talk" ref={talk}>
          <div className="dialog">
            {st.turns.slice(-4).map((t) => (
              <TurnView key={t.id} turn={t} />
            ))}
          </div>
          {st.paused ? (
            <div className="answer-area paused">
              <p>停在这里了。图和你说过的话都留着。</p>
              <Btn kind="primary" onClick={() => store.coastResume()}>接着</Btn>
            </div>
          ) : (
            <div className="answer-area">
              {st.stage === 'guess' && (
                <Btn kind="primary" wide id="coast-measure" onClick={measure}>
                  测一测
                </Btn>
              )}
              {st.stage !== 'measured' && <Composer id="coast-input" placeholder={st.stage === 'observe' ? '说一句你看到的' : '想说什么都行'} onSend={(v) => store.coastSay(v)} />}
              <div className="quick">
                {st.stage === 'observe' && (
                  <Chip tone="act" id="coast-blank" onClick={() => store.coastSay('脑子空白')}>
                    脑子空白
                  </Chip>
                )}
                {!st.delegated && (
                  <Chip tone="act" id="coast-delegate" onClick={() => store.coastSay('你来查')}>
                    你来查
                  </Chip>
                )}
                <Chip tone="act" onClick={() => store.coastSay('先停')}>先停</Chip>
                {st.stage === 'measured' && (
                  <Chip tone="act" onClick={() => store.coastRestart()}>
                    重新观察一次
                  </Chip>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const dy = (d: number) => 10 + (d / 7) * 104;

function profilePath() {
  let d = `M0,${dy(0)}L${SAND},${dy(0)}`;
  for (let m = 0; m <= COAST_LENGTH; m += 1) d += `L${xm(m).toFixed(1)},${dy(depthAt(m)).toFixed(1)}`;
  d += `L${W},${dy(depthAt(COAST_LENGTH))}L${W},120L0,120Z`;
  return d;
}

function Flag({ m }: { m: ReturnType<typeof useMotionValue<number>> }) {
  const x = useTransform(m, (v) => xm(v));
  return (
    <motion.g style={{ x }} className="flag">
      <line x1="0" x2="0" y1="18" y2="96" />
      <path d="M0,18 L18,24 L0,30 Z" />
      <circle cx="0" cy="96" r="3" />
    </motion.g>
  );
}

/** 剖面上拖动读数（测完之后） */
function ProbeReadout() {
  const [m, setM] = useState(firstDeeperThan(HEAD_DEPTH));
  const last = useRef(depthAt(m));
  return (
    <div className="probe">
      <input
        type="range"
        min={0}
        max={COAST_LENGTH}
        step={1}
        value={m}
        aria-label="沿剖面移动测深点"
        id="coast-probe"
        onChange={(e) => {
          const v = Number(e.target.value);
          const d = depthAt(v);
          if (Math.floor(d * 2) !== Math.floor(last.current * 2)) haptic('tick');
          last.current = d;
          setM(v);
        }}
      />
      <span>
        离岸 <b>{m}</b> 米：水深 <b>{depthAt(m).toFixed(1)}</b> 米 {breaksAt(m) ? '· 浪在这里碎' : ''}
      </span>
    </div>
  );
}

