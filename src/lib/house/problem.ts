import { type EarlyChoice, fitsPlanner, MAX_EARLY, type PlannerProblem } from '../planner/engine';
import { type Building, build, isOpen } from './geometry';
import { type Cost, type CostSheet, costSheet, reworkItems, toCost } from './costs';
import { sampleProblem } from './sample';
import { type Project, type Room, SLAB_ID } from './types';

/** Extra cost of bringing workers and tools back for each new stage, in lakhs. */
const SETUP = 0.8;

/** The rooms a family cannot move in without: a living room, a kitchen, a bathroom and a bedroom. */
export function essentials(p: Project): string[] {
  const pick = (kind: Room['kind']) => {
    const all = p.rooms.filter((r) => r.kind === kind);
    if (all.some((r) => r.built)) return [];
    return all.sort((a, b) => a.floor - b.floor || a.due - b.due).slice(0, 1).map((r) => r.id);
  };
  return [...pick('living'), ...pick('kitchen'), ...pick('bathroom'), ...pick('bedroom')];
}

export const unbuilt = (p: Project) => [...p.rooms.filter((r) => !r.built).map((r) => r.id), ...(p.slab && !p.slab.built ? [SLAB_ID] : [])];

export interface HouseProblem {
  problem: PlannerProblem;
  building: Building;
  sheet: CostSheet;
  /** Cost range for each part. A real quote has no range. */
  ranges: Record<string, Cost>;
  /** True once the family already has a liveable home, so no rent is counted. */
  livingThere: boolean;
}

export function toProblem(p: Project): HouseProblem {
  const building = build(p);
  const sheet = costSheet(p, building);
  if (p.sample) {
    const problem = sampleProblem(p);
    const ranges = Object.fromEntries(problem.parts.map((x) => [x.id, { low: x.cost * 0.9, mid: x.cost, high: x.cost * 1.2 }]));
    return { problem, building, sheet, ranges, livingThere: false };
  }
  const todo = unbuilt(p);
  if (!fitsPlanner(todo.length, essentials(p).length)) throw new Error('too-many-parts');
  const first = new Set(essentials(p));
  const livingThere = first.size === 0;
  const quote = (id: string) => (id === SLAB_ID ? p.slab?.quote : p.rooms.find((r) => r.id === id)?.quote);
  const ranges: Record<string, Cost> = {};
  for (const id of todo) {
    const q = quote(id);
    ranges[id] = q ? { low: q, mid: q, high: q } : sheet.cost[id];
  }
  const needsSlab = !!p.slab && !p.slab.built;
  const parts = todo.map((id) => {
    const r = p.rooms.find((q) => q.id === id);
    const due = id === SLAB_ID ? p.slab!.due : r!.due;
    const after: string[] = [];
    if (r?.floor === 1 && needsSlab) after.push(SLAB_ID);
    if (id === SLAB_ID) after.push(...p.slab!.over.filter((q) => todo.includes(q)));
    // If a bedroom upstairs is essential, the slab under it is essential too.
    const isFirst = first.has(id) || (id === SLAB_ID && [...first].some((q) => p.rooms.find((x) => x.id === q)?.floor === 1));
    return { id, cost: ranges[id].mid, due: isFirst ? Math.min(due, p.family.moveIn) : due, first: isFirst, after };
  });
  const items = reworkItems(p, building);
  const early: EarlyChoice[] = items.early
    .filter((e) => todo.includes(e.with) && todo.includes(e.helps) && !(first.has(e.with) && first.has(e.helps)))
    .map((e) => ({ id: e.id, with: e.with, helps: e.helps, now: toCost(e.now).mid, later: toCost(e.later).mid }))
    .sort((a, b) => b.later - b.now - (a.later - a.now))
    .slice(0, MAX_EARLY);
  const joins = items.joins
    .filter((j) => todo.includes(j.second))
    .map((j) => ({ id: j.id, first: j.first, second: j.second, cost: toCost(j.lines).mid }));
  // Work next to something already built always happens later than it, so it is part of the price.
  for (const j of joins.filter((q) => !todo.includes(q.first))) parts.find((x) => x.id === j.second)!.cost += j.cost;
  return {
    problem: {
      parts, early, joins: joins.filter((j) => todo.includes(j.first)),
      savings: p.family.savings, monthly: p.family.monthly, rent: livingThere ? 0 : p.family.rent, setup: SETUP,
    },
    building, sheet, ranges, livingThere,
  };
}

/** Reasons a project cannot be planned yet. Each one is a message key for the screen. */
export function blockers(p: Project): string[] {
  const out: string[] = [];
  const has = (k: Room['kind']) => p.rooms.some((r) => r.kind === k);
  if (!has('living')) out.push('needLiving');
  if (!has('kitchen')) out.push('needKitchen');
  if (!has('bathroom')) out.push('needBathroom');
  if (!has('bedroom')) out.push('needBedroom');
  if (!fitsPlanner(unbuilt(p).length, essentials(p).length)) out.push('tooMany');
  if (p.rooms.length && !unbuilt(p).length) out.push('allBuilt');
  if (p.rooms.some((r) => r.floor === 1) && !p.slab) out.push('needSlab');
  for (let i = 0; i < p.rooms.length; i++)
    for (let j = i + 1; j < p.rooms.length; j++) {
      const [a, b] = [p.rooms[i], p.rooms[j]];
      if (a.floor !== b.floor) continue;
      const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const d = Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y);
      if (w > 0.05 && d > 0.05 && !out.includes('overlap')) out.push('overlap');
    }
  if (p.rooms.every((r) => isOpen(r.kind)) && p.rooms.length) out.push('needLiving');
  return [...new Set(out)];
}
