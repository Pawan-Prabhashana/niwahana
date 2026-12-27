import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { sampleProject } from '@/lib/house/sample';
import { laneOf } from '@/lib/three/garden';
import { Materials } from '@/lib/three/materials';
import { daylight, openSky } from '@/lib/three/sky';
import { Traffic } from '@/lib/three/traffic';

// Pictures are not needed here, and there is no page to load them in.
vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture());

describe('traffic on the lane', () => {
  const { plot } = sampleProject();
  const t = new Traffic(new Materials(1, () => {}), plot, -0.3);
  const day = daylight({ height: 40, bearing: 90 }, [0.6, 0.64, 0.48]);
  const far = openSky(day);
  t.light(day, far.sh, far.bad, 0.6);
  const cars = t.group.children.filter((o) => o instanceof THREE.Group);

  it('keeps driving for an hour, on the left, without anyone touching the one in front', () => {
    const { kerb, wide } = laneOf(plot.d);
    const still = cars.map(() => 0);
    let was = cars.map((c) => c.position.x);
    const far = cars.map(() => 0);
    for (let i = 0; i < 36_000; i++) {
      t.move(0.1);
      const now = cars.map((c) => c.position.x);
      now.forEach((x, k) => {
        expect(Number.isFinite(x)).toBe(true);
        const step = Math.abs(x - was[k]);
        // Jumping back to the start happens far away from the house.
        if (step > 5) expect(Math.abs(x)).toBeGreaterThan(60);
        else far[k] += step;
        still[k] = step < 0.01 ? still[k] + 1 : 0;
        expect(still[k]).toBeLessThan(300);
        expect(cars[k].position.z).toBeGreaterThan(kerb);
        expect(cars[k].position.z).toBeLessThan(kerb + wide);
        for (let j = 0; j < k; j++) if (Math.abs(cars[j].position.z - cars[k].position.z) < 1 && Math.abs(x) < 75 && Math.abs(now[j]) < 75) expect(Math.abs(now[j] - x)).toBeGreaterThan(3);
      });
      was = now;
    }
    far.forEach((d) => expect(d).toBeGreaterThan(8000));
  });
  it('has complete shapes and shadows', () => {
    t.group.traverse((o) => {
      const p = (o as THREE.Mesh).geometry?.attributes.position;
      if (p) for (const v of p.array) if (!Number.isFinite(v)) throw new Error('a corner has no place');
    });
    expect(cars.length).toBe(4);
    t.dispose();
  });
});
