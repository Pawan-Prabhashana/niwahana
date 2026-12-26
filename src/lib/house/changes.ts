import type { Change, Story } from '../ai/schema';
import { suggestLayouts, type LayoutRequest, type Wish } from './layout';
import { type Project, type Room, SLAB_ID } from './types';

export const PERCH = 25.29;

/** The requirements screen: everything the family confirms before a plan is made. */
export interface Needs {
  people: number;
  savings: number;
  monthly: number;
  rent: number;
  moveIn: number;
  plot: { w: number; d: number };
  wishes: Wish[];
  /** Values the family did not give, so the screen can ask about them. */
  guessed: string[];
}

export function toNeeds(s: Story): Needs {
  const guessed: string[] = [];
  const use = <T,>(k: string, v: T | null | undefined, other: T): T => {
    if (v !== null && v !== undefined) return v;
    guessed.push(k);
    return other;
  };
  const moveIn = use('moveIn', s.moveIn, 24);
  let plot = { w: 15, d: 16.9 };
  if (s.plot?.width && s.plot.depth) plot = { w: s.plot.width, d: s.plot.depth };
  else if (s.plot?.perches) {
    // Most small plots are a little deeper than they are wide.
    const m2 = s.plot.perches * PERCH;
    const w = Math.round(Math.sqrt(m2 / 1.12) * 10) / 10;
    plot = { w, d: Math.round((m2 / w) * 10) / 10 };
    guessed.push('shape');
  } else guessed.push('plot');
  const wishes: Wish[] = [];
  for (const r of s.rooms) for (let i = 0; i < r.count; i++) wishes.push({ kind: r.kind, floor: r.floor, due: r.built ? 0 : (r.due ?? moveIn), built: r.built ?? undefined });
  for (const kind of ['bedroom', 'bathroom', 'kitchen', 'living'] as const)
    if (!wishes.some((w) => w.kind === kind && w.floor === 0 && w.due <= moveIn)) wishes.unshift({ kind, floor: 0, due: moveIn });
  const order = ['living', 'kitchen', 'bathroom', 'bedroom'];
  wishes.sort((a, b) => a.floor - b.floor || a.due - b.due || (order.indexOf(a.kind) + 9) % 9 - ((order.indexOf(b.kind) + 9) % 9));
  return { people: use('people', s.people, 4), savings: use('savings', s.savings, 15), monthly: use('monthly', s.monthly, 0.7), rent: use('rent', s.rent, 0), moveIn, plot, wishes, guessed };
}

/** Building parts still to do. Upstairs rooms also need one slab. */
export const countParts = (w: Wish[]) => w.filter((x) => !x.built).length + (w.some((x) => x.floor === 1) ? 1 : 0);

export function toRequest(n: Needs, base: { road?: Project['plot']['road']; finish?: Project['finish']; title?: string } = {}): LayoutRequest {
  return {
    family: { people: n.people, savings: n.savings, monthly: n.monthly, rent: n.rent, moveIn: n.moveIn },
    plot: { ...n.plot, road: base.road ?? 'south' },
    finish: base.finish ?? 'standard',
    title: base.title,
    wishes: n.wishes.map((w) => (w.built ? w : { ...w, due: Math.max(1, w.due) })),
  };
}

export const partInfo = (p: Project) => [
  ...p.rooms.map((r) => ({ id: r.id, kind: r.kind, floor: r.floor, due: r.due, built: r.built })),
  ...(p.slab ? [{ id: SLAB_ID, kind: 'slab' as const, floor: 1 as const, due: p.slab.due, built: p.slab.built }] : []),
];

/** Applies confirmed changes. New rooms are placed next to the house without moving anything that is there. */
export function applyChanges(p: Project, changes: Change[]): Project {
  let out: Project = { ...p, family: { ...p.family }, rooms: p.rooms.map((r) => ({ ...r })), slab: p.slab ? { ...p.slab, over: [...p.slab.over] } : null };
  const f = out.family;
  const step = (now: number, op: 'set' | 'add', v: number, min = 0) => Math.max(min, Math.round((op === 'set' ? v : now + v) * 1000) / 1000);
  for (const c of changes) {
    if (c.type === 'money') f[c.field] = step(f[c.field], c.op, c.value);
    else if (c.type === 'people') f.people = Math.min(20, step(f.people, c.op, c.value, 1));
    else if (c.type === 'moveIn') {
      const was = f.moveIn;
      f.moveIn = step(was, c.op, c.value, 1);
      // Rooms that were needed on moving in still are.
      for (const r of out.rooms) if (!r.built && r.due <= was) r.due = f.moveIn;
    } else if (c.type === 'due') {
      if (c.part === SLAB_ID && out.slab) out.slab.due = step(out.slab.due, c.op, c.value, 1);
      const r = out.rooms.find((q) => q.id === c.part);
      if (r) {
        r.due = step(r.due, c.op, c.value, 1);
        if (r.floor === 1 && out.slab) out.slab.due = Math.min(out.slab.due, r.due);
      }
    } else if (c.type === 'removeRoom') {
      if (c.part === SLAB_ID) {
        out.rooms = out.rooms.filter((r) => r.floor === 0);
        out.slab = null;
      } else {
        out.rooms = out.rooms.filter((r) => r.id !== c.part);
        if (out.slab) {
          out.slab.over = out.slab.over.filter((id) => id !== c.part);
          if (!out.slab.built && !out.rooms.some((r) => r.floor === 1)) out.slab = null;
        }
      }
      out.sample = false;
    } else {
      out = addRoom(out, c.kind, c.floor, c.due) ?? out;
      out.sample = false;
    }
  }
  if (out.slab && !out.slab.built) out.slab.due = Math.min(out.slab.due, ...out.rooms.filter((r) => r.floor === 1).map((r) => r.due));
  return out;
}

