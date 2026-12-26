import { describe, expect, it } from 'vitest';
import check from './arrangement-check.json';
import { familiarity, features, network, type PlanRoom } from '@/lib/ml/arrangement';
import { suggestLayouts } from '@/lib/house/layout';
import { blockers, toProblem } from '@/lib/house/problem';
import { overlap } from '@/lib/house/geometry';
import { sampleProject } from '@/lib/house/sample';

describe('room arrangement model', () => {
  it('gives the same features and score as the Python code that trained it', () => {
    const rooms = (check.rooms as [PlanRoom['kind'], number, number, number, number, [number, number][]][]).map(([kind, x, y, area, outside, near]) => ({ kind, x, y, area, outside, near: near.map((n) => n[0]) }));
    const f = features(rooms, check.front as [number, number]);
    for (const [k, v] of Object.entries(check.features)) expect(f[k], k).toBeCloseTo(v, 6);
    expect(network(f)).toBeCloseTo(check.score, 3);
  });
  it('prefers a sensible home to the same home with its rooms mixed up', () => {
    const p = sampleProject();
    const mixed = { ...p, rooms: p.rooms.map((r) => ({ ...r, kind: ({ living: 'bathroom', kitchen: 'bedroom', bath1: 'living' } as Record<string, typeof r.kind>)[r.id] ?? r.kind })) };
    expect(familiarity(p)!).toBeGreaterThan(familiarity(mixed)!);
  });
});

describe('layout ideas', () => {
  const base = { family: { people: 5, savings: 30, monthly: 1, rent: 0.3, moveIn: 24 }, finish: 'standard' as const };
  const wish = (kind: string, due: number, floor = 0) => ({ kind, due, floor }) as never;
  const cases = [
    { plot: { w: 15.2, d: 16.6, road: 'south' as const }, wishes: [wish('living', 24), wish('kitchen', 24), wish('bathroom', 24), wish('bedroom', 24), wish('bedroom', 60), wish('bedroom', 96, 1)] },
    { plot: { w: 9, d: 20, road: 'east' as const }, wishes: [wish('living', 12), wish('kitchen', 12), wish('bathroom', 12), wish('bedroom', 12), wish('bedroom', 48)] },
    { plot: { w: 18, d: 20, road: 'north' as const }, wishes: [wish('living', 24), wish('kitchen', 24), wish('bathroom', 24), wish('bedroom', 24), wish('bedroom', 24), wish('veranda', 60), wish('shop', 72)] },
  ];
  it.each(cases)('fits the land without overlaps, plot $plot.w x $plot.d', (c) => {
    const ideas = suggestLayouts({ ...base, ...c }, { milliseconds: 20000, tries: 1500 });
    expect(ideas.length).toBeGreaterThanOrEqual(2);
    for (const { project: p } of ideas) {
      expect(blockers(p)).toEqual([]);
      for (const r of p.rooms) {
        expect(r.x).toBeGreaterThanOrEqual(-0.01);
        expect(r.x + r.w).toBeLessThanOrEqual(p.plot.w + 0.01);
        expect(r.y + r.d).toBeLessThanOrEqual(p.plot.d + 0.01);
        for (const q of p.rooms) if (q !== r && q.floor === r.floor) expect(overlap(r, q)).toBeLessThan(0.02);
      }
      expect(() => toProblem(p)).not.toThrow();
    }
  });
});
