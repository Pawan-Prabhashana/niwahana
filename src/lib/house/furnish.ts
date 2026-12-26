import { type Building, type Rect, wallLength } from './geometry';
import type { Room } from './types';

export type Item =
  | 'bed' | 'wardrobe' | 'desk' | 'sofa' | 'tv' | 'coffee' | 'dining' | 'counter' | 'fridge' | 'toilet' | 'basin' | 'shower' | 'shelf' | 'table' | 'bench';
/** x, y is the centre. turn is in quarter turns; at 0 the back of the item is towards the rear wall. */
export interface Furniture {
  item: Item;
  x: number;
  y: number;
  w: number;
  d: number;
  turn: Turn;
  /** A kitchen counter under a window has no cupboard above it. */
  underWindow?: boolean;
}
type Turn = 0 | 1 | 2 | 3;
interface Spot {
  f: Furniture;
  rect: Rect;
  score: number;
}

/** Items higher than a window sill. They never stand in front of a window, not even from the wall beside it. */
export const TALL: Item[] = ['wardrobe', 'fridge', 'shelf', 'tv'];
/** Every size to try, largest first: width along the wall, then depth. A dining set includes its chairs. */
const SIZES: Record<Item, [number, number][]> = {
  bed: [[1.5, 2], [1.2, 1.95], [0.95, 1.95]],
  wardrobe: [[1.4, 0.6], [1.1, 0.6], [0.8, 0.55]],
  desk: [[1, 0.55]],
  sofa: [[2, 0.85], [1.7, 0.85], [1.4, 0.8]],
  tv: [[1.5, 0.4], [1.2, 0.4]],
  coffee: [[0.9, 0.5]],
  dining: [[1.4, 1.35]],
  counter: [[2.2, 0.6], [1.8, 0.6], [1.5, 0.6], [1.2, 0.6]],
  fridge: [[0.7, 0.7], [0.6, 0.65]],
  toilet: [[0.5, 0.7]],
  basin: [[0.5, 0.42]],
  shower: [[0.85, 0.85], [0.75, 0.75]],
  shelf: [[1.8, 0.45], [1.4, 0.45], [1, 0.4]],
  table: [[1.4, 0.6]],
  bench: [[1.4, 0.5]],
};
/** The two items placed first, together, so one never takes the only good wall from the other. Then the rest, with the smallest room each belongs in. */
const WANT: Record<Room['kind'], { pair: [Item, Item] | []; rest: [Item, number][] }> = {
  bedroom: { pair: ['wardrobe', 'bed'], rest: [['desk', 11]] },
  living: { pair: [], rest: [['dining', 15]] },
  dining: { pair: [], rest: [['dining', 0], ['shelf', 8]] },
  kitchen: { pair: ['fridge', 'counter'], rest: [] },
  bathroom: { pair: [], rest: [['toilet', 0], ['shower', 3.2], ['basin', 0]] },
  veranda: { pair: [], rest: [['bench', 3]] },
  store: { pair: [], rest: [['shelf', 0]] },
  shop: { pair: [], rest: [['shelf', 0], ['table', 0]] },
};

const hit = (a: Rect, c: Rect) => a.x < c.x + c.w - 0.01 && c.x < a.x + a.w - 0.01 && a.y < c.y + c.d - 0.01 && c.y < a.y + a.d - 0.01;
const pad = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, d: r.d + 2 * m });
/** The direction an item faces. */
export const FACES: Record<Turn, [number, number]> = { 0: [0, 1], 1: [-1, 0], 2: [0, -1], 3: [1, 0] };

