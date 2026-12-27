import { type Project, type Room, type RoomKind, SLAB_ID, type Slab } from './types';

/**
 * Turns rooms into a building. Walls, doors, windows, roofs and stairs are always worked out
 * from the rooms, so the 2D plan, the 3D house, the prices and the checks can never disagree.
 */

export const WALL = { outer: 0.22, inner: 0.13, height: 2.8, slab: 0.15, upper: 2.7, eave: 2.6 };
export const DOOR = { w: 0.9, h: 2.1 };
export const FLOOR_1 = WALL.height + WALL.slab;
const SLOPE = 0.2;
const MIN_SHARED = 1.05;
const EPS = 1e-6;

export interface Opening {
  kind: 'door' | 'window';
  /** Centre, measured along the wall from its start. */
  at: number;
  width: number;
  sill: number;
  head: number;
  /** Room this door or window belongs to. For doors between rooms, the room reached through it. */
  room: string;
  /** The front door, a door between rooms, or a door straight outside. */
  role?: 'front' | 'inside' | 'outside';
  /** For doors: the end of the opening with the hinges, so an open door rests near the closest corner. */
  hinge?: 'start' | 'end';
}

export interface Wall {
  id: string;
  /** h runs along x, v runs along y. */
  dir: 'h' | 'v';
  line: number;
  from: number;
  to: number;
  floor: 0 | 1;
  /** Room above or left of the wall. */
  a?: string;
  /** Room below or right of the wall. */
  b?: string;
  openings: Opening[];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface Stairs extends Rect {
  /** The landing at the top, level with the slab. */
  landing: Rect;
  /** Which way you walk when going up. */
  up: 'rear' | 'front';
  steps: number;
}

export interface Building {
  walls: Wall[];
  slab: Rect[];
  terrace: Rect[];
  stairs: Stairs | null;
  /** Room to the room you enter it from. null means its own outside door. */
  parent: Record<string, string | null>;
  bounds: Rect;
  ridge: { ground: number; half: number; upper: number; upperHalf: number };
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const same = (a: number, b: number) => Math.abs(a - b) < 0.02;
export const area = (r: Rect) => r.w * r.d;
export const snap = (v: number, step = 0.1) => Math.round(Math.round(v / step) * step * 1000) / 1000;
export const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y));
const inside = (r: Rect, x: number, y: number) => x > r.x + EPS && x < r.x + r.w - EPS && y > r.y + EPS && y < r.y + r.d - EPS;
export const isOpen = (k: RoomKind) => k === 'veranda';

export function boundsOf(rs: Rect[]): Rect {
  if (!rs.length) return { x: 0, y: 0, w: 0, d: 0 };
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, d: Math.max(...rs.map((r) => r.y + r.d)) - y };
}

/** Walls of one floor, split wherever the rooms beside them change. */
export function wallsOf(rooms: Room[], floor: 0 | 1): Wall[] {
  const rs = rooms.filter((r) => r.floor === floor);
  const out: Wall[] = [];
  const run = (dir: 'h' | 'v') => {
    const lines = new Set<number>();
    for (const r of rs) {
      lines.add(r1(dir === 'h' ? r.y : r.x));
      lines.add(r1(dir === 'h' ? r.y + r.d : r.x + r.w));
    }
    for (const line of [...lines].sort((a, b) => a - b)) {
      const touching = rs.filter((r) => (dir === 'h' ? same(r.y, line) || same(r.y + r.d, line) : same(r.x, line) || same(r.x + r.w, line)));
      const cuts = [...new Set(touching.flatMap((r) => (dir === 'h' ? [r1(r.x), r1(r.x + r.w)] : [r1(r.y), r1(r.y + r.d)])))].sort((a, b) => a - b);
      let last: Wall | null = null;
      for (let i = 0; i + 1 < cuts.length; i++) {
        const mid = (cuts[i] + cuts[i + 1]) / 2;
        const on = (r: Room) => (dir === 'h' ? mid > r.x && mid < r.x + r.w : mid > r.y && mid < r.y + r.d);
        const a = touching.find((r) => on(r) && same(dir === 'h' ? r.y + r.d : r.x + r.w, line))?.id;
        const b = touching.find((r) => on(r) && same(dir === 'h' ? r.y : r.x, line))?.id;
        if (!a && !b) {
          last = null;
          continue;
        }
        if (last && last.a === a && last.b === b) last.to = cuts[i + 1];
        else {
          last = { id: `${floor}${dir}${line}:${cuts[i]}`, dir, line, from: cuts[i], to: cuts[i + 1], floor, a, b, openings: [] };
          out.push(last);
        }
      }
    }
  };
  run('h');
  run('v');
  return out;
}

