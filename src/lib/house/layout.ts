import { area, boundsOf, type Building, build, overlap, type Rect, snap, windowNeed } from './geometry';
import { blockers } from './problem';
import { gaps, tidy } from './tidy';
import { boundsRatio, familiarity } from '../ml/arrangement';
import type { Family, Finish, Project, Room, RoomKind } from './types';

/** What the family asked for, before anything has a place on the land. */
export interface Wish {
  kind: RoomKind;
  floor: 0 | 1;
  due: number;
  built?: boolean;
  name?: string;
}

export interface LayoutRequest {
  family: Family;
  plot: Project['plot'];
  finish: Finish;
  wishes: Wish[];
  slabDue?: number;
  title?: string;
}

export interface LayoutIdea {
  project: Project;
  score: number;
  familiar: number | null;
}

/** Usual sizes in metres. The generator also tries them turned around and a little larger or smaller. */
const SIZE: Record<RoomKind, [number, number][]> = {
  living: [[4.5, 5], [4.2, 4.8], [5, 4.2]],
  kitchen: [[2.6, 3], [3, 2.6], [2.8, 3.2]],
  bathroom: [[1.8, 2.4], [1.6, 2.2], [2, 2]],
  bedroom: [[3.3, 3.6], [3, 3.6], [3.3, 3.3], [3, 3]],
  dining: [[3, 3.2], [3, 2.8]],
  veranda: [[3.6, 1.6], [4.5, 1.8], [3, 1.5]],
  store: [[1.8, 1.8], [1.6, 2]],
  shop: [[3, 3.4], [3.3, 4]],
};

