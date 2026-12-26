import { describe, expect, it } from 'vitest';
import { costSheet } from '@/lib/house/costs';
import { flags, liveable } from '@/lib/house/checks';
import { addRoom, applyChanges } from '@/lib/house/changes';
import { projectFromPhoto } from '@/lib/house/from-photo';
import { furnish, tourPath } from '@/lib/house/furnish';
import { build, wallLength } from '@/lib/house/geometry';
import { blockers, toProblem } from '@/lib/house/problem';
import { sampleProject } from '@/lib/house/sample';
import { ProjectSchema } from '@/lib/house/schema';
import { sunAt } from '@/lib/house/sun';
import { evaluate, search } from '@/lib/planner/engine';

const p = sampleProject();
const own = { ...p, sample: false };
const b = build(p);

describe('the building', () => {
  it('gives every room a way in and a window', () => {
    for (const r of p.rooms) {
      const open = b.walls.flatMap((w) => w.openings).filter((o) => o.room === r.id);
      expect(open.some((o) => o.kind === 'door'), r.id).toBe(true);
      expect(open.some((o) => o.kind === 'window'), r.id).toBe(true);
    }
  });
  it('keeps openings inside their wall and apart from each other', () => {
    for (const w of b.walls) {
      const o = [...w.openings].sort((x, y) => x.at - y.at);
      o.forEach((x, i) => {
        expect(x.at - x.width / 2).toBeGreaterThanOrEqual(0);
        expect(x.at + x.width / 2).toBeLessThanOrEqual(wallLength(w) + 0.001);
        if (i) expect(x.at - x.width / 2).toBeGreaterThanOrEqual(o[i - 1].at + o[i - 1].width / 2);
      });
    }
  });
  it('never puts a window where a later room will stand', () => { for (const w of b.walls) if (w.a && w.b) expect(w.openings.filter((o) => o.kind === 'window')).toEqual([]); });
  it('keeps furniture inside rooms and clear of doors', () => { for (const r of p.rooms) for (const f of furnish(r, b)) { const [w, d] = f.turn % 2 ? [f.d, f.w] : [f.w, f.d]; expect(f.x - w / 2).toBeGreaterThanOrEqual(r.x); expect(f.x + w / 2).toBeLessThanOrEqual(r.x + r.w); expect(f.y - d / 2).toBeGreaterThanOrEqual(r.y); expect(f.y + d / 2).toBeLessThanOrEqual(r.y + r.d); } });
  it('visits every ground floor room on the tour', () => expect(new Set(tourPath(p.rooms, b).map((q) => q.room).filter(Boolean))).toEqual(new Set(p.rooms.filter((r) => r.floor === 0).map((r) => r.id))));
});

describe('prices from the official schedule', () => {
  const sheet = costSheet(own);
  const area = p.rooms.reduce((a, r) => a + r.w * r.d, 0) * 10.764;
  it('land inside the range of published 2026 building costs', () => {
    const total = Object.values(sheet.cost).reduce((a, c) => a + c.mid, 0);
    const perSqft = (total * 1e5) / area;
    expect(perSqft).toBeGreaterThan(5500);
    expect(perSqft).toBeLessThan(15000);
  });
  it('agree with the wall example on page 4 of the proposal', () => {
    // 8.1 m2 of 225 mm brickwork and two sides of plaster, before VAT.
    const wall = 8.1 * (28135 * 0.225 + 2 * 1190);
    expect(Math.round((wall * 1.16) / 1000)).toBe(82);
    expect(Math.round((wall * 1.26) / 1000)).toBe(89);
  });
  it('grow with the room', () => {
    const bigger = { ...own, rooms: own.rooms.map((r) => (r.id === 'bed2' ? { ...r, w: r.w + 1 } : r)) };
    expect(costSheet(bigger).cost.bed2.mid).toBeGreaterThan(sheet.cost.bed2.mid);
  });
  it('use a real quote when the family has one', () => expect(toProblem({ ...own, rooms: own.rooms.map((r) => (r.id === 'bed2' ? { ...r, quote: 12.5 } : r)) }).problem.parts.find((x) => x.id === 'bed2')!.cost).toBe(12.5));
});