export const wallLength = (w: Wall) => w.to - w.from;
export const isOuter = (w: Wall) => !w.a || !w.b;

/** Walking through a kitchen is fine, through a bedroom is poor, through a bathroom never happens. */
const THROUGH: Record<RoomKind, number> = { living: 0, dining: 0, veranda: 1, kitchen: 2, shop: 6, bedroom: 5, store: 9, bathroom: 99 };

function doorTree(rooms: Room[], walls: Wall[], stageOf?: Record<string, number>): Record<string, string | null> {
  const parent: Record<string, string | null> = {};
  for (const floor of [0, 1] as const) {
    const rs = rooms.filter((r) => r.floor === floor && !isOpen(r.kind));
    if (!rs.length) continue;
    const at = (id: string) => stageOf?.[id] ?? 0;
    const shared = new Map<string, number>();
    for (const w of walls) if (w.floor === floor && w.a && w.b) shared.set(`${w.a}|${w.b}`, Math.max(shared.get(`${w.a}|${w.b}`) ?? 0, wallLength(w)));
    const touch = (a: string, b: string) => Math.max(shared.get(`${a}|${b}`) ?? 0, shared.get(`${b}|${a}`) ?? 0) >= MIN_SHARED;
    const cost: Record<string, number> = {};
    const done = new Set<string>();
    // Upper rooms each open onto the terrace, so they all start as roots. Ground rooms start from the living room.
    const root = rs.find((r) => r.kind === 'living') ?? rs.find((r) => r.kind === 'dining') ?? [...rs].sort((a, b) => area(b) - area(a))[0];
    for (const r of rs) cost[r.id] = r === root ? 0 : Infinity;
    parent[root.id] = null;
    while (done.size < rs.length) {
      let next = rs.filter((r) => !done.has(r.id)).sort((a, b) => cost[a.id] - cost[b.id])[0];
      if (cost[next.id] === Infinity) {
        // Not reachable from inside: this room gets its own outside door, and others may be entered through it.
        next = rs.filter((r) => !done.has(r.id)).sort((a, b) => THROUGH[a.kind] - THROUGH[b.kind] || at(a.id) - at(b.id))[0];
        cost[next.id] = 20;
        parent[next.id] = null;
      }
      done.add(next.id);
      if (next.kind === 'bathroom') continue;
      for (const r of rs) {
        if (done.has(r.id) || !touch(next.id, r.id) || at(next.id) > at(r.id)) continue;
        const c = cost[next.id] + THROUGH[next.kind] + 1;
        if (c < cost[r.id] - EPS) {
          cost[r.id] = c;
          parent[r.id] = next.id;
        }
      }
    }
  }
  return parent;
}

/** Largest free gap in a wall that still leaves solid corners. */
function freeGap(w: Wall, width: number, margin = 0.25, hidden: [number, number][] = []): number | null {
  const len = wallLength(w);
  const used = [...w.openings.map((o) => [o.at - o.width / 2 - margin, o.at + o.width / 2 + margin]), ...hidden.map((h) => [h[0] - 0.1, h[1] + 0.1])].sort((a, b) => a[0] - b[0]);
  let pos = margin;
  let best: [number, number] | null = null;
  for (const [s, e] of [...used, [len - margin, len]]) {
    if (s - pos >= width - EPS && (!best || s - pos > best[1] - best[0])) best = [pos, s];
    pos = Math.max(pos, e);
  }
  return best ? (best[0] + best[1]) / 2 : null;
}

