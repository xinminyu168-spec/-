// 送料小车模拟：位置只由数据决定（路程 = 速度 × 时间，到终点为止），画面只是把它画出来。

export interface Pt {
  x: number;
  y: number;
}

type Seg =
  | { kind: 'line'; a: Pt; b: Pt; len: number }
  | { kind: 'arc'; c: Pt; r: number; a0: number; a1: number; len: number };

export interface Route {
  segs: Seg[];
  length: number; // 像素
  meters: number;
  d: string; // SVG path
}

function line(a: Pt, b: Pt): Seg {
  return { kind: 'line', a, b, len: Math.hypot(b.x - a.x, b.y - a.y) };
}
function arc(c: Pt, r: number, a0: number, a1: number): Seg {
  return { kind: 'arc', c, r, a0, a1, len: Math.abs(a1 - a0) * r };
}

function build(segs: Seg[], meters: number): Route {
  const length = segs.reduce((s, g) => s + g.len, 0);
  let d = '';
  segs.forEach((g, i) => {
    if (g.kind === 'line') {
      if (i === 0) d += `M${g.a.x.toFixed(2)},${g.a.y.toFixed(2)}`;
      d += `L${g.b.x.toFixed(2)},${g.b.y.toFixed(2)}`;
    } else {
      const end = { x: g.c.x + g.r * Math.cos(g.a1), y: g.c.y + g.r * Math.sin(g.a1) };
      const sweep = g.a1 > g.a0 ? 1 : 0;
      d += `A${g.r},${g.r} 0 0 ${sweep} ${end.x.toFixed(2)},${end.y.toFixed(2)}`;
    }
  });
  return { segs, length, meters, d };
}

/** 沿路线走 s 像素后的点和朝向 */
export function pointAt(route: Route, s: number): Pt & { angle: number } {
  let rest = Math.max(0, Math.min(route.length, s));
  for (const g of route.segs) {
    if (rest <= g.len || g === route.segs[route.segs.length - 1]) {
      const f = g.len === 0 ? 0 : Math.min(1, rest / g.len);
      if (g.kind === 'line') {
        return {
          x: g.a.x + (g.b.x - g.a.x) * f,
          y: g.a.y + (g.b.y - g.a.y) * f,
          angle: Math.atan2(g.b.y - g.a.y, g.b.x - g.a.x),
        };
      }
      const a = g.a0 + (g.a1 - g.a0) * f;
      const dir = g.a1 > g.a0 ? 1 : -1;
      return { x: g.c.x + g.r * Math.cos(a), y: g.c.y + g.r * Math.sin(a), angle: a + (dir * Math.PI) / 2 };
    }
    rest -= g.len;
  }
  return { x: 0, y: 0, angle: 0 };
}

/** 按“米”取点：米数按本路线的真实总长换算 */
export function pointAtMeters(route: Route, m: number) {
  return pointAt(route, (m / route.meters) * route.length);
}

// ---------- 场景几何（viewBox 360×220） ----------
export const VIEW = { w: 360, h: 220 };
export const START: Pt = { x: 40, y: 62 };
export const END: Pt = { x: 320, y: 62 };
const PX_PER_M = (END.x - START.x) / 12; // 甲路线是 12 米直线

/** 下绕的 U 形路线：中心线总长精确等于 meters 米；offset>0 往外偏（并行车道） */
function detour(meters: number, offset = 0, radius = 16): Route {
  const target = meters * PX_PER_M;
  const w = END.x - START.x;
  // 中心线总长 = 2(h - r) + πr + (w - 2r)
  const h = (target - w + 4 * radius - Math.PI * radius) / 2;
  const r = radius + offset;
  const x0 = START.x - offset;
  const x1 = END.x + offset;
  const y0 = START.y;
  const yb = y0 + h + offset;
  const segs: Seg[] = [
    line({ x: x0, y: y0 }, { x: x0, y: yb - r }),
    arc({ x: x0 + r, y: yb - r }, r, Math.PI, Math.PI / 2),
    line({ x: x0 + r, y: yb }, { x: x1 - r, y: yb }),
    arc({ x: x1 - r, y: yb - r }, r, Math.PI / 2, 0),
    line({ x: x1, y: yb - r }, { x: x1, y: y0 }),
  ];
  return build(segs, meters);
}

