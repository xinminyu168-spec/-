// 课堂实验台：两条路线、两辆小车、时间刻度。小车的位置只由数据决定（路程 = 速度 × 时间）。
// 可以发车、暂停、拖动时间（松手有惯性，停在整秒）、拉直两条路比长短、看路程—时间图，
// 还能把零件直接拖到一辆车的路线上，当作“派这辆车”。
import { animate, AnimatePresence, motion, useMotionValue, useMotionValueEvent, type AnimationPlaybackControls, type MotionValue } from 'framer-motion';
import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { makeScene, metersAt, arrivalTime, cartPoint, morphPath, END, START, VIEW, type Cart } from '../../core/sim';
import { haptic } from '../../platform/haptics';
import { PLAY_SPEED, spring } from '../motion';
import { Icon, IconBtn, useRipple } from '../components/kit';

export interface BenchApi {
  /** 匀速播放到某一秒；freeze=true 时到点定格并给出标注 */
  playTo(target: number, opts?: { freeze?: boolean; from?: number }): Promise<void>;
  stop(): void;
}

interface Props {
  scene: 'original' | 'variant';
  t: MotionValue<number>;
  straight: MotionValue<number>;
  freezeAt?: number;
  locked: boolean;
  interactive?: boolean;
  showTools?: boolean;
  onPreview?: () => void;
  onScrubEnd?: (t: number) => void;
  dispatch?: { onDrop: (cart: 'A' | 'B') => void; disabled?: boolean };
  /** 零件派给了哪辆车：装在那辆车上一起跑 */
  loaded?: 'A' | 'B' | null;
  reduced: boolean;
  id?: string;
}

/** 橡皮筋：越拖越沉，最多拖出 c 像素 */
const rubber = (d: number, c: number) => Math.sign(d) * (1 - 1 / ((Math.abs(d) * 0.55) / c + 1)) * c;

const fmt = (n: number) => (Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1));

