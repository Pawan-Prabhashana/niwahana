import { boundsOf, isOpen, overlap } from './geometry';
import type { Project, Room } from './types';

/**
 * Keeps rooms joined. Two rooms a few centimetres apart would become two outside walls with a dark, damp slot between
 * them, so small gaps close by themselves and attached rooms follow when a room changes its size.
 */
/** Walls stand on a grid of ten centimetres. */
const r2 = (v: number) => Math.round(v * 10) / 10;
/** Gaps up to this many metres are mistakes. Nobody can build, paint or clean a slot this narrow. */
export const SLOT = 0.45;
/** Up to this width a gap is still too narrow to walk through, so the family is asked about it. */
export const WALKWAY = 0.9;

export interface Gap {
  a: string;
  b: string;
  dir: 'x' | 'y';
  wide: number;
}

/** Narrow spaces between two rooms that face each other. */
export function gaps(rooms: Room[], widest = WALKWAY): Gap[] {
  const out: Gap[] = [];
  const rs = rooms.filter((r) => !isOpen(r.kind));
  for (const a of rs)
    for (const b of rs) {
      if (a === b || a.floor !== b.floor) continue;
      const x = b.x - a.x - a.w;
      const y = b.y - a.y - a.d;
      const h = Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y);
      const v = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const between = (r: { x: number; y: number; w: number; d: number }) => rs.some((o) => o !== a && o !== b && o.floor === a.floor && overlap(o, r) > 0.5 * r.w * r.d);
      if (x > 0.005 && x < widest - 0.001 && h > 0.3 && !between({ x: a.x + a.w, y: Math.max(a.y, b.y), w: x, d: h })) out.push({ a: a.id, b: b.id, dir: 'x', wide: x });
      if (y > 0.005 && y < widest - 0.001 && v > 0.3 && !between({ x: Math.max(a.x, b.x), y: a.y + a.d, w: v, d: y })) out.push({ a: a.id, b: b.id, dir: 'y', wide: y });
    }
  return out;
}

/** Puts every wall on the grid. */
export function onGrid(p: Project): Project {
  let changed = false;
  const rooms = p.rooms.map((r) => {
    const [x, y] = [r2(r.x), r2(r.y)];
    const q = { ...r, x, y, w: r2(r2(r.x + r.w) - x), d: r2(r2(r.y + r.d) - y) };
    if (Math.max(Math.abs(q.x - r.x), Math.abs(q.y - r.y), Math.abs(q.w - r.w), Math.abs(q.d - r.d)) < 1e-6) return r;
    changed = true;
    return q;
  });
  return changed ? { ...p, rooms } : p;
}
export const tidy = (p: Project): Project => closeGaps(onGrid(p));

/** Closes slots by letting one of the two rooms grow into them. Rooms that already stand never change. */
export function closeGaps(p: Project, prefer?: string): Project {
  let rooms = p.rooms;
  for (let i = 0; i < 24; i++) {
    let done = true;
    for (const g of gaps(rooms, SLOT + 0.001)) {
      const [a, b] = [g.a, g.b].map((id) => rooms.find((r) => r.id === id)!);
      const grow: Room[] = g.dir === 'x' ? [{ ...a, w: r2(b.x - a.x) }, { ...b, x: r2(a.x + a.w), w: r2(b.x + b.w - a.x - a.w) }] : [{ ...a, d: r2(b.y - a.y) }, { ...b, y: r2(a.y + a.d), d: r2(b.y + b.d - a.y - a.d) }];
      const fit = grow.filter((q) => !q.built && q.w <= 9 && q.d <= 9 && rooms.every((o) => o.id === q.id || o.floor !== q.floor || overlap(o, q) < 0.011)).sort((m, n) => Number(m.id === prefer) - Number(n.id === prefer))[0];
      if (!fit) continue;
      rooms = rooms.map((r) => (r.id === fit.id ? fit : r));
      done = false;
      break;
    }
    if (done) break;
  }
  return rooms === p.rooms ? p : { ...p, rooms };
}

/** Changes the size of a room. Rooms attached to the side that moves go with it, and the house stays on the land. */
export function resizeRoom(p: Project, id: string, size: { w?: number; d?: number }): Project | null {
  const r = p.rooms.find((q) => q.id === id);
  if (!r || r.built) return null;
  let rooms = p.rooms;
  for (const k of ['w', 'd'] as const) {
    const to = size[k];
    if (to === undefined || Math.abs(to - r[k]) < 0.005) continue;
    const at = k === 'w' ? 'x' : 'y';
    const side = k === 'w' ? 'y' : 'x';
    const deep = k === 'w' ? 'd' : 'w';
    const by = to - r[k];
    const now = rooms.find((q) => q.id === id)!;
    const edge = now[at] + now[k];
    // Follow the walls: everything attached beyond the moving side, and what is attached to that.
    const moving = new Set<string>();
    const queue: { from: number; lo: number; hi: number; floor: 0 | 1 }[] = [{ from: edge, lo: now[side], hi: now[side] + now[deep], floor: now.floor }];
    while (queue.length) {
      const q = queue.pop()!;
      for (const o of rooms) {
        if (moving.has(o.id) || o.id === id || o.floor !== q.floor) continue;
        const touch = Math.min(q.hi, o[side] + o[deep]) - Math.max(q.lo, o[side]) > 0.02;
        if (!touch || (by > 0 ? o[at] < q.from - 0.02 || o[at] > q.from + by + 0.02 : Math.abs(o[at] - q.from) > 0.02)) continue;
        moving.add(o.id);
        queue.push({ from: o[at] + o[k], lo: o[side], hi: o[side] + o[deep], floor: o.floor });
      }
    }
    if (rooms.some((o) => moving.has(o.id) && o.built)) return null;
    // Upstairs rooms stay above the rooms they stand on.
    if (now.floor === 0) for (const o of rooms) if (o.floor === 1 && !o.built) {
      const under = rooms.filter((q) => q.floor === 0).sort((m, n) => overlap(n, o) - overlap(m, o))[0];
      if (under && moving.has(under.id) && overlap(under, o) > 0.6 * o.w * o.d) moving.add(o.id);
    }
    rooms = rooms.map((o) => (o.id === id ? { ...o, [k]: r2(to) } : moving.has(o.id) ? { ...o, [at]: r2(o[at] + by) } : o));
  }
  if (rooms === p.rooms) return p;
  const next = onLand({ ...p, rooms });
  if (!next) return null;
  for (const a of next.rooms) for (const b of next.rooms) if (a.id < b.id && a.floor === b.floor && overlap(a, b) > 0.05) return null;
  return closeGaps(next, id);
}

/** Slides the whole house back onto the land when it sticks out. Null when it does not fit, or when a finished room would have to move. */
export function onLand(p: Project): Project | null {
  const g = boundsOf(p.rooms);
  const dx = r2(g.x < 0 ? -g.x : Math.min(0, p.plot.w - g.x - g.w));
  const dy = r2(g.y < 0 ? -g.y : Math.min(0, p.plot.d - g.y - g.d));
  if (!dx && !dy) return p;
  if (g.w > p.plot.w + 0.01 || g.d > p.plot.d + 0.01 || p.rooms.some((r) => r.built)) return null;
  return { ...p, rooms: p.rooms.map((r) => ({ ...r, x: r2(r.x + dx), y: r2(r.y + dy) })) };
}