type Point = [number, number];
/** True when a straight line between two points passes through a rectangle. */
export function cuts([a, c]: [Point, Point], r: Rect): boolean {
  let [t0, t1] = [0, 1];
  for (const k of [0, 1] as const) {
    const [lo, hi] = k ? [r.y, r.y + r.d] : [r.x, r.x + r.w];
    const d = c[k] - a[k];
    if (Math.abs(d) < 1e-9) {
      if (a[k] <= lo || a[k] >= hi) return false;
      continue;
    }
    const [u, v] = [(lo - a[k]) / d, (hi - a[k]) / d];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t1 - t0 > 0.001;
}

/** What a room leaves free for furniture. */
export interface Limits {
  free: Rect;
  /** Space each door needs to open and to walk through. */
  doors: Rect[];
  /** A point just inside each door. */
  entries: [number, number][];
  /** Space in front of each window. Tall items stay out of it. */
  windows: { rect: Rect; side: Turn; sill: number }[];
  /** Lines from the way in to each window. Nothing tall should cut one, or the room feels blocked and dark. */
  views: [Point, Point][];
  /** The first steps into the room from each door, where a tall item would leave only a narrow gap. */
  arrivals: Rect[];
}
export function limitsOf(r: Room, b: Building): Limits {
  const wall = 0.12;
  const out: Limits = { free: { x: r.x + wall, y: r.y + wall, w: r.w - 2 * wall, d: r.d - 2 * wall }, doors: [], entries: [], windows: [], views: [], arrivals: [] };
  const ways: Point[] = [];
  const panes: Point[] = [];
  for (const w of b.walls) {
    if (w.floor !== r.floor || (w.a !== r.id && w.b !== r.id)) continue;
    // The room lies below or right of the wall when it is the wall's b side.
    const into = w.b === r.id ? 1 : -1;
    for (const o of w.openings) {
      const c = w.from + o.at;
      const half = o.width / 2;
      if (o.kind === 'door') {
        const reach = 0.95;
        out.doors.push(w.dir === 'h' ? { x: c - half - 0.05, y: w.line - reach, w: o.width + 0.1, d: 2 * reach } : { x: w.line - reach, y: c - half - 0.05, w: 2 * reach, d: o.width + 0.1 });
        out.entries.push(w.dir === 'h' ? [c, w.line + into * 0.45] : [w.line + into * 0.45, c]);
        const steps = 1.55;
        const from = into > 0 ? w.line : w.line - steps;
        out.arrivals.push(w.dir === 'h' ? { x: c - half - 0.1, y: from, w: o.width + 0.2, d: steps } : { x: from, y: c - half - 0.1, w: steps, d: o.width + 0.2 });
        if (o.room === r.id) ways.push(w.dir === 'h' ? [c, w.line + into * 0.1] : [w.line + into * 0.1, c]);
      } else {
        const deep = 1;
        const from = into > 0 ? w.line : w.line - deep;
        out.windows.push({ rect: w.dir === 'h' ? { x: c - half - 0.2, y: from, w: o.width + 0.4, d: deep } : { x: from, y: c - half - 0.2, w: deep, d: o.width + 0.4 }, side: w.dir === 'h' ? (into > 0 ? 0 : 2) : into > 0 ? 3 : 1, sill: o.sill });
        for (const t of [-0.4, 0, 0.4]) panes.push(w.dir === 'h' ? [c + t * o.width, w.line + into * 0.1] : [w.line + into * 0.1, c + t * o.width]);
      }
    }
  }
  for (const a of ways) for (const c of panes) out.views.push([a, c]);
  return out;
}

/** The floor of a room as small squares, marked free or taken by furniture for someone walking. */
function floorGrid(q: Limits, items: Rect[], body = 0.22) {
  const step = 0.15;
  const nx = Math.max(1, Math.ceil(q.free.w / step));
  const ny = Math.max(1, Math.ceil(q.free.d / step));
  const at = (i: number, j: number): Point => [q.free.x + (i + 0.5) * step, q.free.y + (j + 0.5) * step];
  const taken = (x: number, y: number, m = body) => items.some((r) => x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.d + m);
  const cell = ([x, y]: Point) => Math.max(0, Math.min(ny - 1, Math.floor((y - q.free.y) / step))) * nx + Math.max(0, Math.min(nx - 1, Math.floor((x - q.free.x) / step)));
  /** Every square that can be reached, with the square it was reached from. */
  const reach = (from: Point) => {
    const back = new Int32Array(nx * ny).fill(-1);
    const queue = [cell(from)];
    back[queue[0]] = queue[0];
    for (let k = 0; k < queue.length; k++) {
      const c = queue[k];
      const [i, j] = [c % nx, Math.floor(c / nx)];
      for (const [a, d] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        const n = d * nx + a;
        if (a < 0 || d < 0 || a >= nx || d >= ny || back[n] >= 0 || taken(...at(a, d))) continue;
        back[n] = c;
        queue.push(n);
      }
    }
    return { back, queue };
  };
  return { cell, reach, taken, point: (c: number) => at(c % nx, Math.floor(c / nx)) };
}

/** True when a person can walk between all the doors of a room around the furniture. */
export function canPass(q: Limits, items: Rect[]): boolean {
  if (q.entries.length < 2 || !items.length) return true;
  const g = floorGrid(q, items);
  const { back } = g.reach(q.entries[0]);
  return q.entries.every((e) => back[g.cell(e)] >= 0);
}

/** Corners to turn at when walking from one point of a room to another without touching the furniture. */
function around(q: Limits, items: Rect[], from: Point, to: Point): Point[] {
  const free = (a: Point, c: Point) => {
    const n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.08);
    for (let i = 1; i < n; i++) if (g.taken(a[0] + ((c[0] - a[0]) * i) / n, a[1] + ((c[1] - a[1]) * i) / n, 0.18)) return false;
    return true;
  };
  const g = floorGrid(q, items);
  if (free(from, to)) return [];
  const { back } = g.reach(from);
  const end = g.cell(to);
  if (back[end] < 0) return [];
  const steps: Point[] = [to];
  for (let c = end; back[c] !== c; c = back[c]) steps.push(g.point(c));
  steps.push(from);
  steps.reverse();
  const out: Point[] = [];
  for (let i = 0; i < steps.length - 1; ) {
    let j = steps.length - 1;
    while (j > i + 1 && !free(steps[i], steps[j])) j--;
    if (j < steps.length - 1) out.push(steps[j]);
    i = j;
  }
  return out;
}

