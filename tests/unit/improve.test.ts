import { describe, expect, it } from 'vitest';
import { flags } from '@/lib/house/checks';
import { area, build, overlap } from '@/lib/house/geometry';
import { GOALS, improve, moveRoom, resizeBest, swapRooms } from '@/lib/house/improve';
import { suggestLayouts } from '@/lib/house/layout';
import { blockers } from '@/lib/house/problem';
import { sampleProject } from '@/lib/house/sample';
import { ProjectSchema } from '@/lib/house/schema';
import { scores } from '@/lib/house/score';
import { gaps } from '@/lib/house/tidy';

describe('scores', () => {
  it('see more daylight with a bigger window wall, and less behind another room', () => {
    const p = sampleProject();
    const s = scores(p);
    for (const r of p.rooms) expect(Number.isFinite(s.rooms[r.id].daylight), r.id).toBe(true);
    expect(s.light).toBeGreaterThan(0.2);
    expect(s.light).toBeLessThanOrEqual(1);
    const tight = { ...p, plot: { ...p.plot, w: 12.9 } };
    expect(scores(tight).rooms.bed2.daylight).toBeLessThan(s.rooms.bed2.daylight);
  });
});

describe('improve my house', () => {
  const [other] = suggestLayouts({ family: { people: 5, savings: 25, monthly: 1, rent: 0, moveIn: 24 }, plot: { w: 14, d: 18, road: 'west' }, finish: 'basic', wishes: (['living', 'kitchen', 'bathroom', 'bedroom', 'bedroom', 'dining'] as const).map((kind) => ({ kind, floor: 0 as const, due: 24 })) }, { tries: 500, milliseconds: 60000 });
  for (const [name, p] of [['the sample', sampleProject()], ['a generated home', other.project]] as const)
    it(`finds better versions of ${name} that keep every rule`, () => {
      for (const goal of GOALS) {
        const got = improve(p, goal, { tries: 2500, milliseconds: 60_000 });
        expect(got.ideas.length, goal).toBeGreaterThan(0);
        const was = scores({ ...p, sample: false });
        for (const i of got.ideas) {
          expect(i.points).toBeGreaterThan(got.now.points);
          expect(ProjectSchema.safeParse(JSON.parse(JSON.stringify(i.project))).success).toBe(true);
          expect(blockers(i.project)).toEqual([]);
          expect(gaps(i.project.rooms)).toEqual([]);
          expect(flags(i.project, build(i.project), null).filter((f) => f.level === 'fix').length).toBeLessThanOrEqual(flags(p, build(p), null).filter((f) => f.level === 'fix').length);
          for (const r of p.rooms) {
            const q = i.project.rooms.find((o) => o.id === r.id)!;
            expect(q.due).toBe(r.due);
            expect(area(q)).toBeGreaterThan(area(r) * 0.89);
          }
          for (const a of i.project.rooms) for (const b of i.project.rooms) if (a.id < b.id && a.floor === b.floor) expect(overlap(a, b)).toBeLessThan(0.02);
        }
        if (goal === 'light') expect(got.ideas[0].scores.light).toBeGreaterThan(was.light);
        if (goal === 'cost') expect(got.ideas[0].scores.cost).toBeLessThan(was.cost);
      }
    }, 240_000);

  it('never moves a room that is already built', () => {
    const p = sampleProject();
    const q = { ...p, rooms: p.rooms.map((r) => (r.due <= 24 ? { ...r, built: true } : r)) };
    for (const i of improve(q, 'all', { tries: 1500, milliseconds: 60_000 }).ideas)
      for (const r of q.rooms.filter((o) => o.built)) expect(i.project.rooms.find((o) => o.id === r.id)).toMatchObject({ x: r.x, y: r.y, w: r.w, d: r.d });
  }, 60_000);
});

describe('moving and swapping rooms by asking', () => {
  it('moves rooms to the side that was asked for, or says it cannot', () => {
    const p = sampleProject();
    let done = 0;
    for (const r of p.rooms) for (const to of ['left', 'right', 'front', 'back'] as const) {
      const q = moveRoom(p, r.id, to);
      if (!q) continue;
      done++;
      expect(blockers(q)).toEqual([]);
      expect(gaps(q.rooms)).toEqual([]);
      for (const a of q.rooms) for (const b of q.rooms) if (a.id < b.id && a.floor === b.floor) expect(overlap(a, b)).toBeLessThan(0.02);
    }
    expect(done).toBeGreaterThan(9);
    expect(moveRoom({ ...p, rooms: p.rooms.map((r) => ({ ...r, built: true })) }, 'kitchen', 'left')).toBeNull();
  });
  it('swaps the kitchen and the bathroom', () => {
    const p = sampleProject();
    const q = swapRooms(p, 'kitchen', 'bath1')!;
    expect(q.rooms.find((r) => r.id === 'bath1')!.x).toBeLessThan(q.rooms.find((r) => r.id === 'kitchen')!.x);
    expect(gaps(q.rooms)).toEqual([]);
  });
});

describe('changing the size of a room', () => {
  it('keeps every inside door when a room grows or shrinks', () => {
    const p = sampleProject();
    const was = build(p).parent;
    for (const r of p.rooms) for (const by of [-0.3, 0.3, 0.5]) for (const k of ['w', 'd'] as const) {
      const q = resizeBest(p, r.id, [{ [k]: +(r[k] + by).toFixed(1) }]);
      if (!q) continue;
      const now = build(q).parent;
      expect(q.rooms.filter((o) => was[o.id] && !now[o.id]).map((o) => o.id), `${r.id} ${k} ${by}`).toEqual([]);
      expect(gaps(q.rooms)).toEqual([]);
      expect(blockers(q)).toEqual([]);
    }
    expect(resizeBest(p, 'kitchen', [{ w: 2.9, d: 3.1 }])).not.toBeNull();
  });
  it('finds better versions for most homes, also after they were changed by hand', () => {
    const homes = [1, 2, 3, 4, 5, 6].flatMap((seed) => suggestLayouts({ family: { people: 4, savings: 20, monthly: 1, rent: 0, moveIn: 24 }, plot: { w: 13 + seed, d: 17, road: 'south' }, finish: 'standard', wishes: (['living', 'kitchen', 'bathroom', 'bedroom', 'bedroom'] as const).map((kind, i) => ({ kind, floor: 0 as const, due: i > 3 ? 60 : 24 })) }, { tries: 300, milliseconds: 60000, seed, count: 2 }).map((i) => i.project));
    homes.push(resizeBest(sampleProject(), 'kitchen', [{ w: 2.9, d: 3.1 }])!);
    const found = homes.filter((h) => improve(h, 'all', { tries: 4000, milliseconds: 60_000 }).ideas.length);
    expect(found.length / homes.length).toBeGreaterThan(0.7);
  }, 120_000);
});