function random(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const ids = (wishes: Wish[]) => {
  const n: Record<string, number> = {};
  const short: Record<RoomKind, string> = { living: 'living', kitchen: 'kitchen', bathroom: 'bath', bedroom: 'bed', dining: 'dining', veranda: 'veranda', store: 'store', shop: 'shop' };
  return wishes.map((w) => {
    const k = (w.floor ? 'up' : '') + short[w.kind];
    n[k] = (n[k] ?? 0) + 1;
    return n[k] === 1 && ['living', 'kitchen', 'dining', 'veranda', 'store', 'shop'].includes(k) ? k : `${k}${n[k]}`;
  });
};

/** Tries thousands of arrangements on the family's land and returns a few good ones that differ from each other. */
export function suggestLayouts(q: LayoutRequest, options: { count?: number; milliseconds?: number; seed?: number; tries?: number } = {}): LayoutIdea[] {
  const { count = 4, milliseconds = 1500, seed = 11, tries = 6000 } = options;
  const rnd = random(seed);
  const names = ids(q.wishes);
  const all = q.wishes.map((w, i) => ({ ...w, id: names[i] }));
  const ground = all.filter((w) => w.floor === 0);
  const upper = all.filter((w) => w.floor === 1);
  if (!ground.some((w) => w.kind === 'living')) return [];
  const { w: W, d: D } = q.plot;
  const tight = W < 9;
  const stair = upper.length ? 1.2 : 0;
  const room: Rect = { x: tight ? 0.3 : 1, y: D > 14 ? 2.3 : 1.2, w: W - (tight ? 0.6 : 2) - stair, d: D - (D > 14 ? 5.3 : 2.7) };
  room.x += stair;
  const keep: LayoutIdea[] = [];
  const t0 = Date.now();
  for (let t = 0; t < tries && Date.now() - t0 < milliseconds; t++) {
    const made = attempt();
    if (!made) continue;
    // Rooms placed from different sides can end up a hand's width apart. They are joined here, never left with a dark slot between them.
    const p = tidy(made);
    if (gaps(p.rooms).length) continue;
    const b = build(p);
    const bad = blockers(p).filter((k) => k !== 'allBuilt' && k !== 'tooMany');
    if (bad.length) continue;
    const familiar = familiarity(p, b);
    const score = judge(p, b, familiar);
    keep.push({ project: p, score, familiar });
    if (keep.length > 400) keep.sort((a, c) => c.score - a.score).splice(150);
  }
  keep.sort((a, c) => c.score - a.score);
  const out: LayoutIdea[] = [];
  for (const k of keep) {
    if (out.length >= count) break;
    if (out.every((o) => differs(o.project, k.project))) out.push(k);
  }
  return out;

  function attempt(): Project | null {
    const placed: Room[] = [];
    const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
    const order = [...ground].sort((a, c) => Number(c.kind === 'living') - Number(a.kind === 'living') || (a.due - c.due) * 0.05 + (rnd() - 0.5) * 2 || 0);
    // Upstairs rooms need a wider room below to stand on.
    const need = upper.reduce((s, u) => s + (u.kind === 'bathroom' ? 1.8 : 3), 0);
    for (const w of order) {
      let [bw, bd] = pick(SIZE[w.kind]);
      if (rnd() < 0.5 && w.kind !== 'living') [bw, bd] = [bd, bw];
      if (w.kind === 'living' && upper.length) {
        bw = Math.max(bw, Math.min(need, 6));
        bd = Math.max(bd, 5);
      }
      if (w.kind === 'veranda' && bw < bd) [bw, bd] = [bd, bw];
      const spots: { x: number; y: number; s: number }[] = [];
      if (!placed.length) spots.push({ x: snap(room.x + rnd() * Math.max(0, room.w - bw)), y: snap(room.y + (0.45 + rnd() * 0.55) * Math.max(0, room.d - bd)), s: 1 });
      else
        for (const h of placed) {
          for (const [x, y] of [
            [h.x + h.w, h.y], [h.x + h.w, h.y + h.d - bd], [h.x - bw, h.y], [h.x - bw, h.y + h.d - bd],
            [h.x, h.y + h.d], [h.x + h.w - bw, h.y + h.d], [h.x, h.y - bd], [h.x + h.w - bw, h.y - bd],
          ])
            spots.push({ x: snap(x), y: snap(y), s: 0 });
        }
      const ok = spots.filter((s) => {
        const r = { x: s.x, y: s.y, w: bw, d: bd };
        return s.x >= room.x - 0.01 && s.y >= room.y - 0.01 && s.x + bw <= room.x + room.w + 0.01 && s.y + bd <= room.y + room.d + (w.kind === 'veranda' ? 1.8 : 0.01) && placed.every((o) => overlap(r, o) < 0.01);
      });
      if (!ok.length) return null;
      for (const s of ok) {
        const r: Rect = { x: s.x, y: s.y, w: bw, d: bd };
        let near = 0;
        let door = 0;
        for (const o of placed) {
          const h = Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x);
          const v = Math.min(r.y + r.d, o.y + o.d) - Math.max(r.y, o.y);
          const touch = Math.abs(h) < 0.02 && v > 0 ? v : Math.abs(v) < 0.02 && h > 0 ? h : 0;
          near += touch;
          if (touch >= 1.1) door = Math.max(door, o.kind === 'living' || o.kind === 'dining' ? 4 : o.kind === 'kitchen' ? 2 : o.kind === 'bedroom' && w.kind === 'bathroom' ? 2.5 : 0.5);
        }
        const box = boundsOf([...placed, r]);
        const front = w.kind === 'veranda' || w.kind === 'shop' ? (r.y + r.d) * 0.6 : w.kind === 'kitchen' || w.kind === 'bathroom' ? -r.y * 0.15 : 0;
        s.s = door + near * 0.35 - area(box) * 0.05 + front;
      }
      const top = Math.max(...ok.map((s) => s.s));
      const weights = ok.map((s) => Math.exp((s.s - top) * 1.4));
      let u = rnd() * weights.reduce((a, c) => a + c, 0);
      const at = ok[Math.max(0, weights.findIndex((v) => (u -= v) <= 0))];
      placed.push({ id: w.id, kind: w.kind, name: w.name, x: at.x, y: at.y, w: bw, d: bd, floor: 0, due: w.due, built: w.built });
    }
    let slab: Project['slab'] = null;
    if (upper.length) {
      const up = placeUpper(placed);
      if (!up) return null;
      placed.push(...up.rooms);
      const g = boundsOf(placed.filter((r) => up.over.includes(r.id)));
      slab = { over: up.over, due: Math.min(q.slabDue ?? Infinity, ...upper.map((u) => u.due)), stairs: g.x - room.x < 0.2 || g.x > 1.3 ? 'left' : 'right' };
    }
    // Slide the house so it sits in the middle of the land.
    const g = boundsOf(placed);
    const dx = snap((W + stair - g.w) / 2 - g.x);
    const rooms = placed.map((r) => ({ ...r, x: snap(r.x + dx) }));
    const out = [...ground, ...upper].map((w) => rooms.find((r) => r.id === w.id)!);
    return { version: 1, title: q.title ?? '', family: q.family, plot: q.plot, finish: q.finish, rooms: out, slab };
  }

  function placeUpper(placed: Room[]): { rooms: Room[]; over: string[] } | null {
    const base = placed.filter((r) => r.kind !== 'veranda');
    const living = base.find((r) => r.kind === 'living')!;
    const sets: { over: Room[]; box: Rect }[] = [];
    const n = base.length;
    for (let m = 1; m < 1 << n; m++) {
      const s = base.filter((_, i) => (m >> i) & 1);
      if (s.length > 4 || !s.includes(living)) continue;
      const box = boundsOf(s);
      if (Math.abs(s.reduce((a, r) => a + area(r), 0) - area(box)) < 0.05) sets.push({ over: s, box });
    }
    const wide = upper.map((u) => (u.kind === 'bathroom' ? 1.8 : 3));
    const total = wide.reduce((a, c) => a + c, 0);
    const good = sets.filter((s) => s.box.w >= total - 0.01 && s.box.d >= 4.4).sort((a, c) => area(a.box) - area(c.box))[0];
    if (!good) return null;
    const { box } = good;
    const depth = snap(Math.min(box.d - 1.4, Math.max(3, 9.6 / (box.w / upper.length))));
    if (depth < 2.5) return null;
    let x = box.x;
    const rooms = upper.map((u, i): Room => {
      const w = i === upper.length - 1 ? snap(box.x + box.w - x) : snap((wide[i] / total) * box.w);
      const r: Room = { id: u.id, kind: u.kind, name: u.name, x: snap(x), y: box.y, w, d: depth, floor: 1, due: u.due, built: u.built };
      x += w;
      return r;
    });
    return { rooms, over: good.over.map((r) => r.id) };
  }

  function judge(p: Project, b: Building, familiar: number | null): number {
    let s = (familiar ?? 50) / 100 * 3 + boundsRatio(p) * 4;
    const by = new Map(p.rooms.map((r) => [r.id, r]));
    for (const r of p.rooms) {
      if (r.kind === 'veranda') continue;
      const from = b.parent[r.id];
      const host = from ? by.get(from) : undefined;
      if (r.floor === 0 && r.kind !== 'living' && r.kind !== 'shop' && !from) s -= 2.5;
      if (host?.kind === 'bedroom' && r.kind !== 'bathroom') s -= 2;
      if (host && host.due > r.due) s -= 3;
      const glass = b.walls.flatMap((w) => w.openings).filter((o) => o.kind === 'window' && o.room === r.id).reduce((a, o) => a + o.width * (o.head - o.sill), 0);
      s -= Math.max(0, 1 - glass / windowNeed(r)) * (r.kind === 'bathroom' ? 0.5 : 1.6);
    }
    // The first stage should be one compact home, not scattered rooms.
    const first = p.rooms.filter((r) => r.floor === 0 && r.due <= p.family.moveIn);
    if (first.length) s += (first.reduce((a, r) => a + area(r), 0) / area(boundsOf(first))) * 2.5;
    const wet = p.rooms.filter((r) => r.floor === 0 && (r.kind === 'bathroom' || r.kind === 'kitchen'));
    for (let i = 1; i < wet.length; i++) s -= Math.max(0, Math.hypot(wet[i].x - wet[0].x, wet[i].y - wet[0].y) - 3) * 0.15;
    const front = b.walls.flatMap((w) => w.openings.map((o) => ({ w, o }))).find((v) => v.o.role === 'front');
    if (front?.w.dir === 'h' && front.w.a) s += 1;
    if (b.stairs && (b.stairs.x < 0 || b.stairs.x + b.stairs.w > p.plot.w || b.stairs.y + b.stairs.d > p.plot.d || p.rooms.some((r) => r.floor === 0 && overlap(b.stairs!, r) > 0.05))) s -= 6;
    return s;
  }
}

function differs(a: Project, b: Project): boolean {
  const shape = (p: Project) => {
    const l = p.rooms.find((r) => r.kind === 'living')!;
    return new Map(p.rooms.map((r) => [r.id, `${Math.sign(Math.round(r.x + r.w / 2 - l.x - l.w / 2))},${Math.sign(Math.round(r.y + r.d / 2 - l.y - l.d / 2))}`]));
  };
  const [x, y] = [shape(a), shape(b)];
  return [...x].filter(([k, v]) => y.get(k) !== v).length >= Math.max(1, Math.floor(x.size / 4));
}
