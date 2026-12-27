import type { PlanResult } from '../planner/engine';
import { area, type Building, boundsOf, existsAt, isOpen, overlap, underSlab, windowNeed } from './geometry';
import { gaps } from './tidy';
import { type Project, type Room, SLAB_ID } from './types';

/**
 * Checks that help a family prepare for a professional. They never say a design is safe.
 * Room sizes, window area, coverage and rear space come from the UDA Planning and Development Regulations 2021
 * (Gazette 2235/54, Schedules 6 and 7, Regulation 70). They apply inside UDA areas, so local rules may differ.
 */

export const LIVEABLE = ['roof', 'door', 'toilet', 'cook', 'sleep', 'water', 'power', 'access'] as const;
export type LiveableId = (typeof LIVEABLE)[number];
export interface LiveableItem {
  id: LiveableId;
  ok: boolean;
  have?: number;
  need?: number;
}

/** One person for every 4 m2 of bedroom, and one for every 8 m2 of living room. */
export const sleeps = (rooms: Room[]) => rooms.reduce((n, r) => n + (r.kind === 'bedroom' ? Math.max(1, Math.floor(area(r) / 4)) : r.kind === 'living' ? Math.floor(area(r) / 8) : 0), 0);

export function liveable(p: Project, b: Building, stage: number, stageOf: Record<string, number>): LiveableItem[] {
  const here = p.rooms.filter((r) => existsAt(p, r.id, stage, stageOf));
  const has = (k: Room['kind']) => here.some((r) => r.kind === k);
  const slab = !!p.slab && existsAt(p, SLAB_ID, stage, stageOf);
  const have = sleeps(here);
  const reach = here.filter((r) => !isOpen(r.kind)).every((r) => {
    // A room is reachable through a finished room or through its own outside door.
    const from = b.parent[r.id];
    return !from || here.some((q) => q.id === from) || b.walls.some((w) => (w.a === r.id || w.b === r.id) && (!w.a || !w.b));
  });
  return [
    { id: 'roof', ok: here.length > 0 && here.every((r) => r.floor === 0 || slab) },
    { id: 'door', ok: has('living') },
    { id: 'toilet', ok: has('bathroom') },
    { id: 'cook', ok: has('kitchen') },
    { id: 'sleep', ok: have >= p.family.people, have, need: p.family.people },
    { id: 'water', ok: has('kitchen') && has('bathroom') },
    { id: 'power', ok: here.length > 0 },
    { id: 'access', ok: reach },
  ];
}

export type FlagId =
  | 'smallRoom' | 'narrowRoom' | 'lowWindow' | 'coverage' | 'rear' | 'outsidePlot' | 'wideSpan' | 'slabSupport' | 'upperOutside'
  | 'slabUnprepared' | 'slabOverHome' | 'ownDoor' | 'throughBedroom' | 'stairsFit' | 'septic' | 'soil' | 'farDrain' | 'gap';
export interface Flag {
  id: FlagId;
  level: 'fix' | 'ask';
  who: 'family' | 'engineer' | 'council' | 'plumber';
  room?: string;
  /** The second room, when two are involved. */
  other?: string;
  have?: number;
  need?: number;
  /** Stage this matters in, or undefined for the whole house. */
  stage?: number;
}

const MIN: Partial<Record<Room['kind'], [number, number]>> = { kitchen: [5.5, 1.8], bathroom: [2, 1.5] };