/** The free spot nearest the middle of a room that can be reached from its door. */
function standing(q: Limits, items: Rect[]): Point {
  const mid: Point = [q.free.x + q.free.w / 2, q.free.y + q.free.d / 2];
  const g = floorGrid(q, items);
  let best = q.entries[0] ?? mid;
  let far = Infinity;
  for (const c of g.reach(q.entries[0] ?? mid).queue) {
    const p = g.point(c);
    const d = Math.hypot(p[0] - mid[0], p[1] - mid[1]);
    if (d < far && !g.taken(p[0], p[1], 0.3)) [best, far] = [p, d];
  }
  return best;
}

/** Puts simple furniture in a room the way people really use it, so a family can judge its size. */
export function furnish(r: Room, b: Building): Furniture[] {
  const q = limitsOf(r, b);
  const { free } = q;
  const out: Spot[] = [];
  const inside = (c: Rect) => c.x >= free.x - 0.001 && c.y >= free.y - 0.001 && c.x + c.w <= free.x + free.w + 0.001 && c.y + c.d <= free.y + free.d + 0.001;
  /**
   * Items as tall as a person must also leave the view to the windows and the first steps into the room open.
   * 0 is fine. A small room may have to accept a slim part of the view, which costs points. Infinity is never allowed.
   */
  const awkward = (item: Item, rect: Rect): number => {
    if (!['wardrobe', 'fridge', 'shelf'].includes(item)) return 0;
    const near = q.arrivals.some((c) => hit(rect, c));
    const lost = q.views.filter((v) => cuts(v, rect)).length / (q.views.length || 1);
    if (item === 'wardrobe' && near) return Infinity;
    return lost > (item === 'fridge' ? 0.34 : 0.17) ? Infinity : lost * 12 + (near ? 4 : 0);
  };
  const allowed = (item: Item, rect: Rect) => inside(rect) && !q.doors.some((c) => hit(rect, c)) && !(TALL.includes(item) && q.windows.some((c) => hit(rect, c.rect)));
  const rectOf = (x: number, y: number, w: number, d: number, turn: Turn): Rect => { const [bw, bd] = turn % 2 ? [d, w] : [w, d]; return { x: x - bw / 2, y: y - bd / 2, w: bw, d: bd }; };
  const make = (item: Item, x: number, y: number, w: number, d: number, turn: Turn, score: number): Spot => ({ f: { item, x, y, w, d, turn }, rect: rectOf(x, y, w, d, turn), score });

  /** Every allowed place against a wall. Larger sizes come first and score better. */
  const spots = (item: Item, sizes = SIZES[item]): Spot[] => {
    const list: Spot[] = [];
    sizes.forEach(([w, d], size) => {
      for (const turn of [0, 1, 2, 3] as const) {
        const [bw, bd] = turn % 2 ? [d, w] : [w, d];
        const along = turn % 2 ? free.d - bd : free.w - bw;
        if (along < 0 || bw > free.w || bd > free.d) continue;
        const n = Math.max(1, Math.ceil(along / 0.1));
        for (let i = 0; i <= n; i++) {
          const t = (along * i) / n;
          const x = turn === 0 || turn === 2 ? free.x + t + bw / 2 : turn === 3 ? free.x + bw / 2 : free.x + free.w - bw / 2;
          const y = turn === 1 || turn === 3 ? free.y + t + bd / 2 : turn === 0 ? free.y + bd / 2 : free.y + free.d - bd / 2;
          const s = make(item, x, y, w, d, turn, size * 1.5 + (Math.min(i, n - i) / n) * along * 0.2);
          if (!allowed(item, s.rect)) continue;
          const poor = awkward(item, s.rect);
          if (poor === Infinity) continue;
          s.score += poor;
          const under = q.windows.some((c) => c.side === turn && hit(s.rect, c.rect));
          if (item === 'counter') {
            // The cupboard hangs over the middle of the counter and must not cover any window either.
            const [fx, fy] = FACES[turn];
            const cupboard = rectOf(x - fx * (d / 2 - 0.17), y - fy * (d / 2 - 0.17), w * 0.6, 0.34, turn);
            s.f.underWindow = q.windows.some((c) => hit(cupboard, c.rect));
          }
          s.score += under ? ({ bed: 1, basin: 3, counter: -0.4, desk: -0.4 } as Partial<Record<Item, number>>)[item] ?? 0 : 0;
          list.push(s);
        }
      }
    });
    return list.sort((a, c) => a.score - c.score);
  };
  const clear = (s: Spot, m = 0.05) => out.every((o) => !hit(pad(o.rect, m), s.rect));
  const passes = (...add: Spot[]) => canPass(q, [...out, ...add].map((o) => o.rect));
  const put = (list: Spot[], m = 0.05) => {
    let tries = 0;
    for (const s of list) {
      if (!clear(s, m)) continue;
      if (passes(s)) return void out.push(s);
      if (++tries > 25) return;
    }
  };

  const want = WANT[r.kind];
  if (r.kind === 'living') livingSet();
  if (want.pair.length) {
    const [A, B] = want.pair.map((k) => spots(k));
    const both: { a: Spot; c: Spot; score: number }[] = [];
    for (const a of A)
      for (const c of B) {
        if (hit(pad(a.rect, 0.05), c.rect)) continue;
        // A fridge belongs beside the counter. A wardrobe needs space in front of it to open.
        const near = Math.hypot(a.f.x - c.f.x, a.f.y - c.f.y);
        const [fx, fy] = FACES[a.f.turn];
        const front = pad(rectOf(a.f.x + fx * 0.55, a.f.y + fy * 0.55, a.f.w, a.f.d, a.f.turn), -0.05);
        both.push({ a, c, score: a.score + c.score * 1.2 + (a.f.item === 'fridge' ? near * 0.3 : 0) + (hit(front, c.rect) ? 2 : 0) });
      }
    both.sort((x, y) => x.score - y.score);
    const found = both.slice(0, 60).find((x) => passes(x.a, x.c));
    if (found) out.push(found.a, found.c);
    else for (const list of [B, A]) put(list);
  }
  for (const [item, min] of want.rest) {
    if (r.w * r.d < min) continue;
    let list = spots(item);
    const sofa = out.find((o) => o.f.item === 'sofa');
    if (item === 'dining' && sofa) list = list.map((s) => ({ ...s, score: s.score - Math.hypot(s.f.x - sofa.f.x, s.f.y - sofa.f.y) * 0.3 })).sort((a, c) => a.score - c.score);
    put(list, item === 'dining' ? 0.3 : 0.05);
  }
  return out.map((o) => o.f);

  /** The TV and the sofa are chosen together: face to face, lined up, at a comfortable distance. */
  function livingSet() {
    const sets: { tv: Spot; sofa: Spot; coffee: Spot | null; score: number }[] = [];
    for (const tv of spots('tv')) {
      const [fx, fy] = FACES[tv.f.turn];
      const turn = ((tv.f.turn + 2) % 4) as Turn;
      // Free length in front of the TV, up to the opposite wall.
      const room = fx ? (fx > 0 ? free.x + free.w - tv.f.x : tv.f.x - free.x) : fy > 0 ? free.y + free.d - tv.f.y : tv.f.y - free.y;
      SIZES.sofa.forEach(([w, d], size) => {
        const wall = room - d / 2;
        for (const far of new Set([wall, 2.9, 2.5, 2.2]))
          for (const off of [0, -0.2, 0.2, -0.4, 0.4]) {
            if (far > wall + 0.001 || far - d / 2 - tv.f.d / 2 < 1.3) continue;
            const sofa = make('sofa', tv.f.x + fx * far + Math.abs(fy) * off, tv.f.y + fy * far + Math.abs(fx) * off, w, d, turn, 0);
            if (!allowed('sofa', sofa.rect) || hit(sofa.rect, tv.rect)) continue;
            const eyes = far - tv.f.d / 2;
            const againstWall = far > wall - 0.01;
            let coffee: Spot | null = make('coffee', sofa.f.x - fx * (d / 2 + 0.6), sofa.f.y - fy * (d / 2 + 0.6), 0.9, 0.5, turn, 0);
            if (eyes - d / 2 < 1.75 || !allowed('coffee', coffee.rect)) coffee = null;
            sets.push({ tv, sofa, coffee, score: tv.score + size * 0.9 + Math.abs(off) * 3 + Math.max(0, eyes - 3.6) * 1.5 + Math.max(0, 2.2 - eyes) * 2 + (againstWall ? 0 : 2.2) + (q.arrivals.some((c) => hit(sofa.rect, c)) ? 2 : 0) + (coffee ? 0 : 0.6) });
          }
      });
    }
    sets.sort((a, c) => a.score - c.score);
    for (const s of sets.slice(0, 80)) {
      const add = [s.tv, s.sofa, ...(s.coffee ? [s.coffee] : [])];
      if (passes(...add)) return void out.push(...add);
      if (s.coffee && passes(s.tv, s.sofa)) return void out.push(s.tv, s.sofa);
    }
    // No wall suits a TV here, so the room gets a sofa only.
    put(spots('sofa'));
  }
}

