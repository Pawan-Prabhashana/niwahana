import { costSheet } from './costs';
import { flags } from './checks';
import { area, type Building, build, isOpen, type Opening, type Wall, WALL } from './geometry';
import type { Project, RoadSide, Room } from './types';

/**
 * How good a design is to live in, as numbers that can be compared. They are planning measures, not approvals.
 * Daylight uses the average daylight factor of BS 8206-2: 1% for bedrooms, 1.5% for living rooms, 2% for kitchens.
 */
export interface RoomScore {
  /** Average daylight factor in percent, and what the room should have. */
  daylight: number;
  want: number;
  /** 0 to 1: how well air can move through. */
  air: number;
  /** Square metres of glass that the low afternoon sun reaches. */
  west: number;
}
export interface Scores {
  light: number;
  air: number;
  privacy: number;
  /** Rs. lakhs for everything still to build. */
  cost: number;
  rooms: Record<string, RoomScore>;
  /** What a visitor at the front door can see: ids of bathrooms and bedrooms. */
  seen: string[];
  /** Points the checks want fixed. */
  problems: number;
}

const WANT: Partial<Record<Room['kind'], number>> = { living: 1.5, dining: 1.5, bedroom: 1, kitchen: 2, shop: 1.5 };
const ROAD: Record<RoadSide, number> = { north: 0, east: 90, south: 180, west: 270 };

const outOf = (w: Wall, room: string): 1 | -1 => (w.a === room ? 1 : -1);
/** Compass bearing that an opening of a room looks to. */
export function bearing(p: Project, w: Wall, room: string): number {
  const out = outOf(w, room);
  // y grows towards the road.
  const plan = w.dir === 'h' ? (out > 0 ? 0 : 180) : out > 0 ? -90 : 90;
  return (ROAD[p.plot.road] + plan + 360) % 360;
}
const middle = (w: Wall, o: Opening): [number, number] => (w.dir === 'h' ? [w.from + o.at, w.line] : [w.line, w.from + o.at]);

/** Whether a straight look from one point to another crosses a wall anywhere but at a doorway. */
function sees(b: Building, floor: 0 | 1, x0: number, y0: number, x1: number, y1: number): boolean {
  for (const w of b.walls) {
    if (w.floor !== floor) continue;
    const [a, c, u0, u1] = w.dir === 'h' ? [y0, y1, x0, x1] : [x0, x1, y0, y1];
    if ((a - w.line) * (c - w.line) >= 0) continue;
    const u = u0 + ((u1 - u0) * (w.line - a)) / (c - a);
    if (u < w.from || u > w.to) continue;
    if (!w.openings.some((o) => o.kind === 'door' && Math.abs(w.from + o.at - u) < o.width / 2)) return false;
  }
  return true;
}