function slabRects(p: Project): Rect[] {
  if (!p.slab) return [];
  return p.rooms.filter((r) => r.floor === 0 && p.slab!.over.includes(r.id)).map(({ x, y, w, d }) => ({ x, y, w, d }));
}

/** The slab area that is still open to the sky, as grid-aligned rectangles. */
function openTerrace(slab: Rect[], upper: Room[]): Rect[] {
  const xs = [...new Set([...slab, ...upper].flatMap((r) => [r1(r.x), r1(r.x + r.w)]))].sort((a, b) => a - b);
  const ys = [...new Set([...slab, ...upper].flatMap((r) => [r1(r.y), r1(r.y + r.d)]))].sort((a, b) => a - b);
  const out: Rect[] = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    let cur: Rect | null = null;
    for (let i = 0; i + 1 < xs.length; i++) {
      const mx = (xs[i] + xs[i + 1]) / 2;
      const my = (ys[j] + ys[j + 1]) / 2;
      const free = slab.some((r) => inside(r, mx, my)) && !upper.some((r) => inside(r, mx, my));
      if (!free) cur = null;
      else if (cur) cur.w = r1(xs[i + 1] - cur.x);
      else out.push((cur = { x: xs[i], y: ys[j], w: r1(xs[i + 1] - xs[i]), d: r1(ys[j + 1] - ys[j]) }));
    }
  }
  // Join rows with the same width into larger rectangles.
  for (let i = 0; i < out.length; i++)
    for (let j = out.length - 1; j > i; j--)
      if (same(out[i].x, out[j].x) && same(out[i].w, out[j].w) && same(out[i].y + out[i].d, out[j].y)) {
        out[i].d = r1(out[i].d + out[j].d);
        out.splice(j, 1);
      }
  return out;
}

const STAIR_W = 1;
const STEP = 0.25;
export const STEPS = 17;

/** How much each kind of room suffers when the stairs cover its outside wall. */
const LIGHT: Record<RoomKind, number> = { living: 1, bedroom: 1, dining: 0.8, shop: 0.8, kitchen: 0.4, bathroom: 0.15, store: 0.05, veranda: 0.3 };

/** The part of a ground floor wall that the stairs hide, measured along the wall. The lowest steps are below window height. */
function hiddenBy(s: Stairs | null, w: Wall): [number, number] | null {
  if (!s || w.floor || w.dir !== 'v') return null;
  const gap = w.line < s.x ? s.x - w.line : w.line > s.x + s.w ? w.line - s.x - s.w : 0;
  if (gap > 1.2) return null;
  const from = Math.max(w.from, s.up === 'rear' ? s.y : s.y + 1.1) - w.from;
  const to = Math.min(w.to, s.up === 'rear' ? s.y + s.d - 1.1 : s.y + s.d) - w.from;
  return to - from > 0.05 ? [from, to] : null;
}

/** How much open ground a window needs in front of it. A small high window for air manages with less. */
export const AIR = { window: 1.5, vent: 0.75 };

/** The parts of an outside wall that look at another room a short way off, now or in a later stage, measured along the wall. */
export function facedBy(w: Wall, room: string, rooms: Room[], far: number): [number, number][] {
  const out = w.a === room ? 1 : -1;
  const near = w.line + (out > 0 ? 0.03 : -far);
  const list: [number, number][] = [];
  for (const o of rooms) {
    if (o.id === room || o.floor !== w.floor || isOpen(o.kind)) continue;
    const [lo, hi, from, to] = w.dir === 'h' ? [o.y, o.y + o.d, o.x, o.x + o.w] : [o.x, o.x + o.w, o.y, o.y + o.d];
    if (Math.min(hi, near + far - 0.03) - Math.max(lo, near) < 0.01) continue;
    const [a, b] = [Math.max(w.from, from) - w.from, Math.min(w.to, to) - w.from];
    if (b - a > 0.02) list.push([a, b]);
  }
  return list;
}

