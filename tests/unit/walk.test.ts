import { describe, expect, it } from 'vitest';
import { limitsOf, tourPath } from '@/lib/house/furnish';
import { build, FLOOR_1 } from '@/lib/house/geometry';
import { suggestLayouts } from '@/lib/house/layout';
import { sampleProject } from '@/lib/house/sample';
import type { Project } from '@/lib/house/types';
import { GROUND, Walker } from '@/lib/house/walk';
import { HouseMaker } from '@/lib/three/house';
import { Materials } from '@/lib/three/materials';
import { Kit } from '@/lib/three/kit';

const wish = (kind: string, due: number, floor = 0) => ({ kind, due, floor }) as never;
const family = { people: 5, savings: 30, monthly: 1, rent: 0.3, moveIn: 24 };
const core = [wish('living', 24), wish('kitchen', 24), wish('bathroom', 24), wish('bedroom', 24)];
const extra = [[wish('bedroom', 60)], [wish('bedroom', 60), wish('bedroom', 96, 1)], [wish('bedroom', 24), wish('bathroom', 60), wish('bedroom', 96, 1), wish('bathroom', 96, 1)], [wish('veranda', 60), wish('shop', 72), wish('dining', 24)]];
const plots = [{ w: 15.2, d: 16.6 }, { w: 9, d: 20 }, { w: 18, d: 20 }];
const houses: Project[] = [sampleProject(), { ...sampleProject(), finish: 'basic' }, ...plots.flatMap((p, i) => extra.flatMap((x, j) => suggestLayouts({ family, finish: j % 2 ? 'basic' : 'standard', plot: { ...p, road: 'south' }, wishes: [...core, ...x] }, { milliseconds: 30_000, tries: 400, count: 4, seed: 3 + i * 7 + j }).map((k) => k.project)))];

const draw = (p: Project, stage: number, walk: boolean) => {
  const b = build(p);
  const stageOf = Object.fromEntries([...p.rooms.map((r) => [r.id, r.floor ? 2 : r.due > 24 ? 1 : 0]), ['slab', 2]]);
  const here = (id: string) => stageOf[id] <= stage;
  const kit = new Kit(new Materials(1, () => {}), 1);
  const maker = new HouseMaker(kit, { project: p, building: b, stage, stageOf, early: ['foundation'], highlight: true, roof: true, walk });
  const front = tourPath(p.rooms.filter((r) => here(r.id)), b)[0];
  maker.make(front);
  return { b, here, kit, maker, front, plan: kit.plan(1024, 2048) };
};

describe(`the 3D house and walking in ${houses.length} different homes`, () => {
  it('draws every stage with complete shapes and a light picture that fits', () => {
    for (const p of houses) for (const stage of [0, 2]) {
      const { plan, maker } = draw(p, stage, stage === 2);
      for (const q of plan.quads) {
        expect(q.p.every(Number.isFinite)).toBe(true);
        expect(q.st.every((v) => v > -0.02 && v < 1.02), `${q.st}`).toBe(true);
      }
      expect(plan.packed.height).toBeLessThanOrEqual(2048);
      expect(plan.probes.every(Number.isFinite)).toBe(true);
      expect(maker.solids.every((s) => s.w > 0 && s.d > 0)).toBe(true);
    }
  });
  it('lets a person reach every room from the gate, also upstairs', () => {
    const missed: string[] = [];
    houses.forEach((p, i) => {
      const { b, here, maker, front } = draw(p, 2, true);
      const legs = new Walker(p, b, here, maker.solids);
      const start = { x: front?.x ?? p.plot.w / 2, y: Math.min(p.plot.d - 0.3, front?.y ?? p.plot.d - 0.5), z: GROUND };
      for (const r of p.rooms) {
        if (!here(r.id)) continue;
        const [x, y] = limitsOf(r, b).entries[0] ?? [r.x + r.w / 2, r.y + r.d / 2];
        const way = legs.find(start, { x, y, z: r.floor ? FLOOR_1 : 0 });
        const end = way.at(-1) ?? start;
        if (Math.hypot(end.x - x, end.y - y) > 0.55) missed.push(`house ${i} ${r.id} ${p.plot.w}x${p.plot.d}`);
      }
    });
    expect(missed).toEqual([]);
  });
  it('never walks through a wall or out of the land', () => {
    const p = sampleProject();
    const { b, here, maker, front } = draw(p, 2, true);
    const legs = new Walker(p, b, here, maker.solids);
    let me = { x: front!.x, y: p.plot.d - 0.3, z: GROUND };
    let seed = 5;
    for (let i = 0; i < 40; i++) {
      seed = (seed * 16807) % 2147483647;
      const to = { x: ((seed % 1000) / 1000) * p.plot.w, y: ((seed % 777) / 777) * p.plot.d, z: 0 };
      for (const q of legs.find(me, to)) {
        const n = Math.max(1, Math.ceil(Math.hypot(q.x - me.x, q.y - me.y) / 0.05));
        const from = { ...me };
        for (let k = 1; k <= n; k++) {
          me = { x: from.x + ((q.x - from.x) * k) / n, y: from.y + ((q.y - from.y) * k) / n, z: me.z };
          expect(legs.blocked(me.x, me.y, me.z, 0.18), `${me.x},${me.y},${me.z}`).toBe(false);
          me.z = legs.floorAt(me.x, me.y, me.z);
        }
      }
    }
  });
});