export function scores(p: Project, b: Building = build(p)): Scores {
  const rooms: Record<string, RoomScore> = {};
  const byId = new Map(p.rooms.map((r) => [r.id, r]));
  const windows = b.walls.flatMap((w) => w.openings.filter((o) => o.kind === 'window').map((o) => ({ w, o })));
  let [light, air, n] = [0, 0, 0];
  for (const r of p.rooms) {
    if (isOpen(r.kind)) continue;
    const mine = windows.filter((q) => q.o.room === r.id);
    const high = r.floor ? WALL.upper : WALL.height;
    let glass = 0;
    let west = 0;
    const sides = new Set<number>();
    for (const { w, o } of mine) {
      const [x, y] = middle(w, o);
      const out = outOf(w, r.id);
      // How much sky the middle of the window sees: less with a wall or another room in front of it.
      let block = 0;
      const look = (far: number, tall: number) => { block = Math.max(block, Math.atan2(Math.max(0, tall - (o.sill + o.head) / 2), Math.max(0.3, far))); };
      const edge = w.dir === 'h' ? (out > 0 ? p.plot.d - y : y) : out > 0 ? p.plot.w - x : x;
      // Neighbours usually build a few metres behind the shared boundary.
      if (!(w.dir === 'h' && out > 0)) look(edge + 2.5, r.floor ? 0 : 4.2);
      for (const q of p.rooms) {
        if (q.id === r.id || q.floor !== r.floor || isOpen(q.kind)) continue;
        const [lo, hi, from, to] = w.dir === 'h' ? [q.y, q.y + q.d, q.x, q.x + q.w] : [q.x, q.x + q.w, q.y, q.y + q.d];
        const far = out > 0 ? lo - w.line : w.line - hi;
        const u = w.dir === 'h' ? x : y;
        if (far > 0.05 && far < 9 && u > from - 0.3 && u < to + 0.3) look(far, 3.2);
      }
      const sky = Math.max(8, 90 - (block * 180) / Math.PI - 22);
      const pane = o.width * (o.head - o.sill) * 0.8;
      glass += pane * sky;
      const to = bearing(p, w, r.id);
      sides.add(to);
      if (to > 225 && to < 315) west += pane;
    }
    const inside = 2 * area(r) + 2 * (r.w + r.d) * high;
    const daylight = (0.7 * 0.9 * glass) / (inside * (1 - 0.55 ** 2));
    // Air needs a way in and a way out: windows on two sides, or a window and a door that leads to one.
    const doors = b.walls.flatMap((w) => w.openings.filter((o) => o.kind === 'door' && (w.a === r.id || w.b === r.id)).map((o) => ({ w, o })));
    const through = doors.some(({ w }) => { const other = w.a === r.id ? w.b : w.a; return !other || windows.some((q) => q.o.room === other && !sides.has(bearing(p, q.w, other))); });
    const opposite = [...sides].some((s) => sides.has((s + 180) % 360));
    const flow = !sides.size ? 0 : opposite ? 1 : sides.size > 1 ? 0.88 : through ? 0.62 : 0.35;
    const want = WANT[r.kind] ?? 0;
    rooms[r.id] = { daylight, want, air: flow, west };
    if (!want) continue;
    const size = area(r);
    light += size * Math.min(1, daylight / (want * 1.5));
    air += size * Math.max(0, flow - 0.08 * west);
    n += size;
  }
  // Privacy: what a visitor sees from the front door, and which bedrooms look onto the road.
  let privacy = 1;
  const seen: string[] = [];
  const front = b.walls.flatMap((w) => w.openings.map((o) => ({ w, o }))).find((q) => q.o.role === 'front');
  for (const w of b.walls)
    for (const o of w.openings) {
      const r = byId.get(o.room);
      if (!r || (r.kind !== 'bathroom' && r.kind !== 'bedroom')) continue;
      const [x, y] = middle(w, o);
      if (o.kind === 'door' && o.role === 'inside') {
        const host = byId.get(b.parent[r.id] ?? '');
        if (r.kind === 'bathroom' && host?.kind === 'kitchen') privacy -= 0.2;
        if (r.kind === 'bathroom' && host?.kind === 'living') privacy -= 0.08;
        if (front && w.floor === 0) {
          const [fx, fy] = middle(front.w, front.o);
          const back = front.o.room === front.w.a ? -1 : 1;
          const [sx, sy] = front.w.dir === 'h' ? [fx, fy + back * 0.25] : [fx + back * 0.25, fy];
          const [ex, ey] = [x + (x > sx ? -1 : 1) * (w.dir === 'v' ? 0.12 : 0), y + (y > sy ? -1 : 1) * (w.dir === 'h' ? 0.12 : 0)];
          if (sees(b, 0, sx, sy, ex, ey)) {
            privacy -= r.kind === 'bathroom' ? 0.22 : 0.12;
            seen.push(r.id);
          }
        }
      }
      if (o.kind === 'window' && r.kind === 'bedroom' && r.floor === 0 && w.dir === 'h' && outOf(w, r.id) > 0) privacy -= 0.1;
    }
  const todo = p.rooms.filter((r) => !r.built).map((r) => r.id);
  const sheet = costSheet({ ...p, sample: false }, b);
  const cost = [...todo, ...(p.slab && !p.slab.built ? ['slab'] : [])].reduce((s, id) => s + (sheet.cost[id]?.mid ?? 0), 0);
  const list = flags(p, b, null);
  const problems = list.filter((f) => f.level === 'fix').length + 0.5 * list.filter((f) => ['lowWindow', 'ownDoor', 'throughBedroom', 'coverage', 'rear', 'wideSpan', 'farDrain'].includes(f.id)).length;
  return { light: n ? light / n : 0, air: n ? air / n : 0, privacy: Math.max(0, privacy), cost, rooms, seen, problems };
}