/** Tries every place beside the terrace and keeps the one that takes the least daylight from the rooms. */
function makeStairs(slab: Slab, rects: Rect[], terrace: Rect[], plot: Project['plot'], ground: Room[], walls: Wall[]): Stairs | null {
  if (!rects.length) return null;
  const run = (STEPS - 1) * STEP;
  const kind = new Map(ground.map((r) => [r.id, r]));
  const outer = walls.filter((w) => !w.floor && isOuter(w));
  const house = boundsOf(ground);
  let best: { s: Stairs; score: number } | null = null;
  for (const side of ['left', 'right'] as const) {
    for (const t of terrace) {
      if (t.d < 1) continue;
      const edge = side === 'left' ? t.x : t.x + t.w;
      const x = side === 'left' ? edge - WALL.outer / 2 - STAIR_W : edge + WALL.outer / 2;
      const spots = new Set([t.y, r1(t.y + t.d - 1)]);
      for (let y = t.y + 0.5; y < t.y + t.d - 1; y += 0.5) spots.add(r1(y));
      for (const ly of spots)
        for (const up of ['rear', 'front'] as const) {
          const y = up === 'rear' ? ly : r1(ly - run);
          const s: Stairs = { x, y, w: STAIR_W, d: run + 1, landing: { x, y: ly, w: STAIR_W, d: 1 }, up, steps: STEPS };
          const hits = ground.reduce((a, r) => a + overlap(s, r), 0);
          const out = Math.max(0, -s.x) + Math.max(0, -s.y) + Math.max(0, s.x + s.w - plot.w) + Math.max(0, s.y + s.d - plot.d);
          // Space to walk around to the first step, when it is at the back of the house.
          const aside = side === 'left' ? s.x : plot.w - s.x - s.w;
          let dark = 0;
          const lost = new Map<string, number>();
          for (const w of outer) {
            const h = hiddenBy(s, w);
            const id = w.a ?? w.b!;
            if (!h || !kind.has(id)) continue;
            dark += (h[1] - h[0]) * LIGHT[kind.get(id)!.kind];
            lost.set(id, (lost.get(id) ?? 0) + h[1] - h[0]);
          }
          // A room must keep enough outside wall for the windows it needs.
          for (const [id, l] of lost) {
            const r = kind.get(id)!;
            const wall = outer.filter((w) => w.a === id || w.b === id).reduce((a, w) => a + wallLength(w) - 0.5, 0);
            dark += 4 * Math.max(0, windowNeed(r) / 1.3 + (r.kind === 'living' ? 1.6 : 0.3) - (wall - l));
          }
          // Stairs beside the house look better than stairs across the front garden, and leave the way in free.
          const yard = Math.max(0, s.y + s.d - house.y - house.d) * 0.7 + Math.max(0, house.y - s.y) * 0.15;
          const score = hits * 50 + out * 20 + dark + yard + (side === slab.stairs ? 0 : 5) + (up === 'rear' ? 0 : aside < 0.7 ? 3 : 0.4);
          if (!best || score < best.score - 1e-6) best = { s, score };
        }
    }
  }
  return best?.s ?? null;
}

export const windowNeed = (r: Room) => (r.kind === 'bathroom' || r.kind === 'store' ? 0.36 : area(r) / 5);

