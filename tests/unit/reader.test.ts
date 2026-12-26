import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import check from './reader-check.json';
import { halfToFloat, type Net, run } from '@/lib/ml/infer';
import { findRooms, normalise } from '@/lib/ml/reader';

const bytes = (s: string) => new Uint8Array(Buffer.from(s, 'base64'));
const model = () => {
  const b = readFileSync('public/models/plan-reader.bin');
  return { net: JSON.parse(readFileSync('public/models/plan-reader.json', 'utf8')) as Net, weights: halfToFloat(new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))) };
};

describe('floor plan reader', () => {
  const { net, weights } = model();
  const t0 = performance.now();
  const out = run(net, weights, normalise(Float32Array.from(bytes(check.image))));
  const time = performance.now() - t0;
  const { rooms, labels } = findRooms(out);

  it('gives the same answer in the browser as in TensorFlow', () => {
    const want = bytes(check.labels);
    const same = labels.reduce((a, v, i) => a + Number(v === want[i]), 0) / want.length;
    expect(same).toBeGreaterThan(0.998);
    check.sample.forEach((v, i) => expect(out[(96 * 192 + 60) * 9 + i]).toBeCloseTo(v, 0));
  });
  it('is quick enough for a phone', () => expect(time).toBeLessThan(15_000));
  it('turns the picture into separate rooms', () => {
    expect(rooms.length).toBeGreaterThanOrEqual(4);
    expect(rooms.some((r) => r.kind === 'living')).toBe(true);
    for (const a of rooms) for (const b of rooms) if (a !== b) expect(Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y))).toBeLessThan(0.002);
  });
});
