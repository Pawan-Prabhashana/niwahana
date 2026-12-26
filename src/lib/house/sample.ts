import type { PlannerProblem } from '../planner/engine';
import type { Project } from './types';

/** The family from page 6 of the proposal. */
export const sampleProject = (): Project => ({
  version: 1,
  title: '',
  sample: true,
  finish: 'standard',
  family: { people: 4, savings: 20, monthly: 0.9, rent: 0.25, moveIn: 24 },
  plot: { w: 15.2, d: 16.6, road: 'south' },
  rooms: [
    { id: 'living', kind: 'living', x: 3.5, y: 7.3, w: 4.5, d: 5, floor: 0, due: 24 },
    { id: 'kitchen', kind: 'kitchen', x: 3.5, y: 4.5, w: 2.6, d: 2.8, floor: 0, due: 24 },
    { id: 'bath1', kind: 'bathroom', x: 6.1, y: 4.5, w: 1.9, d: 2.8, floor: 0, due: 24 },
    { id: 'bed1', kind: 'bedroom', x: 8, y: 4.5, w: 3.3, d: 4, floor: 0, due: 24 },
    { id: 'bed2', kind: 'bedroom', x: 8, y: 8.5, w: 3.4, d: 3.5, floor: 0, due: 60 },
    { id: 'bath2', kind: 'bathroom', x: 11.3, y: 4.9, w: 1.6, d: 2.4, floor: 0, due: 96 },
    { id: 'upbed', kind: 'bedroom', x: 3.5, y: 4.5, w: 4.5, d: 3.6, floor: 1, due: 120 },
  ],
  slab: { over: ['living', 'kitchen', 'bath1'], due: 120, stairs: 'left' },
});

/** The same test prices as the proposal's program. They are sample values, not quotes. */
const COST: Record<string, number> = { living: 11, kitchen: 7, bath1: 6, bed1: 8, bed2: 8, bath2: 6, slab: 16, upbed: 9 };
const ORDER = ['living', 'kitchen', 'bath1', 'bed1', 'bed2', 'bath2', 'slab', 'upbed'];

export function sampleProblem(p: Project): PlannerProblem {
  const due = (id: string) => (id === 'slab' ? (p.slab?.due ?? 120) : p.rooms.find((r) => r.id === id)!.due);
  return {
    savings: p.family.savings,
    monthly: p.family.monthly,
    rent: p.family.rent,
    setup: 0.8,
    parts: ORDER.map((id, i) => ({
      id,
      cost: (id === 'slab' ? p.slab?.quote : p.rooms.find((r) => r.id === id)?.quote) ?? COST[id],
      due: due(id),
      first: i < 4,
      after: id === 'upbed' ? ['slab'] : undefined,
    })),
    early: [
      { id: 'foundation', with: 'living', helps: 'slab', now: 2.2, later: 6.5 },
      { id: 'pipes:bath2', with: 'bath1', helps: 'bath2', now: 0.3, later: 1.4 },
      { id: 'wall:bed2', with: 'bed1', helps: 'bed2', now: 0.5, later: 1.8 },
      { id: 'roof', with: 'living', helps: 'upbed', now: 0.4, later: 0.9 },
      { id: 'water:bath2', with: 'kitchen', helps: 'bath2', now: 0.3, later: 0.5 },
    ],
    joins: [],
  };
}
