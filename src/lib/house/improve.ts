import { area, boundsOf, build, overlap } from './geometry';
import { blockers } from './problem';
import { type Scores, scores } from './score';
import { closeGaps, gaps, onGrid, onLand, resizeRoom } from './tidy';
import type { Project, Room } from './types';

/**
 * "Improve my house": tries many small changes to the family's own design and keeps the ones that make it better.
 * It is a search (simulated annealing), not a language model, so every result is checked by the same rules as the plan.
 * Rooms never lose more than a tenth of their size, nothing already built moves, and the wishes and dates stay the same.
 */
export type Goal = 'all' | 'light' | 'air' | 'privacy' | 'cost';
export const GOALS: Goal[] = ['all', 'light', 'air', 'privacy', 'cost'];
export interface Better {
  project: Project;
  scores: Scores;
  /** 0 to 100. */
  points: number;
}
export interface Improved {
  now: Better;
  ideas: Better[];
  tried: number;
}

const WEIGHT: Record<Goal, [number, number, number, number]> = {
  all: [30, 28, 24, 18], light: [62, 14, 10, 14], air: [14, 62, 10, 14], privacy: [14, 12, 60, 14], cost: [12, 12, 10, 66],
};

export function points(s: Scores, from: number, goal: Goal): number {
  const [l, a, p, c] = WEIGHT[goal];
  // Ten percent cheaper than now gives full marks for cost, ten percent dearer gives none.
  const cheap = from > 0 ? Math.max(0, Math.min(1, 0.5 - (s.cost / from - 1) * 5)) : 0.5;
  return Math.max(0, l * s.light + a * s.air + p * s.privacy + c * cheap - 6 * s.problems);
}