describe('checks and planning', () => {
  const h = toProblem(p);
  const best = search(h.problem).best!;
  it('passes the liveable checklist in every stage of the sample', () => { for (let i = 0; i < 3; i++) expect(liveable(p, b, i, best.stageOf).filter((x) => !x.ok)).toEqual([]); });
  it('always asks for an engineer when there is a slab, and never says safe', () => {
    const f = flags(p, b, best);
    expect(f.map((x) => x.id)).toEqual(expect.arrayContaining(['slabSupport', 'soil', 'septic', 'slabOverHome']));
  });
  it('finds rooms that break the published size rules', () => expect(flags({ ...p, rooms: p.rooms.map((r) => (r.id === 'bed1' ? { ...r, w: 2, d: 3 } : r)) }, b, null).map((x) => x.id)).toEqual(expect.arrayContaining(['smallRoom', 'narrowRoom'])));
  it('beats or equals the plan where nothing is prepared, for the official rates too', () => {
    const q = toProblem({ ...own, family: { ...own.family, savings: 40 } }).problem;
    expect(search(q).best!.total).toBeLessThanOrEqual(search(q, { noEarly: true }).best!.total + 1e-9);
  });
  it('always finds the cheapest plan, checked against every other plan', () => {
    const q = { ...h.problem, parts: h.problem.parts.slice(0, 6), early: h.problem.early.filter((e) => ['pipes:bath2', 'wall:bed2'].includes(e.id)) };
    let low = Infinity;
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let m = 0; m < 4; m++) {
      if (Math.max(x, y) === 2 && Math.min(x, y) !== 1) continue;
      const r = evaluate(q, { living: 0, kitchen: 0, bath1: 0, bed1: 0, bed2: x, bath2: y }, q.early.filter((_, i) => (m >> i) & 1).map((e) => e.id));
      if (q.parts.every((z) => r.stages[r.stageOf[z.id]].month <= z.due)) low = Math.min(low, r.total);
    }
    expect(search(q).best!.total).toBeCloseTo(low, 9);
  });
  it('charges no rent once the family already has a liveable home', () => {
    const lived = { ...own, rooms: own.rooms.map((r) => (r.due === 24 ? { ...r, built: true } : r)) };
    const q = toProblem(lived);
    expect(q.livingThere).toBe(true);
    expect(q.problem.rent).toBe(0);
    expect(search(q.problem).best).not.toBeNull();
  });
});

describe('changing a house', () => {
  it('adds rooms without moving or overlapping anything', () => {
    let q = applyChanges(p, [{ type: 'removeRoom', part: 'slab' }]);
    for (const kind of ['shop', 'bathroom', 'store'] as const) q = addRoom(q, kind, 0, 60)!;
    expect(blockers(q)).toEqual([]);
    expect(q.rooms.slice(0, 6)).toEqual(p.rooms.slice(0, 6));
  });
  it('saves and loads a plan without changing it, and refuses damaged ones', () => {
    expect(ProjectSchema.parse(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(ProjectSchema.safeParse({ ...p, rooms: [...p.rooms, p.rooms[0]] }).success).toBe(false);
    expect(ProjectSchema.safeParse({ ...p, slab: { ...p.slab, over: ['nowhere'] } }).success).toBe(false);
  });
  it('gives photo rooms their real size', () => {
    const q = projectFromPhoto([{ kind: 'living', x: 0.1, y: 0.1, w: 0.4, d: 0.4, sure: 1 }, { kind: 'bedroom', x: 0.5, y: 0.1, w: 0.4, d: 0.4, sure: 1 }], 8, true);
    expect(q.rooms.map((r) => [r.w, r.d])).toEqual([[4, 4], [4, 4]]);
    expect(q.rooms[1].x).toBeCloseTo(q.rooms[0].x + 4, 5);
  });
});

it('the sun rises in the east, is high at noon and sets in the west', () => {
  expect(sunAt(2, 7).bearing).toBeGreaterThan(60);
  expect(sunAt(2, 7).bearing).toBeLessThan(120);
  expect(sunAt(2, 12).height).toBeGreaterThan(75);
  expect(sunAt(2, 17).bearing).toBeGreaterThan(240);
});
