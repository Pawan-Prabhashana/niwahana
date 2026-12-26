import model from './arrangement.json';
import shares from './shares.json';
import { boundsOf, type Building, build, isOuter, wallLength } from '../house/geometry';
import type { Project } from '../house/types';

/**
 * A small neural network trained on 16,988 real homes from ResPlan (CC BY 4.0).
 * It learned to tell real homes from the same homes with their room names mixed up,
 * so its score says how familiar a room arrangement looks. It says nothing about safety.
 * Training code: ml/layout. The features below must match ml/layout/features.py.
 */
const KINDS = ['living', 'kitchen', 'bedroom', 'bathroom'] as const;
type Kind = (typeof KINDS)[number];

export interface PlanRoom {
  kind: Kind;
  x: number;
  y: number;
  area: number;
  /** Share of the room's edge that faces outside. */
  outside: number;
  near: number[];
}

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);

export function features(rs: PlanRoom[], front: [number, number]): Record<string, number> {
  const size = Math.sqrt(rs.reduce((a, r) => a + r.area, 0));
  const idx = Object.fromEntries(KINDS.map((k) => [k, rs.map((_, i) => i).filter((i) => rs[i].kind === k)])) as Record<Kind, number[]>;
  const main = idx.living.reduce((a, b) => (rs[b].area > rs[a].area ? b : a), idx.living[0]);
  const dist = (i: number, x: number, y: number) => Math.hypot(rs[i].x - x, rs[i].y - y) / size;
  const f: Record<string, number> = {};
  for (const k of KINDS) {
    const q = idx[k];
    f[`${k}_front`] = mean(q.map((i) => dist(i, ...front)));
    f[`${k}_outside`] = mean(q.map((i) => rs[i].outside));
    f[`${k}_neighbours`] = mean(q.map((i) => rs[i].near.length)) / rs.length;
    f[`${k}_to_living`] = mean(q.map((i) => dist(i, rs[main].x, rs[main].y)));
    f[`${k}_touch_living`] = mean(q.map((i) => Number(rs[i].near.includes(main))));
  }
  const near = (a: Kind, b: Kind) => (idx[b].length ? mean(idx[a].map((i) => Number(rs[i].near.some((j) => idx[b].includes(j))))) : 0);
  f.bed_touch_bath = near('bedroom', 'bathroom');
  f.bath_touch_kitchen = near('bathroom', 'kitchen');
  f.bed_touch_bed = near('bedroom', 'bedroom');
  f.bed_touch_kitchen = near('bedroom', 'kitchen');
  const cx = rs.reduce((a, r) => a + r.x * r.area, 0) / size ** 2;
  const cy = rs.reduce((a, r) => a + r.y * r.area, 0) / size ** 2;
  f.living_centre = dist(main, cx, cy);
  f.has_kitchen = Number(idx.kitchen.length > 0);
  f.rooms = rs.length / 10;
  return f;
}

export function network(f: Record<string, number>): number {
  let v = model.features.map((k, i) => (f[k] - model.mean[i]) / model.std[i]);
  model.weights.forEach((w, l) => {
    const out = model.bias[l].map((b, j) => b + v.reduce((a, x, i) => a + x * w[i][j], 0));
    v = l < model.weights.length - 1 ? out.map((x) => Math.max(0, x)) : out;
  });
  return 1 / (1 + Math.exp(-v[0]));
}

/** Ground floor of a project as the network sees it. Null when there is not enough to judge. */
export function toPlan(p: Project, b: Building = build(p)): { rooms: PlanRoom[]; front: [number, number] } | null {
  const use: Record<string, Kind> = { living: 'living', dining: 'living', kitchen: 'kitchen', bedroom: 'bedroom', bathroom: 'bathroom' };
  const rs = p.rooms.filter((r) => r.floor === 0 && use[r.kind]);
  if (rs.length < 4 || !rs.some((r) => r.kind === 'living') || !rs.some((r) => r.kind === 'bedroom')) return null;
  const at = new Map(rs.map((r, i) => [r.id, i]));
  let front: [number, number] = [p.plot.w / 2, p.plot.d];
  const rooms = rs.map((r): PlanRoom => ({ kind: use[r.kind], x: r.x + r.w / 2, y: r.y + r.d / 2, area: r.w * r.d, outside: 0, near: [] }));
  for (const w of b.walls) {
    if (w.floor) continue;
    for (const o of w.openings) if (o.role === 'front') front = w.dir === 'h' ? [w.from + o.at, w.line] : [w.line, w.from + o.at];
    const [i, j] = [at.get(w.a ?? ''), at.get(w.b ?? '')];
    if (isOuter(w) || i === undefined || j === undefined) for (const k of [i, j]) { if (k !== undefined) rooms[k].outside += wallLength(w) / (2 * (rs[k].w + rs[k].d)); }
    else if (wallLength(w) > 0.35) {
      if (!rooms[i].near.includes(j)) rooms[i].near.push(j);
      if (!rooms[j].near.includes(i)) rooms[j].near.push(i);
    }
  }
  return { rooms, front };
}

/** 0 to 100: how this arrangement ranks among real homes the network never trained on. */
export function familiarity(p: Project, b?: Building): number | null {
  const plan = toPlan(p, b);
  if (!plan) return null;
  const s = network(features(plan.rooms, plan.front));
  const q = model.realScores;
  if (s <= q[0]) return Math.round((s / q[0]) * 5);
  for (let i = 1; i < q.length; i++) if (s <= q[i]) return Math.round(((i - 1 + (s - q[i - 1]) / (q[i] - q[i - 1] || 1)) / (q.length - 1)) * 100);
  return 100;
}

/** Where a room's share of the home falls among real homes with the same number of bedrooms, 0 to 100. */
export function sizeRank(p: Project, id: string): number | null {
  const beds = String(Math.min(5, Math.max(1, p.rooms.filter((r) => r.kind === 'bedroom').length))) as keyof typeof shares;
  const r = p.rooms.find((q) => q.id === id);
  if (!r) return null;
  const q = (shares[beds] as Partial<Record<string, number[]>>)[r.kind];
  const total = p.rooms.filter((x) => (KINDS as readonly string[]).includes(x.kind)).reduce((a, x) => a + x.w * x.d, 0);
  if (!q || !total) return null;
  const s = (r.w * r.d) / total;
  let i = q.findIndex((v) => s < v);
  if (i < 0) i = q.length;
  return Math.round((i / q.length) * 100);
}

export const boundsRatio = (p: Project) => {
  const g = p.rooms.filter((r) => r.floor === 0);
  const b = boundsOf(g);
  return g.reduce((a, r) => a + r.w * r.d, 0) / (b.w * b.d || 1);
};