function random(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Tidies a changed design and answers null when it breaks a rule. `loose` allows rooms to change their size more. */
export function rules(base: Project, loose = false): (p: Project) => Project | null {
  const size = new Map(base.rooms.map((r) => [r.id, area(r)]));
  const total = base.rooms.reduce((s, r) => s + area(r), 0);
  const slimness = (r: Room) => Math.max(r.w / r.d, r.d / r.w);
  const slim = new Map(base.rooms.map((r) => [r.id, slimness(r)]));
  const wasBlocked = blockers(base).length;
  const [less, more, all] = loose ? [0.75, 1.35, 0.12] : [0.9, 1.16, 0.03];
  return (p) => {
    const land = onLand(p);
    if (!land) return null;
    const q = closeGaps(land);
    let sum = 0;
    for (const r of q.rooms) {
      const [was, is] = [size.get(r.id)!, area(r)];
      if (is < was * less - 0.01 || is > was * more + 0.01 || Math.min(r.w, r.d) < 1.4 || slimness(r) > Math.max(1.75, slim.get(r.id)! + 0.05)) return null;
      sum += is;
    }
    if (sum > total * (1 + all) + 0.01 || sum < total * (1 - all) - 0.01) return null;
    if (gaps(q.rooms).length) return null;
    for (const a of q.rooms) for (const b of q.rooms) if (a.id < b.id && a.floor === b.floor && overlap(a, b) > 0.011) return null;
    // The house stays one house, and rooms upstairs stay on their slab.
    const ground = q.rooms.filter((r) => !r.floor);
    const seen = new Set([ground[0].id]);
    const queue = [ground[0]];
    while (queue.length) {
      const a = queue.pop()!;
      for (const b of ground) if (!seen.has(b.id) && overlap({ x: a.x - 0.03, y: a.y - 0.03, w: a.w + 0.06, d: a.d + 0.06 }, b) > 0.03) (seen.add(b.id), queue.push(b));
    }
    if (seen.size !== ground.length) return null;
    const over = ground.filter((r) => q.slab?.over.includes(r.id));
    for (const r of q.rooms) if (r.floor && over.reduce((s, b) => s + overlap(r, b), 0) < area(r) * 0.98) return null;
    if (blockers(q).length > wasBlocked) return null;
    return q;
  };

}

/** All places where a room could join another ground floor room, also turned by a quarter. */
const spots = (p: Project, r: Room): Pick<Room, 'x' | 'y' | 'w' | 'd'>[] =>
  p.rooms.filter((h) => h.id !== r.id && !h.floor).flatMap((h) =>
    [[r.w, r.d], [r.d, r.w]].flatMap(([w, d]) => [
      [h.x + h.w, h.y], [h.x + h.w, h.y + h.d - d], [h.x - w, h.y], [h.x - w, h.y + h.d - d], [h.x, h.y + h.d], [h.x + h.w - w, h.y + h.d], [h.x, h.y - d], [h.x + h.w - w, h.y - d],
    ].map(([x, y]) => ({ x: r1(x), y: r1(y), w, d }))));

/** Moves a room towards one side of the house, to the place there that suits the whole design best. */
export function moveRoom(p: Project, id: string, to: 'left' | 'right' | 'front' | 'back'): Project | null {
  const r = p.rooms.find((q) => q.id === id);
  if (!r || r.built) return null;
  const base = onGrid(p);
  const fine = rules(base, true);
  const cost = scores(base).cost;
  const mid = (q: Room) => (to === 'left' ? -q.x - q.w / 2 : to === 'right' ? q.x + q.w / 2 : to === 'front' ? q.y + q.d / 2 : -q.y - q.d / 2);
  const options: Project[] = [];
  const put = (x: Partial<Room>) => ({ ...base, rooms: base.rooms.map((q) => (q.id === id ? { ...q, ...x } : q)) });
  if (r.floor) for (let k = 0.2; k <= 6; k += 0.2) options.push(put(to === 'left' || to === 'right' ? { x: r1(r.x + (to === 'left' ? -k : k)) } : { y: r1(r.y + (to === 'back' ? -k : k)) }));
  else for (const s of spots(base, r)) options.push(put(s));
  for (const o of base.rooms) if (o.id !== id && o.floor === r.floor) { const q = swapRooms(p, id, o.id); if (q) options.push(q); }
  let best: { p: Project; s: number } | null = null;
  // Where the room sits compared with the middle of the other rooms, so sliding the whole house does not count as moving.
  const place = (q: Project) => { const rest = q.rooms.filter((o) => o.id !== id && o.floor === r.floor); const me = q.rooms.find((o) => o.id === id)!; return mid(me) - (rest.length ? rest.reduce((s, o) => s + mid(o), 0) / rest.length : 0); };
  const was = place(base);
  for (const o of options) {
    const q = fine(o);
    if (!q) continue;
    const far = place(q) - was;
    if (far < 0.35) continue;
    const s = points(scores(q), cost, 'all') + Math.min(far, 4) * 3;
    if (!best || s > best.s) best = { p: q, s };
  }
  return best && { ...best.p, sample: undefined };
}

/** The same house seen in a mirror, left to right or front to back. */
const mirror = (p: Project, x: boolean): Project => ({ ...p, rooms: p.rooms.map((r) => (x ? { ...r, x: r1(p.plot.w - r.x - r.w) } : { ...r, y: r1(p.plot.d - r.y - r.d) })) });

/**
 * Changes the size of a room in the way that suits the house best. A room can grow to either side, and the best answer
 * is the one where every room keeps its door, its windows and its privacy. The first sizes in the list are preferred.
 */
export function resizeBest(p: Project, id: string, sizes: { w?: number; d?: number }[]): Project | null {
  const base = onGrid(p);
  const cost = scores(base).cost;
  const was = build(base).parent;
  let best: { p: Project; s: number } | null = null;
  sizes.forEach((size, i) => {
    for (const x of size.w === undefined ? [false] : [false, true]) for (const y of size.d === undefined ? [false] : [false, true]) {
      let q: Project | null = base;
      if (x) q = mirror(q, true);
      if (y) q = mirror(q, false);
      q = resizeRoom(q, id, size);
      if (!q) continue;
      if (x) q = mirror(q, true);
      if (y) q = mirror(q, false);
      q = closeGaps(onGrid(q), id);
      const r = q.rooms.find((o) => o.id === id)!;
      if ((size.w !== undefined && Math.abs(r.w - size.w) > 0.06) || (size.d !== undefined && Math.abs(r.d - size.d) > 0.06)) continue;
      const now = build(q).parent;
      const lost = q.rooms.filter((o) => was[o.id] && !now[o.id]).length;
      const moves = moved(base, q).length;
      const s = points(scores(q), cost, 'all') - lost * 40 - moves * 0.6 - i * 2 - blockers(q).length * 100;
      if (!best || s > best.s + 1e-6) best = { p: q, s };
    }
  });
  const got = best as { p: Project; s: number } | null;
  return got && got.s > -60 ? got.p : null;
}

/** Lets two rooms change places. Each takes the space of the other when their sizes are close enough. */
export function swapRooms(p: Project, a: string, b: string): Project | null {
  const [r, s] = [a, b].map((id) => p.rooms.find((q) => q.id === id));
  if (!r || !s || r.built || s.built || r.floor !== s.floor) return null;
  const fine = rules(onGrid(p), true);
  const at = (q: Room, x: Partial<Room>) => ({ ...q, ...x });
  const tries: [Partial<Room>, Partial<Room>][] = [
    [{ x: s.x, y: s.y, w: s.w, d: s.d }, { x: r.x, y: r.y, w: r.w, d: r.d }],
    [{ x: s.x, y: s.y }, { x: r.x, y: r.y }],
    [{ x: s.x, y: r1(s.y + s.d - r.d) }, { x: r.x, y: r1(r.y + r.d - s.d) }],
    [{ x: r1(s.x + s.w - r.w), y: s.y }, { x: r1(r.x + r.w - s.w), y: r.y }],
    // Rooms side by side share their space again in the other order.
    ...(Math.abs(r.x + r.w - s.x) < 0.02 ? [[{ x: r1(r.x + s.w) }, { x: r.x }] as [Partial<Room>, Partial<Room>]] : []),
    ...(Math.abs(s.x + s.w - r.x) < 0.02 ? [[{ x: s.x }, { x: r1(s.x + r.w) }] as [Partial<Room>, Partial<Room>]] : []),
    ...(Math.abs(r.y + r.d - s.y) < 0.02 ? [[{ y: r1(r.y + s.d) }, { y: r.y }] as [Partial<Room>, Partial<Room>]] : []),
    ...(Math.abs(s.y + s.d - r.y) < 0.02 ? [[{ y: s.y }, { y: r1(s.y + r.d) }] as [Partial<Room>, Partial<Room>]] : []),
  ];
  for (const [x, y] of tries) {
    const q = fine({ ...p, rooms: p.rooms.map((o) => (o.id === a ? at(o, x) : o.id === b ? at(o, y) : o)) });
    if (q) return { ...q, sample: undefined };
  }
  return null;
}

export function improve(start: Project, goal: Goal = 'all', o: { milliseconds?: number; seed?: number; tries?: number; count?: number } = {}): Improved {
  const { milliseconds = 2600, seed = 7, tries = 60_000, count = 3 } = o;
  const rnd = random(seed);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const base: Project = { ...onGrid(start), sample: false };
  const first = scores(base);
  /** The house as a whole must stay as compact, as far from its boundaries and as easy to enter as the family drew it. */
  const shape = (p: Project) => {
    const ground = p.rooms.filter((q) => !q.floor);
    const soon = ground.filter((q) => q.built || q.due <= p.family.moveIn);
    const box = boundsOf(ground);
    const living = p.rooms.find((q) => q.kind === 'living');
    const line = living ? living.y + living.d : 0;
    return {
      all: area(box), soon: soon.length ? area(boundsOf(soon)) : 0,
      side: Math.min(box.x, p.plot.w - box.x - box.w), rear: box.y, front: p.plot.d - box.y - box.d,
      wet: Math.max(0, ...ground.filter((q) => q.kind === 'kitchen' || q.kind === 'bathroom').map((q) => q.y + q.d - line)),
    };
  };
  const drawn = shape(base);
  const grade = (p: Project): Better | null => {
    const n = shape(p);
    if (n.all > drawn.all * 1.05 || n.soon > drawn.soon * 1.12 || n.side < Math.min(drawn.side, 1) - 0.01 || n.rear < Math.min(drawn.rear, 2.3) - 0.01 || n.front < Math.min(drawn.front, 2.5) - 0.01 || n.wet > Math.max(drawn.wet, 0.3) + 0.01) return null;
    const b = build(p);
    // People come in from the road, and never through a room that is built later.
    const door = b.walls.find((w) => w.openings.some((o) => o.role === 'front'));
    if (toRoad && !(door?.dir === 'h' && door.a)) return null;
    for (const q of p.rooms) {
      const from = p.rooms.find((o) => o.id === b.parent[q.id]);
      if (from && !from.built && from.due > q.due) return null;
    }
    const s = scores(p, b);
    if (s.cost > first.cost * (goal === 'cost' ? 1 : 1.03)) return null;
    return { project: p, scores: s, points: points(s, first.cost, goal) };
  };
  const entry = build(base).walls.find((w) => w.openings.some((o) => o.role === 'front'));
  const toRoad = entry?.dir === 'h' && !!entry.a;
  const now: Better = { project: base, scores: first, points: points(first, first.cost, goal) };
  const fine = rules(base);

  const free = base.rooms.filter((r) => !r.built);
  const frozen = base.rooms.some((r) => r.built);
  const put = (p: Project, id: string, x: Partial<Room>): Project => ({ ...p, rooms: p.rooms.map((r) => (r.id === id ? { ...r, ...x } : r)) });
  /** One random change. */
  const step = (p: Project): Project | null => {
    const { id } = pick(free);
    const r = p.rooms.find((q) => q.id === id)!;
    const u = rnd();
    if (u < 0.34) return resizeRoom(p, r.id, rnd() < 0.5 ? { w: r1(r.w + pick([-0.3, -0.2, -0.1, 0.1, 0.2, 0.3])) } : { d: r1(r.d + pick([-0.3, -0.2, -0.1, 0.1, 0.2, 0.3])) });
    if (u < 0.74) {
      // Take the room off and join it somewhere else, perhaps turned.
      if (r.floor) {
        const box = boundsOf(p.rooms.filter((q) => p.slab?.over.includes(q.id)));
        return put(p, r.id, { x: r1(box.x + rnd() * Math.max(0, box.w - r.w)), y: r1(rnd() < 0.7 ? box.y : box.y + rnd() * Math.max(0, box.d - r.d)) });
      }
      const [w, d] = rnd() < 0.45 ? [r.d, r.w] : [r.w, r.d];
      const h = pick(p.rooms.filter((q) => q.id !== r.id && !q.floor));
      if (!h) return null;
      const [x, y] = pick([
        [h.x + h.w, h.y], [h.x + h.w, h.y + h.d - d], [h.x - w, h.y], [h.x - w, h.y + h.d - d], [h.x, h.y + h.d], [h.x + h.w - w, h.y + h.d], [h.x, h.y - d], [h.x + h.w - w, h.y - d],
      ]);
      return put(p, r.id, { x: r1(x), y: r1(y), w, d });
    }
    if (u < 0.88) {
      // Two rooms change places.
      const s = pick(p.rooms.filter((q) => q.id !== r.id && q.floor === r.floor && !q.built));
      if (!s) return null;
      const next = put(put(p, r.id, { x: s.x, y: s.y, w: s.w, d: s.d }), s.id, { x: r.x, y: r.y, w: r.w, d: r.d });
      return next;
    }
    if (frozen) return null;
    if (u < 0.93) return { ...p, rooms: p.rooms.map((q) => ({ ...q, x: r1(p.plot.w - q.x - q.w) })), slab: p.slab && { ...p.slab, stairs: p.slab.stairs === 'left' ? 'right' : 'left' } };
    if (u < 0.96 && p.slab && !p.slab.built) return { ...p, slab: { ...p.slab, stairs: p.slab.stairs === 'left' ? 'right' : 'left' } };
    const [dx, dy] = [pick([-0.5, -0.2, 0, 0.2, 0.5]), pick([-0.5, -0.2, 0, 0.2, 0.5])];
    return { ...p, rooms: p.rooms.map((q) => ({ ...q, x: r1(q.x + dx), y: r1(q.y + dy) })) };
  };

  const top: Better[] = [];
  let tried = 0;
  const t0 = Date.now();
  let at = now;
  const long = () => Math.max((Date.now() - t0) / milliseconds, tried / tries);
  // Three runs from the family's own design. Each one starts bold and becomes careful.
  while (free.length && long() < 1) {
    const u = (long() * 3) % 1;
    const heat = 5 * (1 - u) ** 2 + 0.15;
    if (u < 0.01 && tried > 50) at = now;
    let next: Project | null = at.project;
    for (let k = rnd() < 0.3 ? 2 : 1; k > 0 && next; k--) next = step(next);
    tried++;
    const ok = next && fine(next);
    if (!ok) continue;
    const g = grade(ok);
    if (!g) continue;
    if (g.points > at.points || rnd() < Math.exp((g.points - at.points) / heat)) at = g;
    if (g.points > now.points + 1) {
      top.push(g);
      if (top.length > 240) top.sort((a, b) => b.points - a.points).splice(80);
    }
  }
  top.sort((a, b) => b.points - a.points);
  const ideas: Better[] = [];
  for (const g of top) {
    if (ideas.length >= count) break;
    if (ideas.every((i) => differs(i.project, g.project))) ideas.push({ ...g, project: { ...g.project, sample: undefined } });
  }
  return { now, ideas, tried };
}

/** How far a design is from another: the rooms that moved or changed. */
export function moved(a: Project, b: Project): { id: string; dx: number; dy: number; area: number }[] {
  // The place on the land does not matter, only how rooms sit to each other.
  const [ga, gb] = [boundsOf(a.rooms), boundsOf(b.rooms)];
  return a.rooms.flatMap((r) => {
    const q = b.rooms.find((o) => o.id === r.id);
    if (!q) return [];
    const [dx, dy] = [r1(q.x + q.w / 2 - gb.x - (r.x + r.w / 2 - ga.x)), r1(q.y + q.d / 2 - gb.y - (r.y + r.d / 2 - ga.y))];
    const more = Math.round((area(q) - area(r)) * 10) / 10;
    return Math.hypot(dx, dy) > 0.55 || Math.abs(more) >= 0.3 ? [{ id: r.id, dx, dy, area: more }] : [];
  });
}
const differs = (a: Project, b: Project) => moved(a, b).filter((m) => Math.hypot(m.dx, m.dy) > 1).length >= Math.max(1, Math.floor(a.rooms.length / 4));
