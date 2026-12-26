import { describe, expect, it } from 'vitest';
import { canPass, cuts, FACES, type Furniture, furnish, limitsOf, TALL, tourPath } from '@/lib/house/furnish';
import { build, overlap, type Rect } from '@/lib/house/geometry';
import { suggestLayouts } from '@/lib/house/layout';
import { sampleProject } from '@/lib/house/sample';
import type { Project } from '@/lib/house/types';

const rect = (f: Furniture): Rect => { const [w, d] = f.turn % 2 ? [f.d, f.w] : [f.w, f.d]; return { x: f.x - w / 2, y: f.y - d / 2, w, d }; };
const wish = (kind: string, due: number, floor = 0) => ({ kind, due, floor }) as never;
const family = { people: 5, savings: 30, monthly: 1, rent: 0.3, moveIn: 24 };
const plots = [{ w: 15.2, d: 16.6 }, { w: 9, d: 20 }, { w: 18, d: 20 }, { w: 12, d: 21 }];
const core = [wish('living', 24), wish('kitchen', 24), wish('bathroom', 24), wish('bedroom', 24)];
const extra = [[wish('bedroom', 60)], [wish('bedroom', 60), wish('bedroom', 96, 1)], [wish('bedroom', 24), wish('bathroom', 60), wish('bedroom', 96, 1), wish('bathroom', 96, 1)], [wish('veranda', 60), wish('shop', 72), wish('dining', 24)]];
const houses: Project[] = [sampleProject(), ...plots.flatMap((p, i) => extra.flatMap((x, j) => suggestLayouts({ family, finish: 'standard', plot: { ...p, road: 'south' }, wishes: [...core, ...x] }, { milliseconds: 30_000, tries: 500, count: 6, seed: 5 + i * 7 + j }).map((k) => k.project)))];