function remainPath(c: Cart, m: number, p: number) {
  const n = 24;
  let d = '';
  for (let i = 0; i <= n; i++) {
    const pt = cartPoint(c, m + ((c.meters - m) * i) / n, p);
    d += `${i ? 'L' : 'M'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }
  return d;
}

export const Bench = forwardRef<BenchApi, Props>(function Bench(props, ref) {
  const scene = useMemo(() => makeScene(props.scene), [props.scene]);
  const { t, straight } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const routeRefs = [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)];
  const roadRefs = [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)];
  const cartRefs = [useRef<SVGGElement>(null), useRef<SVGGElement>(null)];
  const nameRefs = [useRef<SVGTextElement>(null), useRef<SVGTextElement>(null)];
  const tickRefs = [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)];
  const crumbRefs = [useRef<SVGGElement>(null), useRef<SVGGElement>(null)];
  const remainRef = useRef<SVGPathElement>(null);
  const remainLabel = useRef<SVGTextElement>(null);
  const dotsId = 'dots' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clockRef = useRef<HTMLSpanElement>(null);
  const readRefs = [useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null)];
  const anim = useRef<AnimationPlaybackControls | null>(null);
  const [playing, setPlaying] = useState(false);
  const [graph, setGraph] = useState(false);
  const [isStraight, setIsStraight] = useState(straight.get() > 0.5);
  const [arrived, setArrived] = useState<Record<string, boolean>>({});
  const [frozen, setFrozen] = useState(false);
  const [hot, setHot] = useState<'A' | 'B' | null>(null);
  const lastT = useRef(t.get());

  const draw = useCallback(() => {
    const tv = t.get();
    const p = straight.get();
    scene.carts.forEach((c, i) => {
      const m = metersAt(c, tv);
      const pt = cartPoint(c, m, p);
      cartRefs[i].current?.setAttribute('transform', `translate(${pt.x.toFixed(2)},${pt.y.toFixed(2)}) rotate(${((pt.angle * 180) / Math.PI).toFixed(1)})`);
      nameRefs[i].current?.setAttribute('x', (pt.x - Math.cos(pt.angle) * 9).toFixed(1));
      nameRefs[i].current?.setAttribute('y', (pt.y - Math.sin(pt.angle) * 9 + 4).toFixed(1));
      const d = morphPath(c, p);
      routeRefs[i].current?.setAttribute('d', d);
      roadRefs[i].current?.setAttribute('d', d);
      // 每 2 米一个刻度，跟着路线一起变形
      let ticks = '';
      for (let mm = 2; mm < c.meters; mm += 2) {
        const a = cartPoint(c, mm, p);
        const nx = -Math.sin(a.angle) * 4;
        const ny = Math.cos(a.angle) * 4;
        ticks += `M${(a.x - nx).toFixed(1)},${(a.y - ny).toFixed(1)}L${(a.x + nx).toFixed(1)},${(a.y + ny).toFixed(1)}`;
      }
      tickRefs[i].current?.setAttribute('d', ticks);
      // 每过一整秒，在车走到的地方留一个点：点距就是每秒走的路，快慢一眼看出
      const crumbs = crumbRefs[i].current?.children;
      if (crumbs) {
        const at = arrivalTime(c);
        for (let k = 0; k < crumbs.length; k++) {
          const sec = k + 1;
          const el = crumbs[k] as SVGCircleElement;
          const q = cartPoint(c, metersAt(c, sec), p);
          el.setAttribute('cx', q.x.toFixed(1));
          el.setAttribute('cy', q.y.toFixed(1));
          el.classList.toggle('on', tv >= sec - 1e-6 && sec < at - 1e-6);
        }
      }
      cartRefs[i].current?.classList.toggle('arrived', m >= c.meters - 1e-9);
      const r = readRefs[i].current;
      if (r) r.textContent = m >= c.meters - 1e-9 ? `${c.name} 已到` : `${c.name} ${fmt(m)} 米 · 还差 ${fmt(c.meters - m)} 米`;
    });
    if (clockRef.current) clockRef.current.textContent = fmt(tv);
    // 定格标注：没到的那辆还差多少
    const fz = props.freezeAt !== undefined && Math.abs(tv - props.freezeAt) < 0.02;
    const lag = scene.carts.find((c) => metersAt(c, tv) < c.meters - 1e-9);
    if (fz && lag && remainRef.current && remainLabel.current) {
      const m = metersAt(lag, tv);
      remainRef.current.setAttribute('d', remainPath(lag, m, p));
      const mid = cartPoint(lag, m + (lag.meters - m) / 2, p);
      // 标注放在剩余路程旁边，靠右时放到左侧，拉直时放在上方，不出画面
      const flat = p > 0.5;
      const nearRight = mid.x > VIEW.w * 0.62;
      remainLabel.current.setAttribute('text-anchor', flat ? 'middle' : nearRight ? 'end' : 'start');
      remainLabel.current.setAttribute('x', (flat ? mid.x : nearRight ? mid.x - 12 : mid.x + 12).toFixed(1));
      remainLabel.current.setAttribute('y', (flat ? mid.y - 10 : mid.y + 4).toFixed(1));
      remainLabel.current.textContent = `${lag.name}还差 ${fmt(lag.meters - m)} 米`;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, props.freezeAt]);

  useLayoutEffect(draw, [draw]);
  useMotionValueEvent(straight, 'change', draw);
  useMotionValueEvent(t, 'change', (v) => {
    draw();
    const prev = lastT.current;
    lastT.current = v;
    // 每过一个整秒轻触一下；到达时重一点
    if (Math.floor(v) !== Math.floor(prev) && !props.reduced) haptic('tick');
    for (const c of scene.carts) {
      const at = arrivalTime(c);
      if (prev < at - 1e-6 && v >= at - 1e-6) {
        haptic('arrive');
        setArrived((a) => ({ ...a, [c.id]: true }));
      }
      if (v < at - 1e-6 && arrived[c.id]) setArrived((a) => ({ ...a, [c.id]: false }));
    }
    const fz = props.freezeAt !== undefined && Math.abs(v - props.freezeAt) < 0.02;
    if (fz !== frozen) setFrozen(fz);
  });

  useEffect(() => {
    // 场景切换（换条件）：回到起点
    setArrived({});
    lastT.current = t.get();
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.scene]);

  useEffect(() => {
    const v = t.get();
    setFrozen(props.freezeAt !== undefined && Math.abs(v - props.freezeAt) < 0.02);
    const a: Record<string, boolean> = {};
    for (const c of scene.carts) a[c.id] = v >= arrivalTime(c) - 1e-6;
    setArrived(a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.freezeAt, scene]);

  const stop = useCallback(() => {
    anim.current?.stop();
    anim.current = null;
    setPlaying(false);
  }, []);

  const playTo = useCallback(
    (target: number, opts: { freeze?: boolean; from?: number } = {}) => {
      stop();
      if (opts.from !== undefined) t.set(opts.from);
      const from = t.get();
      const to = Math.max(0, Math.min(scene.tMax, target));
      if (Math.abs(to - from) < 0.001) return Promise.resolve();
      setPlaying(true);
      const c = animate(t, to, { duration: props.reduced ? Math.abs(to - from) / (PLAY_SPEED * 2) : Math.abs(to - from) / PLAY_SPEED, ease: 'linear' });
      anim.current = c;
      return c.then(() => {
        if (anim.current === c) {
          anim.current = null;
          setPlaying(false);
          if (opts.freeze) haptic('freeze');
        }
      });
    },
    [scene.tMax, stop, t, props.reduced],
  );

  useImperativeHandle(ref, () => ({ playTo, stop }), [playTo, stop]);

  const toggleStraight = () => {
    const next = !isStraight;
    setIsStraight(next);
    haptic('snap');
    animate(straight, next ? 1 : 0, props.reduced ? { duration: 0 } : spring.morph);
  };

  // ---------- 拖动时间：跟手，松手带惯性，停在整秒；拖过头有橡皮筋；没作答时拖不动、会被顶回来 ----------
  const trackRef = useRef<HTMLDivElement>(null);
  const lockRef = useRef<HTMLDivElement>(null);
  const over = useMotionValue(0);
  const [grab, setGrab] = useState(false);
  const drag = useRef<{ mode: 'scrub' | 'resist'; x0: number; samples: { x: number; time: number }[] } | null>(null);
  const rawFromX = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    return { t: ((clientX - r.left) / r.width) * scene.tMax, left: r.left, right: r.right };
  };
  const follow = (clientX: number) => {
    const { t: raw, left, right } = rawFromX(clientX);
    t.set(Math.max(0, Math.min(scene.tMax, raw)));
    const px = clientX < left ? clientX - left : clientX > right ? clientX - right : 0;
    over.set(rubber(px, 30));
  };
  const onDown = (e: React.PointerEvent) => {
    if (props.interactive === false) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    if (props.locked) {
      drag.current = { mode: 'resist', x0: e.clientX, samples: [] };
      haptic('warn');
      if (lockRef.current && !props.reduced) animate(lockRef.current, { x: [0, -7, 7, -5, 5, -2, 0] }, { duration: 0.45 });
      return;
    }
    stop();
    setGrab(true);
    haptic('tap');
    drag.current = { mode: 'scrub', x0: e.clientX, samples: [{ x: e.clientX, time: performance.now() }] };
    follow(e.clientX);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.mode === 'resist') {
      over.set(rubber(e.clientX - d.x0, 12));
      return;
    }
    d.samples.push({ x: e.clientX, time: performance.now() });
    if (d.samples.length > 6) d.samples.shift();
    follow(e.clientX);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setGrab(false);
    animate(over, 0, { type: 'spring', stiffness: 600, damping: 30 });
    if (!d || d.mode === 'resist') return;
    const s = d.samples;
    const a = s[0];
    const b = s[s.length - 1];
    const dt = (b.time - a.time) / 1000;
    const w = trackRef.current!.getBoundingClientRect().width;
    const v = dt > 0 ? ((b.x - a.x) / w) * scene.tMax / dt : 0; // 模拟秒 / 真实秒
    const settle = (end: number) => props.onScrubEnd?.(end);
    if (props.reduced) {
      const end = Math.round(t.get());
      t.set(end);
      settle(end);
      return;
    }
    const c = animate(t, t.get(), {
      type: 'inertia',
      velocity: v,
      power: 0.25,
      timeConstant: 240,
      modifyTarget: (x) => Math.round(x),
      min: 0,
      max: scene.tMax,
      bounceStiffness: 400,
      bounceDamping: 30,
    });
    anim.current = c;
    void c.then(() => {
      haptic('snap');
      settle(Math.round(t.get()));
    });
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (props.locked) return;
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    stop();
    const next = Math.max(0, Math.min(scene.tMax, Math.round(t.get()) + step));
    t.set(next);
    props.onScrubEnd?.(next);
  };

  // ---------- 把零件拖到路线上 = 派这辆车 ----------
  const toSvg = (cx: number, cy: number) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const pt = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return { x: pt.x, y: pt.y };
  };
  const nearest = (cx: number, cy: number): 'A' | 'B' | null => {
    const q = toSvg(cx, cy);
    if (!q) return null;
    let best: 'A' | 'B' | null = null;
    let bestD = 30;
    for (const c of scene.carts) {
      for (let i = 4; i <= 60; i++) {
        const pt = cartPoint(c, (c.meters * i) / 60, straight.get());
        const d = Math.hypot(pt.x - q.x, pt.y - q.y);
        if (d < bestD) {
          bestD = d;
          best = c.id;
        }
      }
    }
    return best;
  };

  const tickCount = scene.tMax;
  const showArrivals = !props.locked;

  return (
    <div className={'bench' + (frozen ? ' frozen' : '')} id={props.id}>
      <div className="bench-head">
        <div className="clock" aria-live="off">
          第 <span ref={clockRef} className="num">0</span> 秒{props.showTools !== false && <span className="speed"> · 播放 {PLAY_SPEED} 倍速</span>}
        </div>
        <div className="reads">
          {scene.carts.map((c, i) => (
            <span key={c.id} ref={readRefs[i]} className={'read read-' + c.id} />
          ))}
        </div>
      </div>
      <div className="stage">
        <svg ref={svgRef} viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} className="scene" role="img" aria-label={props.scene === 'original' ? '甲走 12 米直路，乙走 20 米弯路，同一起点和终点' : '两车走同一条 20 米的路'}>
          <defs>
            <pattern id={dotsId} width="12" height="12" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="0.9" className="dot" />
            </pattern>
          </defs>
          <rect width={VIEW.w} height={VIEW.h} fill={`url(#${dotsId})`} />
          {scene.carts.map((c, i) => (
            <g key={c.id} className={'route route-' + c.id + (hot === c.id ? ' hot' : '')}>
              <path ref={roadRefs[i]} className="road" />
              <path ref={routeRefs[i]} className="lane" />
              <path ref={tickRefs[i]} className="ticks" />
            </g>
          ))}
          {/* 起点与终点 */}
          <g className="station">
            <rect x={START.x - 30} y={START.y - 40} width="34" height="18" rx="4" />
            <text x={START.x - 13} y={START.y - 27} textAnchor="middle">零件架</text>
            <rect x={END.x - 18} y={START.y - 40} width="40" height="18" rx="4" />
            <text x={END.x + 2} y={START.y - 27} textAnchor="middle">装配台</text>
            <circle cx={START.x} cy={START.y} r="4" />
            <circle cx={END.x} cy={END.y} r="5" className="goal" />
          </g>
          {/* 路线上的数据标注 */}
          {props.scene === 'original' ? (
            <g className="labels">
              <text x="180" y="54" textAnchor="middle" className="lbl lbl-A">甲 · 12 米 · 6 秒</text>
              <text x="180" y={START.y + 125} textAnchor="middle" className="lbl lbl-B">乙 · 20 米 · 8 秒</text>
            </g>
          ) : (
            <g className="labels">
              <text x="180" y={START.y + 138} textAnchor="middle" className="lbl">同一条路 · 20 米</text>
            </g>
          )}
          {scene.carts.map((c, i) => (
            <g key={c.id} ref={crumbRefs[i]} className={'crumbs crumbs-' + c.id} aria-hidden="true">
              {Array.from({ length: Math.ceil(scene.tMax) }, (_, k) => (
                <circle key={k} r="2.6" className="crumb" />
              ))}
            </g>
          ))}
          <path ref={remainRef} pathLength={1} className={'remain' + (frozen ? ' on' : '')} />
          <text ref={remainLabel} className={'remain-lbl' + (frozen ? ' on' : '')} />
          {scene.carts.map((c, i) => (
            <g key={c.id} ref={cartRefs[i]} className={'cart cart-' + c.id}>
              <rect x="-20" y="-7" width="20" height="14" rx="3.5" className="body" />
              <rect x="-7" y="-5.5" width="5" height="11" rx="1.5" className="cab" />
              <AnimatePresence>
                {props.loaded === c.id && (
                  <motion.path
                    key="cargo"
                    className="cargo"
                    d="M-16,-3.6 L-10.4,-3.6 L-8.4,0 L-10.4,3.6 L-16,3.6 L-18,0 Z"
                    initial={{ scale: 2.6, opacity: 0, y: -16 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.3, opacity: 0 }}
                    transition={spring.stamp}
                    style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                  />
                )}
              </AnimatePresence>
            </g>
          ))}
          {scene.carts.map((c, i) => (
            <text key={c.id} ref={nameRefs[i]} className={'cart-name cart-name-' + c.id} textAnchor="middle">
              {c.name}
            </text>
          ))}
          {/* 到达时在终点旁边标出用时 */}
          <AnimatePresence>
            {showArrivals &&
              scene.carts.map((c, i) =>
                arrived[c.id] ? (
                  <motion.text
                    key={c.id + 'at'}
                    x={END.x - 10}
                    y={i === 0 ? END.y - 14 : END.y + 24}
                    textAnchor="end"
                    className={'arrive-badge arrive-' + c.id}
                    initial={{ opacity: 0, scale: 0.6, y: i === 0 ? 6 : -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    transition={spring.stamp}
                    style={{ transformBox: 'fill-box', transformOrigin: 'right center' }}
                  >
                    {c.name} {fmt(arrivalTime(c))} 秒到
                  </motion.text>
                ) : null,
              )}
          </AnimatePresence>
          {/* 到达时终点泛起一圈 */}
          <AnimatePresence>
            {scene.carts.map((c) =>
              arrived[c.id] && !props.reduced ? (
                <motion.circle key={c.id + 'ring'} cx={END.x} cy={END.y} r="6" className={'ring ring-' + c.id} initial={{ scale: 1, opacity: 0.9 }} animate={{ scale: 4, opacity: 0 }} transition={{ duration: 0.8, ease: 'easeOut' }} style={{ transformOrigin: `${END.x}px ${END.y}px` }} />
              ) : null,
            )}
          </AnimatePresence>
        </svg>
        <AnimatePresence>
          {frozen && (
            <motion.div className="freeze-stamp" initial={{ opacity: 0, scale: 1.3, rotate: -6 }} animate={{ opacity: 1, scale: 1, rotate: -3 }} exit={{ opacity: 0 }} transition={spring.stamp}>
              暂停 · 第 {props.freezeAt} 秒
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {frozen && !props.reduced && <motion.div className="shutter" initial={{ opacity: 0.45 }} animate={{ opacity: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} />}
        </AnimatePresence>
        {props.dispatch && !props.dispatch.disabled && props.interactive !== false && (
          <PartToken svgRef={svgRef} nearest={nearest} onHot={setHot} onDrop={props.dispatch.onDrop} />
        )}
      </div>
      {props.showTools !== false && (
        <>
          <div className={'scrub' + (props.locked ? ' locked' : '')}>
            <IconBtn
              icon={playing ? 'pause' : t.get() >= scene.tMax - 0.01 ? 'replay' : 'play'}
              label={playing ? '暂停' : '发车'}
              id="bench-play"
              disabled={props.locked || props.interactive === false}
              onClick={() => {
                if (playing) stop();
                else void playTo(scene.tMax, { from: t.get() >= scene.tMax - 0.01 ? 0 : undefined });
              }}
            />
            <div
              ref={trackRef}
              className={'track' + (grab ? ' grab' : '')}
              role="slider"
              tabIndex={props.locked ? -1 : 0}
              aria-label="时间"
              aria-valuemin={0}
              aria-valuemax={scene.tMax}
              aria-valuenow={Math.round(t.get())}
              aria-disabled={props.locked}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onKeyDown={onKey}
              style={{ touchAction: 'none' }}
            >
              {Array.from({ length: tickCount + 1 }, (_, i) => (
                <span key={i} className={'tick' + (i % 2 === 0 ? ' major' : '')} style={{ left: `${(i / tickCount) * 100}%` }}>
                  {i % 2 === 0 && <em>{i}</em>}
                </span>
              ))}
              {showArrivals &&
                scene.carts.map((c) => (
                  <span key={c.id} className={'arr arr-' + c.id} style={{ left: `${(arrivalTime(c) / tickCount) * 100}%` }} title={`${c.name}到达`} />
                ))}
              <ThumbFollower t={t} tMax={scene.tMax} over={over} />
              {props.locked && (
                <div className="lock-note" ref={lockRef}>
                  <Icon name="lock" size={16} /> 先作答，再拖动看结果
                </div>
              )}
            </div>
          </div>
          <div className="bench-tools">
            <Tool on={isStraight} onClick={toggleStraight} id="bench-straight">
              <Icon name="straight" size={18} /> {isStraight ? '恢复路线' : '拉直比一比'}
            </Tool>
            <Tool on={graph} onClick={() => setGraph(!graph)} disabled={props.locked} id="bench-graph">
              <Icon name="graph" size={18} /> 路程—时间图
            </Tool>
            {props.locked && props.onPreview && (
              <Tool onClick={props.onPreview} id="bench-preview">
                <Icon name="play" size={16} /> 先看演示
              </Tool>
            )}
          </div>
          <AnimatePresence initial={false}>
            {graph && !props.locked && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.soft} style={{ overflow: 'hidden' }}>
                <Graph scene={scene} t={t} onScrub={(v) => { stop(); t.set(v); }} onScrubEnd={props.onScrubEnd} />
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </div>
  );
});

function ThumbFollower({ t, tMax, over }: { t: MotionValue<number>; tMax: number; over: MotionValue<number> }) {
  const ref = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const place = () => {
    const v = t.get();
    if (ref.current) {
      ref.current.style.left = `${(v / tMax) * 100}%`;
      ref.current.style.transform = `translateX(${over.get().toFixed(1)}px)`;
    }
    if (tip.current) tip.current.textContent = `${fmt(Math.round(v * 10) / 10)} 秒`;
  };
  useLayoutEffect(place);
  useMotionValueEvent(t, 'change', place);
  useMotionValueEvent(over, 'change', place);
  return (
    <span ref={ref} className="thumb-wrap">
      <span className="thumb-tip" ref={tip} />
      <span className="thumb" />
    </span>
  );
}

/** 实验台工具按钮：按下有水波和回弹 */
function Tool(props: { children: React.ReactNode; on?: boolean; onClick: () => void; disabled?: boolean; id?: string }) {
  const rp = useRipple();
  return (
    <motion.button
      type="button"
      className={'tool' + (props.on ? ' on' : '')}
      aria-pressed={props.on}
      disabled={props.disabled}
      id={props.id}
      whileTap={props.disabled ? undefined : { scale: 0.94 }}
      transition={spring.press}
      onPointerDown={(e) => {
        if (props.disabled) return;
        rp.start(e);
        haptic('tap');
      }}
      onClick={props.onClick}
    >
      {rp.node}
      <span className="tool-in">{props.children}</span>
    </motion.button>
  );
}

// ---------- 路程—时间图：光标和小车同步，也能在图上拖 ----------
function Graph({ scene, t, onScrub, onScrubEnd }: { scene: ReturnType<typeof makeScene>; t: MotionValue<number>; onScrub: (v: number) => void; onScrubEnd?: (v: number) => void }) {
  const W = 340;
  const H = 150;
  const x0 = 34;
  const y0 = 128;
  const xs = (s: number) => x0 + (s / scene.tMax) * (W - x0 - 12);
  const ys = (m: number) => y0 - (m / 20) * (y0 - 14);
  const cursor = useRef<SVGLineElement>(null);
  const dots = [useRef<SVGCircleElement>(null), useRef<SVGCircleElement>(null)];
  const svg = useRef<SVGSVGElement>(null);
  const place = (v: number) => {
    cursor.current?.setAttribute('x1', String(xs(v)));
    cursor.current?.setAttribute('x2', String(xs(v)));
    scene.carts.forEach((c, i) => {
      dots[i].current?.setAttribute('cx', String(xs(v)));
      dots[i].current?.setAttribute('cy', String(ys(metersAt(c, v))));
    });
  };
  useLayoutEffect(() => place(t.get()));
  useMotionValueEvent(t, 'change', place);
  const fromEvent = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    return Math.max(0, Math.min(scene.tMax, ((sx - x0) / (W - x0 - 12)) * scene.tMax));
  };
  const down = useRef(false);
  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${W} ${H}`}
      className="graph"
      role="img"
      aria-label="路程—时间图：横轴是秒，纵轴是米"
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => {
        down.current = true;
        (e.target as Element).setPointerCapture?.(e.pointerId);
        onScrub(fromEvent(e));
      }}
      onPointerMove={(e) => down.current && onScrub(fromEvent(e))}
      onPointerUp={() => {
        down.current = false;
        onScrubEnd?.(t.get());
      }}
    >
      <path d={`M${x0},10V${y0}H${W - 8}`} className="axis" />
      {Array.from({ length: scene.tMax + 1 }, (_, s) =>
        s % 2 === 0 ? (
          <text key={s} x={xs(s)} y={y0 + 14} textAnchor="middle" className="ax-l">
            {s}
          </text>
        ) : null,
      )}
      {[0, 10, 20].map((m) => (
        <text key={m} x={x0 - 6} y={ys(m) + 4} textAnchor="end" className="ax-l">
          {m}
        </text>
      ))}
      <text x={W - 10} y={y0 - 4} textAnchor="end" className="ax-l">秒</text>
      <text x={x0 + 4} y={12} className="ax-l">米</text>
      {scene.carts.map((c, i) => {
        const at = arrivalTime(c);
        return (
          <g key={c.id} className={'gline gline-' + c.id}>
            {/* 打开时两条线从原点一笔画出来 */}
            <motion.path d={`M${xs(0)},${ys(0)}L${xs(at)},${ys(c.meters)}L${xs(scene.tMax)},${ys(c.meters)}`} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ type: 'spring', stiffness: 60, damping: 18, delay: 0.1 + i * 0.18 }} />
            <motion.text x={xs(at) + 4} y={ys(c.meters) - 6} className="ax-l" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.soft, delay: 0.55 + i * 0.18 }}>
              {c.name} {fmt(at)} 秒到
            </motion.text>
          </g>
        );
      })}
      <line ref={cursor} y1={10} y2={y0} className="cursor" />
      {scene.carts.map((c, i) => (
        <circle key={c.id} ref={dots[i]} r="4" className={'gdot gdot-' + c.id} />
      ))}
    </svg>
  );
}

// ---------- 零件：按住拖到一条路线上 ----------
function PartToken(props: { svgRef: React.RefObject<SVGSVGElement | null>; nearest: (x: number, y: number) => 'A' | 'B' | null; onHot: (c: 'A' | 'B' | null) => void; onDrop: (c: 'A' | 'B') => void }) {
  const hotRef = useRef<'A' | 'B' | null>(null);
  const [sent, setSent] = useState(false);
  return (
    <motion.div
      className="part"
      drag={!sent}
      dragSnapToOrigin={!sent}
      dragElastic={0.6}
      dragMomentum={false}
      whileDrag={{ scale: 1.18 }}
      whileTap={{ scale: 1.1 }}
      onDragStart={() => haptic('tap')}
      onDrag={(_, info) => {
        const h = props.nearest(info.point.x - window.scrollX, info.point.y - window.scrollY);
        if (h !== hotRef.current) {
          hotRef.current = h;
          props.onHot(h);
          if (h) haptic('snap');
        }
      }}
      onDragEnd={() => {
        const h = hotRef.current;
        props.onHot(null);
        hotRef.current = null;
        if (h) {
          setSent(true);
          haptic('success');
          props.onDrop(h);
          setTimeout(() => setSent(false), 600);
        }
      }}
      aria-label="零件：按住拖到一条路线上，就是派那辆车"
      role="button"
      tabIndex={-1}
      animate={sent ? { scale: 0.2, opacity: 0 } : { scale: 1, opacity: 1 }}
      transition={spring.soft}
    >
      <Icon name="part" size={18} />
      <span>零件</span>
    </motion.div>
  );
}