/** The whole finished building. stageOf only decides which room a door is reached from. */
export function build(p: Project, stageOf?: Record<string, number>): Building {
  const ground = p.rooms.filter((r) => r.floor === 0);
  const upper = p.slab ? p.rooms.filter((r) => r.floor === 1) : [];
  const rooms = [...ground, ...upper];
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const walls = [...wallsOf(rooms, 0), ...wallsOf(rooms, 1)];
  const slab = slabRects(p);
  const terrace = openTerrace(slab, upper);
  const stairs = p.slab ? makeStairs(p.slab, slab, terrace, p.plot, ground, walls) : null;
  const parent = doorTree(rooms, walls, stageOf);
  const kindOf = (id?: string) => (id ? byId.get(id)?.kind : undefined);
  const solidSides = (w: Wall) => [w.a, w.b].filter((id) => id && !isOpen(kindOf(id)!)) as string[];
  const stairsOn = (w: Wall): [number, number][] => { const h = hiddenBy(stairs, w); return h ? [h] : []; };
  const door = (w: Wall, room: string, role: Opening['role'], at?: number, width = DOOR.w) => {
    const len = wallLength(w);
    const pos = at ?? freeGap(w, width, 0.15, role === 'inside' ? [] : stairsOn(w)) ?? len / 2;
    w.openings.push({ kind: 'door', at: Math.min(len - width / 2 - 0.1, Math.max(width / 2 + 0.1, pos)), width: Math.min(width, len - 0.2), sill: 0, head: DOOR.h, room, role });
  };
  // Doors between rooms go near a corner, which keeps the longest wall free for furniture.
  for (const r of rooms) {
    if (isOpen(r.kind)) continue;
    const from = parent[r.id];
    const mine = walls.filter((w) => w.floor === r.floor && (w.a === r.id || w.b === r.id));
    const w = r.kind === 'bathroom' ? 0.8 : DOOR.w;
    if (from) {
      const between = mine.filter((q) => q.a === from || q.b === from).sort((a, b) => wallLength(b) - wallLength(a))[0];
      door(between, r.id, 'inside', wallLength(between) > 2.4 ? 0.75 : undefined, w);
      continue;
    }
    const outerSide = (q: Wall) => solidSides(q).length === 1;
    const facing = (q: Wall): number => {
      const len = wallLength(q);
      if (!outerSide(q) || len < 1.05) return -1;
      const mid = (q.from + q.to) / 2;
      if (r.floor === 1) {
        // Upstairs, a door must open onto the terrace, not into the air.
        const [x, y] = q.dir === 'h' ? [mid, q.line + (q.a === r.id ? 0.5 : -0.5)] : [q.line + (q.a === r.id ? 0.5 : -0.5), mid];
        return terrace.some((t) => inside(t, x, y)) ? 10 + len : -1;
      }
      const other = q.a === r.id ? q.b : q.a;
      if (other && isOpen(kindOf(other)!)) return 40 + len;
      // A door needs open ground in front of it, not a narrow gap between two rooms.
      const out = q.a === r.id ? 1 : -1;
      const step: Rect = q.dir === 'h' ? { x: mid - 0.5, y: out > 0 ? q.line + 0.05 : q.line - 1, w: 1, d: 0.95 } : { x: out > 0 ? q.line + 0.05 : q.line - 1, y: mid - 0.5, w: 0.95, d: 1 };
      if (rooms.some((o) => o.floor === 0 && !isOpen(o.kind) && overlap(o, step) > 0.02)) return 0.05;
      const toRoad = q.dir === 'h' && q.a === r.id;
      return (toRoad ? 20 : hiddenBy(stairs, q) ? 0.1 : 5) + len;
    };
    const spot = mine.map((q) => ({ q, f: facing(q) })).filter((v) => v.f > 0).sort((a, b) => b.f - a.f)[0]?.q;
    const isFront = r.floor === 0 && r.id === rooftop(ground, parent);
    if (spot) door(spot, r.id, isFront ? 'front' : 'outside', isFront ? wallLength(spot) / 2 : undefined, isFront ? 1 : w);
  }
  // Kitchens get a back door when there is an outside wall for it.
  for (const r of ground.filter((q) => q.kind === 'kitchen')) {
    const w = walls.filter((q) => q.floor === 0 && (q.a === r.id || q.b === r.id) && isOuter(q) && !hiddenBy(stairs, q) && wallLength(q) >= 2.2).sort((a, b) => (a.dir === 'h' && a.b === r.id ? -1 : 1) - (b.dir === 'h' && b.b === r.id ? -1 : 1))[0];
    if (w && parent[r.id] !== null) door(w, r.id, 'outside', 0.75);
  }
  // Windows only go in walls that stay outside walls, with open air in front, and never behind the stairs, so nothing built later blocks one.
  for (const r of rooms) {
    if (isOpen(r.kind)) continue;
    const small = r.kind === 'bathroom' || r.kind === 'store';
    let need = windowNeed(r);
    const outer = walls.filter((w) => w.floor === r.floor && (w.a === r.id || w.b === r.id) && solidSides(w).length === 1).sort((a, b) => wallLength(b) - wallLength(a));
    const height = small ? 0.6 : 1.3;
    const sill = small ? 1.6 : 0.8;
    const shut = new Map(outer.map((w) => [w, [...stairsOn(w), ...facedBy(w, r.id, rooms, small ? AIR.vent : AIR.window)]]));
    // The front of the house gets matching windows on both sides of the front door.
    const face = outer.find((w) => w.openings.some((o) => o.role === 'front'));
    if (face?.openings.length === 1 && face.openings[0].room === r.id) {
      const door = face.openings[0];
      const side = Math.min(door.at, wallLength(face) - door.at) - door.width / 2;
      const width = [1.5, 1.2, 0.9].find((q) => side >= q + 0.5);
      if (width && !shut.get(face)!.length) for (const s of [-1, 1]) {
        face.openings.push({ kind: 'window', at: door.at + (s * (side + door.width)) / 2, width, sill, head: sill + height, room: r.id });
        need -= width * height;
      }
    }
    // One good window is better than a second tiny one, which would also take a wall that furniture needs.
    const enough = small ? 0.05 : windowNeed(r) * 0.1;
    for (let pass = 0; pass < 2 && need > enough; pass++)
      for (const w of outer) {
        if (need <= enough) break;
        const widths = small ? [0.6] : [2.4, 2.1, 1.8, 1.5, 1.2, 0.9];
        const fits = widths.filter((q) => freeGap(w, q, 0.25, shut.get(w)) !== null);
        // The smallest window that gives enough light, or the largest that fits. The front keeps windows of a modest size.
        const max = w.dir === 'h' && w.a === r.id && r.kind === 'living' ? 1.8 : 2.4;
        const good = fits.filter((q) => q <= max);
        const best = [...good].reverse().find((q) => q * height >= need - enough) ?? good[0];
        for (const width of best ? [best] : []) {
          const at = freeGap(w, width, 0.25, shut.get(w));
          if (at === null) continue;
          w.openings.push({ kind: 'window', at, width, sill, head: sill + height, room: r.id });
          need -= width * height;
          break;
        }
      }
  }
  for (const w of walls)
    for (const o of w.openings) {
      const r = byId.get(o.room);
      if (o.kind !== 'door' || !r) continue;
      const [lo, hi] = w.dir === 'h' ? [r.x, r.x + r.w] : [r.y, r.y + r.d];
      o.hinge = w.from + o.at - lo <= hi - w.from - o.at ? 'start' : 'end';
    }
  const g = boundsOf(ground);
  const u = boundsOf(upper);
  return {
    walls, slab, terrace, stairs, parent, bounds: g,
    ridge: { ground: g.y + g.d / 2, half: g.d / 2, upper: u.y + u.d / 2, upperHalf: u.d / 2 },
  };
}