describe(`furniture in ${houses.length} different houses`, () => {
  const all = houses.flatMap((p) => { const b = build(p); return p.rooms.map((r) => ({ p, b, r, items: furnish(r, b), q: limitsOf(r, b) })); });
  it('has enough houses to mean something', () => expect(houses.length).toBeGreaterThan(50));
  it('never puts anything tall in front of a window', () => {
    for (const { items, q } of all) for (const f of items) if (TALL.includes(f.item)) for (const w of q.windows) expect(overlap(rect(f), w.rect), f.item).toBeLessThan(0.02);
  });
  it('keeps wardrobes out of the view from the door to every window, and away from the door', () => {
    for (const { items, q } of all) for (const f of items) {
      if (f.item !== 'wardrobe') continue;
      const lost = q.views.filter((v) => cuts(v, rect(f))).length / (q.views.length || 1);
      expect(lost).toBeLessThanOrEqual(0.17);
      for (const a of q.arrivals) expect(overlap(rect(f), a)).toBeLessThan(0.02);
    }
    const p = sampleProject();
    const b = build(p);
    for (const r of p.rooms.filter((x) => x.kind === 'bedroom')) {
      const w = furnish(r, b).find((f) => f.item === 'wardrobe')!;
      expect(limitsOf(r, b).views.some((v) => cuts(v, rect(w))), r.id).toBe(false);
    }
  });
  it('gives the front of the house matching windows', () => {
    const b = build(sampleProject());
    const front = b.walls.find((w) => w.openings.some((o) => o.role === 'front'))!;
    const [door, ...windows] = [...front.openings].sort((x) => (x.kind === 'door' ? -1 : 1));
    expect(windows).toHaveLength(2);
    expect(windows[0].width).toBe(windows[1].width);
    expect(Math.abs(windows[0].at - door.at)).toBeCloseTo(Math.abs(windows[1].at - door.at), 5);
  });
  it('hangs no kitchen cupboard over a window', () => {
    for (const { items, q } of all) for (const f of items) {
      if (f.item !== 'counter' || f.underWindow) continue;
      const [fx, fy] = FACES[f.turn];
      const c = rect({ ...f, x: f.x - fx * (f.d / 2 - 0.17), y: f.y - fy * (f.d / 2 - 0.17), w: f.w * 0.6, d: 0.34 });
      for (const w of q.windows) expect(overlap(c, w.rect)).toBeLessThan(0.01);
    }
  });
  it('always lets people watch TV straight ahead from the sofa', () => {
    for (const { items } of all) {
      const tv = items.find((f) => f.item === 'tv');
      if (!tv) continue;
      const sofa = items.find((f) => f.item === 'sofa')!;
      expect(sofa).toBeDefined();
      expect((sofa.turn + 2) % 4).toBe(tv.turn);
      const [fx, fy] = FACES[sofa.turn];
      const ahead = (tv.x - sofa.x) * fx + (tv.y - sofa.y) * fy;
      const aside = Math.abs((tv.x - sofa.x) * fy) + Math.abs((tv.y - sofa.y) * fx);
      expect(ahead).toBeGreaterThan(1.3);
      expect(aside).toBeLessThanOrEqual(0.41);
    }
  });
  it('keeps doors clear, items apart and a way through every room', () => {
    for (const { items, q, r } of all) {
      const rs = items.map(rect);
      rs.forEach((a, i) => {
        for (const d of q.doors) expect(overlap(a, d)).toBeLessThan(0.02);
        for (const c of rs.slice(i + 1)) expect(overlap(a, c)).toBeLessThan(0.01);
        expect(a.x).toBeGreaterThanOrEqual(r.x);
        expect(a.x + a.w).toBeLessThanOrEqual(r.x + r.w);
      });
      expect(canPass(q, rs), r.kind).toBe(true);
    }
  });
  it('leads the guided tour around the furniture, not through it', () => {
    for (const p of houses.slice(0, 40)) {
      const b = build(p);
      const items = p.rooms.filter((r) => !r.floor).flatMap((r) => furnish(r, b).map(rect));
      const path = tourPath(p.rooms, b);
      for (let i = 1; i < path.length; i++) {
        const [a, c] = [path[i - 1], path[i]];
        const n = Math.ceil(Math.hypot(c.x - a.x, c.y - a.y) / 0.1);
        for (let k = 0; k <= n; k++) { const [x, y] = [a.x + ((c.x - a.x) * k) / (n || 1), a.y + ((c.y - a.y) * k) / (n || 1)]; expect(items.some((f) => x > f.x && x < f.x + f.w && y > f.y && y < f.y + f.d)).toBe(false); }
      }
    }
  });
  it('still furnishes nearly every room', () => {
    const share = (kind: string, item: string) => { const v = all.filter((x) => x.r.kind === kind); return v.filter((x) => x.items.some((f) => f.item === item)).length / v.length; };
    const got = { tv: share('living', 'tv'), sofa: share('living', 'sofa'), bed: share('bedroom', 'bed'), wardrobe: share('bedroom', 'wardrobe'), fridge: share('kitchen', 'fridge'), counter: share('kitchen', 'counter'), toilet: share('bathroom', 'toilet') };
    console.log(houses.length, got);
    for (const [k, v] of Object.entries(got)) expect(v, k).toBeGreaterThan(0.9);
  });
});

describe('outside stairs', () => {
  const two = houses.filter((p) => p.slab).map((p) => ({ p, b: build(p) }));
  it('never hide a window', () => {
    expect(two.length).toBeGreaterThan(20);
    for (const { b } of two) {
      const s = b.stairs!;
      for (const w of b.walls) for (const o of w.openings) {
        if (o.kind !== 'window' || w.floor || w.dir !== 'v') continue;
        const near = Math.min(Math.abs(w.line - s.x), Math.abs(w.line - s.x - s.w)) < 1;
        // The lowest steps are below the window sill.
        const [y0, y1] = s.up === 'rear' ? [s.y, s.y + s.d - 1.1] : [s.y + 1.1, s.y + s.d];
        if (near) expect(Math.min(w.from + o.at + o.width / 2, y1) - Math.max(w.from + o.at - o.width / 2, y0)).toBeLessThan(0.01);
      }
    }
  });
  it('stay on the land and out of the rooms', () => {
    let good = 0;
    for (const { p, b } of two) if (b.stairs!.x >= -0.01 && b.stairs!.y >= -0.01 && b.stairs!.x + 1 <= p.plot.w + 0.01 && b.stairs!.y + b.stairs!.d <= p.plot.d + 0.01 && p.rooms.every((r) => r.floor || overlap(b.stairs!, r) < 0.05)) good++;
    expect(good / two.length).toBeGreaterThan(0.95);
  });
});