export interface TourPoint {
  x: number;
  y: number;
  floor: 0 | 1;
  room?: string;
}

/** The space a piece of furniture takes on the floor. */
export const footprint = (f: Furniture): Rect => {
  const [w, d] = f.turn % 2 ? [f.d, f.w] : [f.w, f.d];
  return { x: f.x - w / 2, y: f.y - d / 2, w, d };
};

/** A walk through every finished room and back, using the real doors and going around the furniture. */
export function tourPath(rooms: Room[], b: Building): TourPoint[] {
  const ground = rooms.filter((r) => r.floor === 0);
  const ids = new Set(ground.map((r) => r.id));
  const known = new Map<string, { q: Limits; items: Rect[]; mid: TourPoint }>();
  const look = (r: Room) => {
    let k = known.get(r.id);
    if (!k) {
      const q = limitsOf(r, b);
      const items = furnish(r, b).map(footprint);
      const [x, y] = standing(q, items);
      known.set(r.id, (k = { q, items, mid: { x, y, floor: 0, room: r.id } }));
    }
    return k;
  };
  const go = (r: Room, from: TourPoint, to: TourPoint): TourPoint[] => around(look(r).q, look(r).items, [from.x, from.y], [to.x, to.y]).map(([x, y]) => ({ x, y, floor: 0 as const }));
  const root = ground.find((r) => b.walls.some((w) => w.openings.some((o) => o.role === 'front' && o.room === r.id)));
  if (!root) return [];
  const doorOf = (id: string) => {
    for (const w of b.walls)
      for (const o of w.openings)
        if (o.kind === 'door' && o.room === id && o.role !== 'outside' && wallLength(w) > 0) return { w, c: w.from + o.at };
    return null;
  };
  const through = (id: string): TourPoint[] => {
    const q = doorOf(id);
    const r = ground.find((x) => x.id === id)!;
    if (!q) return [];
    const into = q.w.dir === 'h' ? (r.y + r.d / 2 > q.w.line ? 1 : -1) : r.x + r.w / 2 > q.w.line ? 1 : -1;
    const at = (o: number): TourPoint => (q.w.dir === 'h' ? { x: q.c, y: q.w.line + o * into, floor: 0 } : { x: q.w.line + o * into, y: q.c, floor: 0 });
    return [at(-0.5), at(0.5)];
  };
  const visit = (r: Room, entry?: TourPoint): TourPoint[] => {
    const { mid } = look(r);
    const out = [...(entry ? go(r, entry, mid) : []), mid];
    for (const c of ground.filter((q) => b.parent[q.id] === r.id && ids.has(q.id))) {
      const [near, far] = through(c.id);
      if (!near) continue;
      out.push(...go(r, mid, near), near, far, ...visit(c, far), ...go(c, look(c).mid, far), far, near, ...go(r, near, mid), mid);
    }
    return out;
  };
  const front = through(root.id);
  if (!front.length) return visit(root);
  const w = doorOf(root.id)!.w;
  const out = w.dir === 'h' ? { x: front[0].x, y: front[0].y + (front[0].y > w.line ? 3 : -3), floor: 0 as const } : { x: front[0].x + (front[0].x > w.line ? 3 : -3), y: front[0].y, floor: 0 as const };
  return [out, ...front, ...visit(root, front[1])];
}
