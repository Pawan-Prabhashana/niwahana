import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { build } from '@/lib/house/geometry';
import { sampleProject } from '@/lib/house/sample';
import { sunAt, sunVector } from '@/lib/house/sun';
import { HouseMaker } from '@/lib/three/house';
import { Kit } from '@/lib/three/kit';
import type { Answer, Ask } from '@/lib/three/light/bake.worker';
import { Materials } from '@/lib/three/materials';
import { daylight } from '@/lib/three/sky';

/** The light must follow the time of day. A mistake here once left the house black in the morning and white in the evening. */
describe('light through the day', () => {
  let heard: Answer[];
  let ask: (m: Ask) => void;
  beforeEach(async () => {
    vi.resetModules();
    heard = [];
    const self = { postMessage: (m: Answer) => heard.push(m), onmessage: null as null | ((e: { data: Ask }) => void) };
    vi.stubGlobal('self', self);
    await import('@/lib/three/light/bake.worker');
    ask = (data) => self.onmessage!({ data });
  });
  afterEach(() => vi.unstubAllGlobals());

  const at = (hour: number) => {
    const [x, y, z] = sunVector(sunAt(0, hour), 'south');
    return daylight(sunAt(0, hour), [x, z, y]);
  };
  const question = () => {
    const p = sampleProject();
    const kit = new Kit(new Materials(1, () => {}), 4);
    const maker = new HouseMaker(kit, { project: p, building: build(p), stage: 0, stageOf: { living: 0, kitchen: 0, bath1: 0, bed1: 0, bed2: 1, bath2: 2, slab: 3, upbed: 3 }, early: [], highlight: false, roof: true, walk: true });
    maker.make({ x: 5.7, y: 16 });
    return { type: 'house' as const, ...kit.plan(1024, 2048), lamps: maker.lamps, rays: 20 };
  };
  const wait = async (id: number) => {
    for (let i = 0; i < 2000 && !heard.some((a) => a.id === id && a.done); i++) await new Promise((r) => setTimeout(r, 5));
    return heard.filter((a) => a.id === id && a.done).at(-1);
  };
  const bright = (a: Answer) => a.sh.reduce((s, v) => s + v, 0) / a.sh.length;

  it('answers every new time of day with new light', async () => {
    ask({ ...question(), id: 1, day: at(11) });
    const noon = await wait(1);
    ask({ type: 'day', id: 2, day: at(20) });
    const night = await wait(2);
    ask({ type: 'day', id: 3, day: at(11) });
    const again = await wait(3);
    expect(noon && night && again).toBeTruthy();
    expect(bright(noon!)).toBeGreaterThan(bright(night!) * 8);
    expect(bright(again!)).toBeCloseTo(bright(noon!), 3);
  }, 60_000);

  it('ends with the newest time when the slider moves quickly, even while the house is still being worked on', async () => {
    ask({ ...question(), id: 1, day: at(9) });
    for (let i = 2; i <= 12; i++) ask({ type: 'day', id: i, day: at(8 + i) });
    const last = await wait(12);
    expect(last).toBeTruthy();
    expect(heard.at(-1)!.id).toBe(12);
    ask({ ...question(), id: 13, day: at(20) });
    const fresh = await wait(13);
    expect(bright(fresh!)).toBeCloseTo(bright(last!), 3);
  }, 60_000);
});