function rooftop(ground: Room[], parent: Record<string, string | null>): string | undefined {
  const roots = ground.filter((r) => parent[r.id] === null);
  return (roots.find((r) => r.kind === 'living') ?? roots[0])?.id;
}

/** Height of the underside of the pitched roof at a point. One roof plane covers every room, so later rooms join it cleanly. */
export function roofHeight(b: Building, floor: 0 | 1, y: number): number {
  const [mid, half, base] = floor === 0 ? [b.ridge.ground, b.ridge.half, WALL.eave] : [b.ridge.upper, b.ridge.upperHalf, FLOOR_1 + WALL.eave - 0.1];
  return base + (floor === 0 ? SLOPE : 0.45) * Math.max(-0.6, half - Math.abs(y - mid));
}
export const ridgeOf = (b: Building, floor: 0 | 1) => (floor === 0 ? b.ridge.ground : b.ridge.upper);

export const underSlab = (p: Project, id: string) => !!p.slab?.over.includes(id);
/** Whether a part exists at the end of a stage. Stage -1 is the house as it stands today. */
export const existsAt = (p: Project, id: string, stage: number, stageOf: Record<string, number>): boolean => {
  const built = id === SLAB_ID ? p.slab?.built : p.rooms.find((r) => r.id === id)?.built;
  return !!built || (stageOf[id] ?? Infinity) <= stage;
};