export function flags(p: Project, b: Building, plan: PlanResult | null): Flag[] {
  const out: Flag[] = [];
  const rooms = p.rooms.filter((r) => !isOpen(r.kind));
  const living = rooms.filter((r) => ['living', 'dining', 'bedroom'].includes(r.kind)).sort((x, y) => area(y) - area(x));
  for (const r of rooms) {
    const [a, w] = MIN[r.kind] ?? (living.includes(r) ? (living[0] === r ? [9.5, 2.5] : [8.5, 2.5]) : [0, 0]);
    if (area(r) < a - 0.05) out.push({ id: 'smallRoom', level: 'fix', who: 'family', room: r.id, have: area(r), need: a });
    if (Math.min(r.w, r.d) < w - 0.01) out.push({ id: 'narrowRoom', level: 'fix', who: 'family', room: r.id, have: Math.min(r.w, r.d), need: w });
    if (living.includes(r)) {
      const glass = b.walls.flatMap((q) => q.openings).filter((o) => o.kind === 'window' && o.room === r.id).reduce((s, o) => s + o.width * (o.head - o.sill), 0);
      if (glass < windowNeed(r) * 0.9) out.push({ id: 'lowWindow', level: 'ask', who: 'council', room: r.id, have: glass, need: windowNeed(r) });
    }
    if (b.parent[r.id] === null && r.floor === 0 && r.kind !== 'living' && r.kind !== 'shop') out.push({ id: 'ownDoor', level: 'ask', who: 'family', room: r.id });
    const from = p.rooms.find((q) => q.id === b.parent[r.id]);
    if (from?.kind === 'bedroom' && r.kind !== 'bathroom' && r.kind !== 'store') out.push({ id: 'throughBedroom', level: 'ask', who: 'family', room: r.id });
  }
  for (const g of gaps(p.rooms)) out.push({ id: 'gap', level: 'fix', who: 'family', room: g.a, other: g.b, have: g.wide });
  const ground = p.rooms.filter((r) => r.floor === 0);
  const used = ground.reduce((s, r) => s + area(r), 0);
  const plot = p.plot.w * p.plot.d;
  if (used / plot > 0.65) out.push({ id: 'coverage', level: 'ask', who: 'council', have: (used / plot) * 100, need: 65 });
  const g = boundsOf(ground);
  if (ground.length && g.y < 2.3 - 0.01) out.push({ id: 'rear', level: 'ask', who: 'council', have: Math.max(0, g.y), need: 2.3 });
  if (p.rooms.some((r) => r.x < -0.01 || r.y < -0.01 || r.x + r.w > p.plot.w + 0.01 || r.y + r.d > p.plot.d + 0.01)) out.push({ id: 'outsidePlot', level: 'fix', who: 'family' });
  if (p.slab) {
    const over = ground.filter((r) => underSlab(p, r.id));
    for (const r of over) if (Math.min(r.w, r.d) > 4) out.push({ id: 'wideSpan', level: 'ask', who: 'engineer', room: r.id, have: Math.min(r.w, r.d), need: 4 });
    for (const r of p.rooms.filter((q) => q.floor === 1)) {
      const held = over.reduce((s, q) => s + overlap(r, q), 0);
      if (held < area(r) * 0.98) out.push({ id: 'upperOutside', level: 'fix', who: 'engineer', room: r.id });
    }
    out.push({ id: 'slabSupport', level: 'ask', who: 'engineer' });
    if (b.stairs && (b.stairs.x < 0 || b.stairs.x + b.stairs.w > p.plot.w || b.stairs.y < 0 || b.stairs.y + b.stairs.d > p.plot.d || ground.some((r) => overlap(b.stairs!, r) > 0.1))) out.push({ id: 'stairsFit', level: 'fix', who: 'engineer' });
    const s = plan?.stageOf[SLAB_ID];
    if (plan && s !== undefined && s > 0) {
      out.push({ id: 'slabOverHome', level: 'ask', who: 'engineer', stage: s });
      if (!plan.early.includes('foundation')) out.push({ id: 'slabUnprepared', level: 'ask', who: 'engineer', stage: s });
    }
  }
  const baths = ground.filter((r) => r.kind === 'bathroom');
  if (baths.length > 1) {
    const far = Math.max(...baths.slice(1).map((r) => Math.hypot(r.x - baths[0].x, r.y - baths[0].y)));
    if (far > 6) out.push({ id: 'farDrain', level: 'ask', who: 'plumber', have: far, need: 6 });
  }
  if (baths.length) out.push({ id: 'septic', level: 'ask', who: 'plumber' });
  out.push({ id: 'soil', level: 'ask', who: 'engineer' });
  return out.sort((x, y) => Number(x.level === 'ask') - Number(y.level === 'ask'));
}
