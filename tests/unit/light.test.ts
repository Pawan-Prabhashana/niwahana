import { describe, expect, it } from 'vitest';
import { Baker, type BakeQuad, type Daylight, pack, type Sheet, shine } from '@/lib/three/light/bake';

const white: Daylight = { dir: [0, 1, 0], sun: [0, 0, 0], zenith: [1, 1, 1], horizon: [1, 1, 1], land: [0, 0, 0], lamps: 0 };
const even = { ...white, land: [1, 1, 1] as [number, number, number], dir: [0, -1, 0] as [number, number, number] };
type Part = Pick<BakeQuad, 'p' | 'albedo'> & { size: number };
const split = (q: Part[]): [Sheet[], BakeQuad[]] => [q.map(({ p, size }) => ({ p, size })), q.map(({ p, albedo }, i) => ({ p, albedo, sheet: i, st: [0, 0, 1, 0, 1, 1, 0, 1] }))];
/** The six faces of a box, seen from outside or from inside. */
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, albedo: number, inside = false, skip: string[] = []): Part[] => {
  const f: Record<string, number[]> = {
    top: [x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0], bottom: [x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1],
    front: [x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], back: [x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0],
    right: [x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1], left: [x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0],
  };
  return Object.entries(f).filter(([k]) => !skip.includes(k)).map(([, p]) => ({ p: inside ? [...p.slice(9), ...p.slice(6, 9), ...p.slice(3, 6), ...p.slice(0, 3)] : p, albedo: [albedo, albedo, albedo], size: 0.25 }));
};
const run = (quads: Part[], day: Daylight, probes: number[] = [], lamps: ConstructorParameters<typeof Baker>[4] = [], bounces = 12) => {
  const b = new Baker(...split(quads), pack(quads), new Float32Array(probes), lamps, 128);
  b.trace(128);
  return { b, ...b.gather(day, bounces) };
};
const mean = (a: Float32Array, from: number, to: number) => { let s = 0; for (let i = from; i < to; i++) s += a[i * 3]; return s / (to - from); };

describe('bounced light', () => {
  it('gives an open floor exactly the light of a plain sky', () => {
    const { light, b } = run([{ p: [-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], albedo: [0.5, 0.5, 0.5], size: 0.5 }], { ...white, dir: [0, -1, 0] });
    expect(mean(light, 0, b.count) / Math.PI).toBeCloseTo(1, 2);
  });
  it('keeps a closed room completely dark', () => {
    const { light } = run(box(0, 0, 0, 4, 3, 4, 0.8, true), white, [2, 1.5, 2]);
    expect(Math.max(...light)).toBe(0);
  });
  it('agrees with the exact answer for light trapped in a closed box', () => {
    // A lamp in a sealed white room: all light is absorbed in the end, so the average light on the walls is power / area / (1 - albedo).
    const quads = box(0, 0, 0, 4, 4, 4, 0.5, true);
    const { light, b } = run(quads, { ...white, lamps: 1 }, [], [{ p: [2, 2, 2], color: [10, 10, 10], r: 0.01 }], 24);
    expect(mean(light, 0, b.count)).toBeCloseTo((10 * 4 * Math.PI) / 96 / 0.5, 0);
  });
  it('lets daylight in through a window and gets darker away from it', () => {
    const room = box(0, 0, 0, 6, 3, 3, 0.7, true, ['left']);
    const { light, b } = run(room, white);
    const floor = room.findIndex((q) => q.p.filter((_, i) => i % 3 === 1).every((y) => y === 0));
    const { w } = pack(room).charts[floor];
    const from = b.first[floor];
    const col = (x: number) => { let s = 0; const h = (b.first[floor + 1] - from) / w; for (let y = 0; y < h; y++) s += light[(from + y * w + x) * 3]; return s / h; };
    const ends = [col(1), col(w - 2)].sort((a, c) => c - a);
    expect(ends[0]).toBeGreaterThan(ends[1] * 2);
    expect(ends[1]).toBeGreaterThan(0);
  });
  it('gives a point in the room the same light as a surface at the same place', () => {
    const { sh } = run([{ p: [-9, -5, 9, 9, -5, 9, 9, -5, -9, -9, -5, -9], albedo: [0, 0, 0], size: 3 }], even, [0, 2, 0]);
    const out = [0, 0, 0];
    shine(sh, 0, 0, 1, 0, out);
    expect(out[0] / Math.PI).toBeCloseTo(1, 1);
  });
  it('fits every quad in the picture without overlaps', () => {
    const quads = Array.from({ length: 60 }, (_, i) => box(i, 0, 0, i + 0.9, 3, 1 + (i % 5), 0.5)).flat();
    const p = pack(quads, 512, 512);
    const seen = new Uint8Array(p.width * p.height);
    for (const c of p.charts) for (let y = -1; y <= c.h; y++) for (let x = -1; x <= c.w; x++) { const k = (c.y + y) * p.width + c.x + x; expect(seen[k]).toBe(0); seen[k] = 1; }
  });
});
