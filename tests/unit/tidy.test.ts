import { describe, expect, it } from 'vitest';
import { flags } from '@/lib/house/checks';
import { AIR, build, isOpen, isOuter, overlap } from '@/lib/house/geometry';
import { suggestLayouts } from '@/lib/house/layout';
import { sampleProject } from '@/lib/house/sample';
import { closeGaps, gaps, resizeRoom, SLOT, tidy } from '@/lib/house/tidy';
import type { Project } from '@/lib/house/types';

/** Every window must look at open ground, now and in every later stage. */
export function shutWindows(p: Project): string[] {
  const b = build(p);
  const bad: string[] = [];
  for (const w of b.walls)
    for (const o of w.openings) {
      if (o.kind !== 'window') continue;
      if (!isOuter(w) && !p.rooms.some((r) => (r.id === w.a || r.id === w.b) && isOpen(r.kind))) bad.push(`${o.room} looks into a room`);
      const far = (o.sill > 1.2 ? AIR.vent : AIR.window) - 0.05;
      const out = w.a === o.room ? 1 : -1;
      const line = out > 0 ? w.line + 0.05 : w.line - far;
      const at = w.from + o.at - o.width / 2;
      const strip = w.dir === 'h' ? { x: at, y: line, w: o.width, d: far - 0.05 } : { x: line, y: at, w: far - 0.05, d: o.width };
      for (const r of p.rooms) if (r.id !== o.room && r.floor === w.floor && !isOpen(r.kind) && overlap(r, strip) > 0.02) bad.push(`${o.room} looks at ${r.id}`);
    }
  return bad;
}

const homes = (): Project[] => {
  const out: Project[] = [];
  for (let seed = 1; seed <= 12; seed++) {
    const wishes = [
      { kind: 'living' as const, floor: 0 as const, due: 24 }, { kind: 'kitchen' as const, floor: 0 as const, due: 24 }, { kind: 'bathroom' as const, floor: 0 as const, due: 24 }, { kind: 'bedroom' as const, floor: 0 as const, due: 24 },
      ...(seed % 2 ? [{ kind: 'bedroom' as const, floor: 0 as const, due: 60 }, { kind: 'bathroom' as const, floor: 0 as const, due: 90 }] : []),
      ...(seed % 3 ? [{ kind: 'bedroom' as const, floor: 1 as const, due: 120 }] : [{ kind: 'store' as const, floor: 0 as const, due: 70 }]),
    ];
    out.push(...suggestLayouts({ family: { people: 4, savings: 20, monthly: 1, rent: 0, moveIn: 24 }, plot: { w: 14 + (seed % 4), d: 17, road: 'south' }, finish: 'standard', wishes }, { count: 6, milliseconds: 60000, tries: 900, seed: seed * 31 }).map((i) => i.project));
  }
  return out;
};

describe('windows and gaps', () => {
  it('gives every window open air in 60 and more generated homes and in the sample home', () => {
    const list = [sampleProject(), ...homes()];
    expect(list.length).toBeGreaterThan(60);
    for (const p of list) {
      expect(shutWindows(p)).toEqual([]);
      expect(gaps(p.rooms)).toEqual([]);
    }
  }, 120_000);

  it('never puts a bedroom window in front of a room that stands a little way off', () => {
    // The case a visitor found: a bathroom 10 cm away from the bedroom.
    const p = sampleProject();
    const apart = { ...p, rooms: p.rooms.map((r) => (r.id === 'bath2' ? { ...r, x: r.x + 0.1 } : r)) };
    expect(shutWindows(apart)).toEqual([]);
    const fixed = tidy(apart);
    expect(gaps(fixed.rooms)).toEqual([]);
    expect(build(fixed).parent.bath2).toBe('bed1');
  });

  it('closes slots of every width up to the limit without making rooms overlap', () => {
    for (let g = 1; g <= SLOT * 10; g++)
      for (const [id, k] of [['bath2', 'x'], ['bed2', 'y']] as const) {
        const p = sampleProject();
        const q = closeGaps({ ...p, rooms: p.rooms.map((r) => (r.id === id ? { ...r, [k]: +(r[k] + g / 10).toFixed(1) } : r)) });
        expect(gaps(q.rooms, SLOT)).toEqual([]);
        for (const a of q.rooms) for (const b of q.rooms) if (a.id < b.id && a.floor === b.floor) expect(overlap(a, b)).toBeLessThan(0.02);
      }
  });

  it('asks about a gap that is too narrow to walk through, and leaves finished rooms alone', () => {
    const p = sampleProject();
    const q = tidy({ ...p, rooms: p.rooms.map((r) => (r.id === 'bath2' ? { ...r, x: r.x + 0.7 } : r)) });
    expect(flags(q, build(q), null).some((f) => f.id === 'gap')).toBe(true);
    const built = { ...p, rooms: p.rooms.map((r) => ({ ...r, built: true, ...(r.id === 'bath2' ? { x: 11.5 } : {}) })) };
    expect(tidy(built).rooms.find((r) => r.id === 'bath2')!.x).toBe(11.5);
  });

  it('moves attached rooms along when a room changes its size', () => {
    const p = sampleProject();
    const q = resizeRoom(p, 'bed1', { w: 3.8 })!;
    expect(q.rooms.find((r) => r.id === 'bed1')!.w).toBe(3.8);
    expect(q.rooms.find((r) => r.id === 'bath2')!.x).toBeCloseTo(11.8);
    expect(gaps(q.rooms)).toEqual([]);
    const small = resizeRoom(p, 'bed1', { w: 2.9 })!;
    expect(small.rooms.find((r) => r.id === 'bath2')!.x).toBeCloseTo(10.9);
    // Too big for the land: nothing happens.
    expect(resizeRoom(p, 'living', { w: 30 })).toBeNull();
  });
});