function straight(a: Pt, b: Pt, meters: number): Route {
  return build([line(a, b)], meters);
}

export interface Cart {
  id: 'A' | 'B';
  name: string;
  meters: number;
  speed: number; // 米/秒
  route: Route;
  straightRoute: Route;
}

export interface Scene {
  id: 'original' | 'variant';
  carts: [Cart, Cart];
  tMax: number;
  /** 拉直后每米多少像素（两车共用同一比例，比较才公平） */
  straightScale: number;
}

const STRAIGHT_X0 = 40;
const STRAIGHT_W = 280;

function straightLane(meters: number, y: number, maxMeters: number): Route {
  const scale = STRAIGHT_W / maxMeters;
  return straight({ x: STRAIGHT_X0, y }, { x: STRAIGHT_X0 + meters * scale, y }, meters);
}

export function makeScene(id: 'original' | 'variant'): Scene {
  if (id === 'original') {
    const A: Cart = {
      id: 'A',
      name: '甲',
      meters: 12,
      speed: 2,
      route: straight(START, END, 12),
      straightRoute: straightLane(12, 92, 20),
    };
    const B: Cart = {
      id: 'B',
      name: '乙',
      meters: 20,
      speed: 2.5,
      route: detour(20),
      straightRoute: straightLane(20, 150, 20),
    };
    return { id, carts: [A, B], tMax: 10, straightScale: STRAIGHT_W / 20 };
  }
  // 同一条 20 米路线：两条并行车道，各自按自己的车道长度换算米数
  const A: Cart = {
    id: 'A',
    name: '甲',
    meters: 20,
    speed: 2,
    route: detour(20, 6),
    straightRoute: straightLane(20, 92, 20),
  };
  const B: Cart = {
    id: 'B',
    name: '乙',
    meters: 20,
    speed: 2.5,
    route: detour(20, -6),
    straightRoute: straightLane(20, 150, 20),
  };
  return { id, carts: [A, B], tMax: 12, straightScale: STRAIGHT_W / 20 };
}

export function metersAt(cart: Pick<Cart, 'meters' | 'speed'>, t: number): number {
  return Math.min(cart.meters, Math.max(0, cart.speed * t));
}

export function arrivalTime(cart: Pick<Cart, 'meters' | 'speed'>): number {
  return cart.meters / cart.speed;
}

/** 弯路与拉直之间插值：p=0 原路线，p=1 拉直 */
export function cartPoint(cart: Cart, m: number, p: number) {
  const a = pointAtMeters(cart.route, m);
  if (p <= 0) return a;
  const b = pointAtMeters(cart.straightRoute, m);
  if (p >= 1) return b;
  return {
    x: a.x + (b.x - a.x) * p,
    y: a.y + (b.y - a.y) * p,
    angle: a.angle + (b.angle - a.angle) * p,
  };
}

/** 形变过程中的路线折线（按米取样，保证刻度与车同步） */
export function morphPath(cart: Cart, p: number, samples = 64): string {
  if (p <= 0.001) return cart.route.d;
  if (p >= 0.999) return cart.straightRoute.d;
  let d = '';
  for (let i = 0; i <= samples; i++) {
    const pt = cartPoint(cart, (cart.meters * i) / samples, p);
    d += `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(2)},${pt.y.toFixed(2)}`;
  }
  return d;
}

/** 第 t 秒的读数（给定格、给文字说明、给测试） */
export function readout(scene: Scene, t: number) {
  return scene.carts.map((c) => {
    const m = metersAt(c, t);
    return { id: c.id, name: c.name, meters: m, left: c.meters - m, arrived: m >= c.meters - 1e-9, arriveAt: arrivalTime(c) };
  });
}