const nextId = (p: Project, stem: string) => {
  for (let i = 1; ; i++) if (!p.rooms.some((r) => r.id === `${stem}${i}`)) return `${stem}${i}`;
};

/** Finds the best free place beside the house for one more room. */
export function addRoom(p: Project, kind: Room['kind'], floor: 0 | 1, due: number, size?: [number, number]): Project | null {
  const DEFAULT: Record<Room['kind'], [number, number]> = { living: [4.2, 4.5], kitchen: [2.8, 3], bathroom: [1.8, 2.4], bedroom: [3.2, 3.4], dining: [3, 3], veranda: [3.6, 1.6], store: [1.8, 2], shop: [3, 3.4] };
  const [w0, d0] = size ?? DEFAULT[kind];
  const id = nextId(p, `${kind}-`);
  if (floor === 1) {
    const over = p.slab ? p.rooms.filter((r) => p.slab!.over.includes(r.id)) : p.rooms.filter((r) => r.floor === 0 && r.kind === 'living');
    if (!over.length) return null;
    const x0 = Math.min(...over.map((r) => r.x));
    const y0 = Math.min(...over.map((r) => r.y));
    const x1 = Math.max(...over.map((r) => r.x + r.w));
    const y1 = Math.max(...over.map((r) => r.y + r.d));
    const upper = p.rooms.filter((r) => r.floor === 1);
    for (const [w, d] of [[w0, d0], [d0, w0], [Math.min(x1 - x0, w0), Math.min(y1 - y0 - 1.2, d0)], [2.5, 3.4]] as const)
      for (let y = y0; y + d <= y1 + 0.01; y += 0.2)
        for (let x = x0; x + w <= x1 + 0.01; x += 0.1) {
          const r = { x: +x.toFixed(1), y: +y.toFixed(1), w: +w.toFixed(1), d: +d.toFixed(1) };
          const free = upper.every((q) => r.x >= q.x + q.w - 0.01 || q.x >= r.x + r.w - 0.01 || r.y >= q.y + q.d - 0.01 || q.y >= r.y + r.d - 0.01);
          const held = over.reduce((s, q) => s + Math.max(0, Math.min(r.x + r.w, q.x + q.w) - Math.max(r.x, q.x)) * Math.max(0, Math.min(r.y + r.d, q.y + q.d) - Math.max(r.y, q.y)), 0);
          if (free && held > r.w * r.d * 0.99 && r.w >= 1.5 && r.d >= 1.5) return { ...p, rooms: [...p.rooms, { id, kind, floor: 1, due, ...r }], slab: p.slab ?? { over: over.map((q) => q.id), due, stairs: 'left' } };
        }
    return null;
  }
  const ground = p.rooms.filter((r) => r.floor === 0);
  let best: { r: Room; s: number } | null = null;
  for (const [w, d] of [[w0, d0], [d0, w0]] as const)
    for (const h of ground)
      for (const [x, y] of [
        [h.x + h.w, h.y], [h.x + h.w, h.y + h.d - d], [h.x - w, h.y], [h.x - w, h.y + h.d - d],
        [h.x, h.y + h.d], [h.x + h.w - w, h.y + h.d], [h.x, h.y - d], [h.x + h.w - w, h.y - d],
      ]) {
        const r: Room = { id, kind, floor: 0, due, x: +x.toFixed(1), y: +y.toFixed(1), w, d };
        if (r.x < 0 || r.y < 0 || r.x + w > p.plot.w || r.y + d > p.plot.d) continue;
        if (ground.some((q) => Math.min(r.x + w, q.x + q.w) - Math.max(r.x, q.x) > 0.02 && Math.min(r.y + d, q.y + q.d) - Math.max(r.y, q.y) > 0.02)) continue;
        let s = 0;
        for (const q of ground) {
          const ox = Math.min(r.x + w, q.x + q.w) - Math.max(r.x, q.x);
          const oy = Math.min(r.y + d, q.y + q.d) - Math.max(r.y, q.y);
          const touch = Math.abs(ox) < 0.02 ? Math.max(0, oy) : Math.abs(oy) < 0.02 ? Math.max(0, ox) : 0;
          if (touch >= 1.1) s += touch + (q.kind === 'living' || q.kind === 'dining' ? 4 : q.kind === 'bathroom' ? 0 : 1);
        }
        // Do not close off the front of the living room unless this is a veranda.
        if (h.kind === 'living' && Math.abs(y - (h.y + h.d)) < 0.02) s += kind === 'veranda' ? 6 : -5;
        if (kind === 'shop') s += (r.y + d) * 0.3;
        if (p.slab && !p.slab.over.includes(h.id) && kind === 'veranda') s -= 1;
        if (!best || s > best.s) best = { r, s };
      }
  return best ? { ...p, rooms: [...p.rooms, best.r] } : null;
}

export { suggestLayouts };
