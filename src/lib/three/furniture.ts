import * as THREE from 'three';
import type { Furniture } from '../house/furnish';
import { cushion, cylinder, type Kit, lathe, pillow, rounded, tube } from './kit';
import { albedoOf, type Look } from './materials';
import type { ModelName } from './models';

type V3 = [number, number, number];

/** One thing being drawn: its own coordinates have the back at -z, the front at +z and the floor at y = 0. */
export class Pen {
  constructor(readonly kit: Kit, readonly m: THREE.Matrix4, readonly zone: string, readonly layer: string, readonly want: (n: ModelName, m: THREE.Matrix4, zone: string, layer: string) => void) {}
  private at(p: V3, r?: V3, s?: V3) {
    return this.m.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r ?? [0, 0, 0]))), new THREE.Vector3(...(s ?? [1, 1, 1]))));
  }
  add(k: Look, g: THREE.BufferGeometry, p: V3 = [0, 0, 0], r?: V3, s?: V3, metres = true) {
    this.kit.add(k, g, this.at(p, r, s), { zone: this.zone, layer: this.layer, metres });
  }
  /** A box with slightly soft edges: centre x and z, bottom y. */
  box(k: Look, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.004, turn?: V3) {
    this.add(k, r ? rounded(w, h, d, r, 2) : new THREE.BoxGeometry(w, h, d), [x, y + h / 2, z], turn);
  }
  rod(k: Look, pts: V3[], r: number, n = 10) {
    this.add(k, tube(pts, r, n));
  }
  /** A shape turned on a lathe: pairs of radius and height. */
  turned(k: Look, pts: [number, number][], x: number, y: number, z: number, s?: V3, n = 32) {
    // The outline must run up the outside, or the shape would be inside out.
    const area = pts.reduce((a, [r, h], i) => { const [q, v] = pts[(i + 1) % pts.length]; return a + r * v - q * h; }, 0);
    this.add(k, lathe(area < 0 ? [...pts].reverse() : pts, n), [x, y, z], undefined, s);
  }
  model(n: ModelName, x: number, y: number, z: number, turn = 0, s: number | V3 = 1) {
    // The models face the other way.
    this.want(n, this.at([x, y, z], [0, turn + Math.PI, 0], typeof s === 'number' ? [s, s, s] : s), this.zone, this.layer);
  }
  /** Shade and colour for the light calculation. */
  shade(k: Look, x: number, y: number, z: number, w: number, h: number, d: number) {
    const a = new THREE.Vector3(x - w / 2, y, z - d / 2).applyMatrix4(this.m);
    const b = new THREE.Vector3(x + w / 2, y + h, z + d / 2).applyMatrix4(this.m);
    this.kit.block(albedoOf(k), Math.min(a.x, b.x), Math.min(a.y, b.y), Math.min(a.z, b.z), Math.abs(b.x - a.x), Math.abs(b.y - a.y), Math.abs(b.z - a.z));
  }
}

const BOOKS: Look[] = ['throw', 'cream', 'cushionB', 'walnut', 'white', 'sofa', 'black'];
/** A row of standing books. */
function books(p: Pen, x0: number, x1: number, y: number, z: number, seed: number) {
  let s = seed * 9301 + 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  rnd();
  for (let x = x0; x < x1 - 0.03; ) {
    const w = 0.018 + rnd() * 0.026;
    const h = 0.17 + rnd() * 0.08;
    p.box(BOOKS[Math.floor(rnd() * BOOKS.length)], x + w / 2, y, z, w, h, 0.13 + rnd() * 0.04, 0.003);
    x += w + 0.0015;
  }
}

/** A soft blanket that hangs over the sides of a mattress. */
function drape(w: number, d: number, drop: number, seed: number): THREE.BufferGeometry {
  const [nx, nz] = [44, 44];
  const g = new THREE.PlaneGeometry(1, 1, nx, nz).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const [W, D] = [w + 2 * drop, d + drop];
  const r = 0.06;
  for (let i = 0; i < p.count; i++) {
    const [u, v] = [p.getX(i) * W, (p.getZ(i) + 0.5) * D];
    // Follow the top, round the edge, then hang down.
    const bend = (s: number, half: number): [number, number] => {
      const over = Math.abs(s) - (half - r);
      if (over <= 0) return [s, 0];
      const arc = (Math.PI / 2) * r;
      if (over < arc) return [Math.sign(s) * (half - r + Math.sin(over / r) * r), -(1 - Math.cos(over / r)) * r];
      return [Math.sign(s) * half, -r - (over - arc)];
    };
    const [x, dy1] = bend(u, w / 2);
    const [zz, dy2] = v > d / 2 ? bend(v - d / 2, d / 2) : [v - d / 2, 0];
    const hang = Math.min(1, (-dy1 - dy2) / drop);
    const wave = 0.012 * Math.sin(u * 5 + seed) * Math.cos(v * 4 + seed) + 0.008 * Math.sin(u * 11 + v * 7 + seed * 3);
    const out = hang * 0.018 * Math.sin((Math.abs(dy1) > Math.abs(dy2) ? v : u) * 17 + seed);
    p.setXYZ(i, x + (Math.abs(dy1) > 0.02 ? Math.sign(u) * (0.012 + out) : 0), Math.max(dy1, -drop) + Math.max(dy2, -drop) * (dy1 < -0.03 ? 0.2 : 1) + wave * (1 - hang), zz + (Math.abs(dy2) > 0.02 ? 0.012 + out : 0));
  }
  g.computeVertexNormals();
  return g;
}

/** A light oak dining chair with a curved back and a padded seat. */
function chair(p: Pen, x: number, z: number, turn: number, seed: number) {
  const q = new Pen(p.kit, p.m.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z)), p.zone, p.layer, p.want);
  for (const e of [-1, 1]) {
    q.rod('oak', [[e * 0.185, 0, 0.19], [e * 0.18, 0.43, 0.175]], 0.0165, 14);
    q.rod('oak', [[e * 0.18, 0, -0.215], [e * 0.182, 0.44, -0.18], [e * 0.176, 0.66, -0.2], [e * 0.165, 0.84, -0.235]], 0.0165, 14);
    q.box('oak', e * 0.182, 0.36, 0, 0.018, 0.05, 0.36, 0.004);
  }
  q.box('oak', 0, 0.36, 0.178, 0.35, 0.05, 0.018, 0.004);
  q.box('oak', 0, 0.36, -0.178, 0.35, 0.05, 0.018, 0.004);
  q.add('sofa', cushion(0.42, 0.055, 0.41, 0.2, seed), [0, 0.438, 0.005]);
  // Two bent back boards.
  for (const [y, h, off] of [[0.77, 0.12, -0.222], [0.61, 0.05, -0.197]]) {
    const g = rounded(0.37, h, 0.018, 0.007, 8);
    const v = g.attributes.position;
    for (let i = 0; i < v.count; i++) v.setZ(i, v.getZ(i) - 0.028 * (1 - (v.getX(i) / 0.185) ** 2));
    g.computeVertexNormals();
    q.add('oak', g, [0, y, off], [-0.16, 0, 0]);
  }
}

/** Draws one piece of furniture. The shapes stay inside the space the plan keeps for them. */
export function drawFurniture(p: Pen, f: Furniture, seed: number) {
  const { w, d } = f;
  const B = -d / 2;
  const F = d / 2;
  const each = (n: number, fn: (i: number, t: number) => void) => { for (let i = 0; i < n; i++) fn(i, n > 1 ? i / (n - 1) : 0.5); };
  const four = (x: number, z: number, fn: (x: number, z: number) => void) => { for (const a of [-1, 1]) for (const b of [-1, 1]) fn(a * x, b * z); };
  switch (f.item) {
    case 'bed': {
      four(w / 2 - 0.08, d / 2 - 0.1, (x, z) => p.box('walnut', x, 0, z, 0.06, 0.16, 0.06));
      p.box('walnut', 0, 0.14, 0.03, w, 0.16, d - 0.06, 0.012);
      // Padded headboard in upright channels.
      const n = Math.round(w / 0.17);
      p.box('walnut', 0, 0.14, B + 0.02, w, 0.9, 0.04, 0.008);
      each(n, (i) => p.add('sofa', rounded(w / n - 0.004, 0.62, 0.07, 0.034, 4), [-w / 2 + (w / n) * (i + 0.5), 0.74, B + 0.07]));
      p.add('sheet', rounded(w - 0.04, 0.24, d - 0.14, 0.06, 4), [0, 0.41, 0.045]);
      p.add('duvet', drape(w + 0.005, d * 0.66, 0.27, seed), [0, 0.548, F - 0.03 - d * 0.33]);
      p.add('throw', drape(w + 0.06, d * 0.24, 0.24, seed), [0, 0.574, F - 0.008 - d * 0.12]);
      const pw = w > 1.3 ? 0.62 : 0.6;
      for (const s of w > 1.3 ? [-1, 1] : [0]) {
        p.add('sheet', pillow(pw, 0.42, 0.17, seed + s), [s * w * 0.235, 0.6, B + 0.37], [0.16, s * 0.03, 0]);
        p.add('duvet', pillow(pw * 0.95, 0.4, 0.17, seed + s + 4), [s * w * 0.235, 0.7, B + 0.24], [0.75, -s * 0.04, 0]);
      }
      p.add('cushionB', pillow(0.44, 0.3, 0.14, seed + 8), [w * 0.03, 0.7, B + 0.5], [0.62, 0.06, 0]);
      p.shade('duvet', 0, 0.14, 0, w, 0.44, d);
      p.shade('sofa', 0, 0.5, B + 0.05, w, 0.55, 0.1);
      break;
    }
    case 'wardrobe': {
      const H = 2.1;
      p.box('black', 0, 0, -0.02, w - 0.04, 0.08, d - 0.08, 0);
      p.box('walnut', 0, 0.07, -0.01, w, H - 0.07, d - 0.03, 0.004);
      const n = Math.max(2, Math.round(w / 0.48));
      const each1 = (w - 0.02) / n;
      each(n, (i) => {
        const x = -w / 2 + 0.01 + each1 * (i + 0.5);
        const mirror = n > 2 ? i === 1 : false;
        p.box('oak', x, 0.09, F - 0.016, each1 - 0.006, H - 0.11, 0.022, 0.003);
        if (mirror) p.box('mirror', x, 0.13, F - 0.004, each1 - 0.05, H - 0.19, 0.003, 0);
        const s = i % 2 ? -1 : 1;
        p.box('brass', x + s * (each1 / 2 - 0.04), 0.86, F + 0.014, 0.012, 0.42, 0.012, 0.004);
        for (const y of [0.9, 1.24]) p.box('brass', x + s * (each1 / 2 - 0.04), y, F + 0.004, 0.01, 0.01, 0.02, 0);
      });
      p.shade('oak', 0, 0, 0, w, H, d);
      break;
    }
    case 'desk': {
      p.box('oak', 0, 0.72, 0, w, 0.028, d, 0.006);
      four(w / 2 - 0.05, d / 2 - 0.05, (x, z) => p.rod('iron', [[x, 0, z], [x * 0.97, 0.72, z * 0.94]], 0.012, 12));
      p.box('oak', w * 0.27, 0.62, 0.01, 0.36, 0.1, d - 0.08, 0.004);
      p.box('white', w * 0.27, 0.625, F - 0.03, 0.35, 0.09, 0.016, 0.004);
      p.box('brass', w * 0.27, 0.665, F - 0.016, 0.1, 0.01, 0.01, 0.003);
      // A laptop, a lamp and a few books.
      p.box('metal', -0.08, 0.748, 0.02, 0.33, 0.012, 0.23, 0.005);
      p.box('black', -0.08, 0.7605, 0, 0.29, 0.001, 0.11, 0);
      p.add('metal', rounded(0.33, 0.215, 0.007, 0.003, 2), [-0.08, 0.862, -0.13], [-0.24, 0, 0]);
      p.add('screen', new THREE.PlaneGeometry(0.312, 0.196), [-0.08, 0.863, -0.1255], [-0.24, 0, 0]);
      p.turned('black', [[0, 0], [0.065, 0], [0.065, 0.012], [0.01, 0.018], [0, 0.018]], w / 2 - 0.13, 0.748, B + 0.13);
      p.rod('black', [[w / 2 - 0.13, 0.76, B + 0.13], [w / 2 - 0.1, 0.98, B + 0.12], [w / 2 - 0.2, 1.14, B + 0.17]], 0.006);
      p.add('brass', lathe([[0.012, 0.05], [0.05, 0], [0.047, 0], [0.01, 0.045]], 24), [w / 2 - 0.215, 1.085, B + 0.18], [0, 0, 0.35]);
      books(p, -w / 2 + 0.05, -w / 2 + 0.24, 0.748, B + 0.11, seed);
      p.model('chair-shell-stacking', -0.05, 0, F + 0.17, Math.PI);
      p.shade('oak', 0, 0.68, 0, w, 0.07, d);
      p.shade('white', -0.05, 0.4, F + 0.2, 0.42, 0.06, 0.42);
      break;
    }
    case 'sofa': {
      const arm = 0.15;
      four(w / 2 - 0.1, d / 2 - 0.1, (x, z) => p.add('walnut', cylinder(0.022, 0.014, 0.13, 14), [x, 0.065, z]));
      p.add('sofa', rounded(w, 0.17, d - 0.03, 0.035, 4), [0, 0.21, 0.005]);
      p.add('sofa', rounded(w - 0.02, 0.52, 0.17, 0.06, 5), [0, 0.52, B + 0.1], [-0.06, 0, 0]);
      for (const s of [-1, 1]) p.add('sofa', rounded(arm, 0.42, d - 0.04, 0.055, 5), [s * (w / 2 - arm / 2), 0.37, 0.01]);
      const n = w > 1.8 ? 3 : 2;
      const each1 = (w - 2 * arm) / n;
      each(n, (i) => {
        const x = -w / 2 + arm + each1 * (i + 0.5);
        p.add('sofa', cushion(each1 - 0.004, 0.17, d - 0.27, 0.16, seed + i), [x, 0.375, 0.085]);
        p.add('sofa', cushion(each1 - 0.008, 0.42, 0.17, 0.32, seed + i + 3), [x, 0.64, B + 0.25], [-0.2, 0, 0]);
      });
      p.add('cushionB', pillow(0.44, 0.44, 0.17, seed), [-w / 2 + arm + 0.22, 0.65, B + 0.39], [1.22, 0.05, 0.22]);
      p.add('cushionA', pillow(0.46, 0.46, 0.17, seed + 1), [w / 2 - arm - 0.24, 0.655, B + 0.39], [1.22, -0.06, -0.22]);
      p.add('throw', drape(0.36, 0.5, 0.2, seed), [w / 2 - 0.12, 0.595, 0.12], [0, Math.PI / 2, 0], [1, 1, 0.5]);
      p.shade('sofa', 0, 0.12, 0, w, 0.36, d);
      p.shade('sofa', 0, 0.45, B + 0.1, w, 0.36, 0.2);
      break;
    }
    case 'coffee': {
      p.box('walnut', 0, 0.35, 0, w, 0.032, d, 0.015);
      p.box('walnut', 0, 0.13, 0, w - 0.18, 0.018, d - 0.14, 0.006);
      four(w / 2 - 0.07, d / 2 - 0.07, (x, z) => p.add('walnut', cylinder(0.02, 0.014, 0.35, 14), [x, 0.175, z]));
      for (const [i, k, t] of [[0, 'throw', 0.2], [1, 'cream', 0.32], [2, 'cushionB', 0.12]] as [number, Look, number][]) {
        p.box(k, -0.2, 0.383 + i * 0.026, 0.02, 0.24 - i * 0.02, 0.025, 0.17 - i * 0.012, 0.003, [0, t, 0]);
        p.box('white', -0.196, 0.386 + i * 0.026, 0.024, 0.236 - i * 0.02, 0.019, 0.168 - i * 0.012, 0, [0, t, 0]);
      }
      p.model('decor-vase-ceramic', 0.24, 0.383, -0.04, 0, 0.62);
      p.shade('walnut', 0, 0.3, 0, w, 0.08, d);
      break;
    }
    case 'tv': {
      p.box('walnut', 0, 0.14, 0, w, 0.34, d - 0.02, 0.006);
      four(w / 2 - 0.09, d / 2 - 0.07, (x, z) => p.add('iron', cylinder(0.012, 0.01, 0.14, 12), [x, 0.07, z]));
      const n = Math.round((w * 0.46) / 0.024);
      for (const s of [-1, 1]) each(n, (i) => p.box('oak', s * (w * 0.25) - w * 0.23 + (w * 0.46 * (i + 0.5)) / n, 0.16, F - 0.012, 0.014, 0.3, 0.014, 0.003));
      p.box('black', 0, 0.15, F - 0.012, 0.02, 0.32, 0.006, 0);
      const tw = Math.min(1.25, w - 0.1);
      const th = tw * 0.565;
      p.box('black', 0, 0.56, B + 0.075, tw, th, 0.03, 0.006);
      p.add('screen', new THREE.PlaneGeometry(tw - 0.014, th - 0.014), [0, 0.56 + th / 2, B + 0.0915]);
      p.box('black', 0, 0.48, B + 0.13, 0.34, 0.01, 0.2, 0.004);
      p.box('black', 0, 0.48, B + 0.08, 0.06, 0.12, 0.02, 0.004);
      p.box('black', 0, 0.48, B + 0.27, 0.72, 0.05, 0.07, 0.015);
      p.model('decor-vase-ceramic', w / 2 - 0.13, 0.48, 0.02, 0.6, 0.55);
      p.shade('walnut', 0, 0.12, 0, w, 0.37, d);
      p.shade('black', 0, 0.56, B + 0.08, tw, th, 0.04);
      break;
    }
    case 'dining': {
      const [tw, td] = [w - 0.04, 0.8];
      p.box('oak', 0, 0.715, 0, tw, 0.034, td, 0.014);
      p.box('oak', 0, 0.645, 0, tw - 0.2, 0.07, td - 0.18, 0.004);
      four(tw / 2 - 0.09, td / 2 - 0.08, (x, z) => p.add('oak', cylinder(0.034, 0.02, 0.715, 18), [x, 0.3575, z], [z > 0 ? 0.05 : -0.05, 0, x > 0 ? -0.05 : 0.05]));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) chair(p, sx * w * 0.235, sz * (F - 0.25), sz > 0 ? Math.PI : 0, seed);
      // A fruit bowl on a woven runner.
      p.box('duvet', 0, 0.7492, 0, tw * 0.75, 0.003, 0.3, 0);
      p.turned('ceramic', [[0, 0.005], [0.06, 0.005], [0.13, 0.055], [0.15, 0.085], [0.144, 0.085], [0.12, 0.052], [0.055, 0.014], [0, 0.014]], 0, 0.75, 0);
      for (const [x, y, z, k] of [[-0.045, 0.82, 0.02, 'fruit'], [0.045, 0.82, 0.03, 'cushionB'], [0, 0.82, -0.05, 'fruit'], [0.005, 0.865, 0.005, 'cushionB']] as [number, number, number, Look][]) p.add(k, new THREE.SphereGeometry(0.041, 18, 14), [x, y, z], undefined, [1, 0.92, 1]);
      p.shade('oak', 0, 0.66, 0, tw, 0.09, td);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.shade('oak', sx * w * 0.235, 0.4, sz * (F - 0.27), 0.42, 0.06, 0.42);
      break;
    }
    case 'counter': {
      const top = 0.86;
      p.box('black', 0, 0, -0.03, w - 0.02, 0.1, d - 0.08, 0);
      p.box('white', 0, 0.1, -0.012, w - 0.004, top - 0.1, d - 0.03, 0);
      const n = Math.max(2, Math.round(w / 0.5));
      const u = w / n;
      const hob = w * 0.24;
      const sink = -w * 0.25;
      each(n, (i) => {
        const x = -w / 2 + u * (i + 0.5);
        if (i === n - 1) each(3, (j) => {
          p.box('sofa', x, 0.115 + j * 0.246, F - 0.018, u - 0.006, 0.238, 0.02, 0.004);
          p.box('brass', x, 0.3 + j * 0.246, F - 0.002, 0.16, 0.009, 0.018, 0.003);
        });
        else {
          p.box('sofa', x, 0.115, F - 0.018, u - 0.006, 0.735, 0.02, 0.004);
          p.box('brass', x + (i % 2 ? -1 : 1) * (u / 2 - 0.045), 0.62, F - 0.002, 0.009, 0.16, 0.018, 0.003);
        }
      });
      // Granite top with a real cut-out for the sink.
      const [sw, sd] = [Math.min(0.5, w * 0.36), 0.36];
      const [x0, x1, z0, z1] = [sink - sw / 2, sink + sw / 2, -sd / 2 + 0.02, sd / 2 + 0.02];
      const slab = (a: number, b: number, c: number, e: number) => p.box('granite', (a + b) / 2, top, (c + e) / 2, b - a, 0.036, e - c, 0);
      slab(-w / 2, x0, B, F + 0.01); slab(x1, w / 2, B, F + 0.01); slab(x0, x1, B, z0); slab(x0, x1, z1, F + 0.01);
      p.box('steel', sink, 0.7, 0.02, sw, 0.004, sd, 0);
      for (const [x, z, a, b] of [[x0, 0.02, 0.004, sd], [x1, 0.02, 0.004, sd], [sink, z0, sw, 0.004], [sink, z1, sw, 0.004]]) p.box('steel', x, 0.7, z, a, 0.193, b, 0);
      p.turned('metal', [[0, 0], [0.035, 0], [0.035, 0.003], [0, 0.003]], sink, 0.704, 0.02);
      const tap = B + 0.06;
      p.turned('metal', [[0, 0], [0.026, 0], [0.026, 0.008], [0.014, 0.014], [0.014, 0.06], [0, 0.06]], sink, top + 0.036, tap);
      p.rod('metal', [[sink, 0.92, tap], [sink, 1.13, tap], [sink, 1.19, tap + 0.05], [sink, 1.19, tap + 0.13], [sink, 1.12, tap + 0.17]], 0.0095, 14);
      p.rod('metal', [[sink + 0.012, 0.945, tap], [sink + 0.075, 0.965, tap]], 0.006);
      // A two burner gas cooker on glass.
      p.box('screen', hob, top + 0.036, 0.01, 0.58, 0.014, 0.36, 0.004);
      for (const s of [-1, 1]) {
        const x = hob + s * 0.145;
        p.turned('iron', [[0, 0.02], [0.02, 0.022], [0.034, 0.016], [0.045, 0.016], [0.045, 0], [0, 0]], x, top + 0.05, -0.02);
        p.turned('brass', [[0.03, 0.017], [0.043, 0.02], [0.043, 0.016], [0.03, 0.014]], x, top + 0.05, -0.02);
        each(4, (i) => { const a = (i * Math.PI) / 2 + 0.78; p.rod('iron', [[x + Math.cos(a) * 0.11, top + 0.05, -0.02 + Math.sin(a) * 0.11], [x + Math.cos(a) * 0.1, top + 0.082, -0.02 + Math.sin(a) * 0.1], [x + Math.cos(a) * 0.03, top + 0.082, -0.02 + Math.sin(a) * 0.03]], 0.005, 6); });
        p.turned('metal', [[0, 0.02], [0.014, 0.02], [0.017, 0], [0, 0]], x, top + 0.05, 0.16);
      }
      p.turned('steel', [[0, 0.004], [0.088, 0.004], [0.094, 0.02], [0.094, 0.115], [0.099, 0.118], [0.09, 0.124], [0.04, 0.142], [0.012, 0.146], [0.012, 0.16], [0.02, 0.17], [0, 0.174]], hob - 0.145, top + 0.083, -0.02);
      p.rod('black', [[hob - 0.145, top + 0.17, 0.075], [hob - 0.145, top + 0.17, 0.19]], 0.009);
      p.box('oak', w * 0.02, top + 0.036, B + 0.09, 0.24, 0.32, 0.018, 0.008, [-0.16, 0, 0]);
      p.turned('ceramic', [[0, 0], [0.045, 0], [0.05, 0.02], [0.05, 0.13], [0.045, 0.13], [0.045, 0.02], [0, 0.012]], w * 0.02 + 0.17, top + 0.036, B + 0.1);
      each(4, (i) => p.rod('oak', [[w * 0.02 + 0.17 + (i - 1.5) * 0.012, top + 0.06, B + 0.1], [w * 0.02 + 0.17 + (i - 1.5) * 0.034, top + 0.27 + i * 0.012, B + 0.09]], 0.006, 6));
      p.box('granite', 0, top + 0.036, B + 0.008, w, 0.09, 0.016, 0);
      if (!f.underWindow) {
        // Tiles behind the counter, a wall cupboard and a cooker hood.
        p.box('glaze', 0, top + 0.036, B - 0.004, w, 0.58, 0.014, 0);
        const cw = w * 0.6;
        const m = Math.max(2, Math.round(cw / 0.45));
        p.box('white', 0, 1.48, B + 0.16, cw, 0.66, 0.31, 0.002);
        each(m, (i) => {
          const x = -cw / 2 + (cw / m) * (i + 0.5);
          p.box('sofa', x, 1.485, B + 0.325, cw / m - 0.006, 0.65, 0.02, 0.004);
          p.box('brass', x + (i % 2 ? -1 : 1) * (cw / m / 2 - 0.04), 1.52, B + 0.342, 0.009, 0.14, 0.016, 0.003);
        });
        p.shade('sofa', 0, 1.48, B + 0.17, cw, 0.66, 0.34);
      }
      p.shade('white', 0, 0, 0, w, top, d);
      break;
    }
    case 'fridge': {
      const H = 1.72;
      p.box('black', 0, 0, -0.03, w - 0.04, 0.06, d - 0.1, 0);
      p.add('steel', rounded(w, H - 0.05, d - 0.08, 0.02, 3), [0, 0.05 + (H - 0.05) / 2, -0.03]);
      const split = 1.16;
      p.add('steel', rounded(w, split - 0.06, 0.055, 0.022, 4), [0, 0.055 + (split - 0.06) / 2, F - 0.03]);
      p.add('steel', rounded(w, H - split - 0.006, 0.055, 0.022, 4), [0, split + 0.003 + (H - split) / 2, F - 0.03]);
      for (const [a, b] of [[0.62, 1.1], [split + 0.06, split + 0.36]]) p.rod('metal', [[-w / 2 + 0.07, a, F - 0.004], [-w / 2 + 0.07, a + 0.02, F + 0.035], [-w / 2 + 0.07, b - 0.02, F + 0.035], [-w / 2 + 0.07, b, F - 0.004]], 0.009, 10);
      p.shade('steel', 0, 0, 0, w, H, d);
      break;
    }
    case 'toilet': {
      // The bowl is a turned shape, stretched to an oval.
      p.turned('ceramic', [[0, 0], [0.13, 0], [0.135, 0.02], [0.115, 0.1], [0.12, 0.2], [0.17, 0.33], [0.182, 0.385], [0.178, 0.395], [0.15, 0.395], [0.13, 0.34], [0.07, 0.25], [0, 0.24]], 0, 0, 0.09, [1, 1, 1.32], 40);
      p.turned('white', [[0.1, 0], [0.184, 0], [0.188, 0.01], [0.18, 0.02], [0.1, 0.02], [0.095, 0.01], [0.1, 0]], 0, 0.396, 0.09, [1, 1, 1.32], 40);
      p.turned('white', [[0, 0.03], [0.12, 0.03], [0.178, 0.022], [0.186, 0.01], [0.184, 0], [0, 0]], 0, 0.416, 0.09, [1, 1, 1.32], 40);
      p.add('ceramic', rounded(0.3, 0.4, 0.2, 0.03, 4), [0, 0.2, B + 0.14]);
      p.add('ceramic', rounded(0.38, 0.34, 0.165, 0.035, 5), [0, 0.57, B + 0.095]);
      p.add('ceramic', rounded(0.4, 0.035, 0.18, 0.014, 4), [0, 0.755, B + 0.096]);
      p.turned('metal', [[0, 0.006], [0.02, 0.006], [0.022, 0], [0, 0]], 0, 0.773, B + 0.096);
      p.rod('metal', [[w / 2 - 0.02, 0.62, B + 0.02], [w / 2 - 0.01, 0.5, B + 0.05], [w / 2 - 0.02, 0.38, B + 0.06], [w / 2 - 0.02, 0.6, B + 0.04]], 0.006, 8);
      p.shade('ceramic', 0, 0.05, 0.06, 0.36, 0.36, 0.5);
      p.shade('ceramic', 0, 0.4, B + 0.1, 0.38, 0.37, 0.18);
      break;
    }
    case 'basin': {
      p.box('walnut', 0, 0.36, -0.01, w - 0.01, 0.38, d - 0.04, 0.006);
      p.box('oak', 0, 0.375, F - 0.028, w - 0.02, 0.35, 0.018, 0.004);
      p.box('brass', 0, 0.68, F - 0.012, 0.18, 0.01, 0.016, 0.003);
      p.box('marble', 0, 0.74, 0, w, 0.025, d, 0.004);
      p.turned('ceramic', [[0, 0.018], [0.1, 0.022], [0.165, 0.06], [0.185, 0.115], [0.192, 0.115], [0.188, 0.07], [0.12, 0], [0, 0]], 0, 0.765, 0.03, [1.12, 1, 0.86], 40);
      p.turned('metal', [[0, 0.002], [0.02, 0.002], [0.02, 0], [0, 0]], 0, 0.785, 0.03);
      p.rod('metal', [[0, 0.76, B + 0.055], [0, 0.99, B + 0.055], [0, 1.02, B + 0.075], [0, 1.0, B + 0.17]], 0.011, 14);
      p.rod('metal', [[0, 1.0, B + 0.055], [0.045, 1.035, B + 0.05]], 0.006);
      p.add('brass', rounded(0.46, 0.72, 0.018, 0.008, 3), [0, 1.52, B + 0.01]);
      p.box('mirror', 0, 1.17, B + 0.02, 0.44, 0.7, 0.002, 0);
      p.turned('cream', [[0, 0], [0.028, 0], [0.028, 0.1], [0.01, 0.112], [0.01, 0.13], [0, 0.13]], w / 2 - 0.045, 0.765, B + 0.08);
      p.shade('walnut', 0, 0.36, 0, w, 0.4, d);
      break;
    }
    case 'shower': {
      p.box('terrazzo', 0, 0, 0, w, 0.03, d, 0.004);
      p.turned('metal', [[0, 0.002], [0.05, 0.002], [0.05, 0], [0, 0]], 0, 0.031, 0);
      p.rod('metal', [[0, 0.95, B + 0.035], [0, 2.05, B + 0.035], [0, 2.12, B + 0.09], [0, 2.12, B + 0.3]], 0.011, 14);
      p.turned('metal', [[0, 0.02], [0.03, 0.02], [0.115, 0.008], [0.115, 0], [0, 0]], 0, 2.08, B + 0.3);
      p.rod('metal', [[-0.11, 1.05, B + 0.05], [0.11, 1.05, B + 0.05]], 0.02, 16);
      for (const s of [-1, 1]) p.turned('metal', [[0, 0.03], [0.022, 0.03], [0.025, 0], [0, 0]], s * 0.1, 1.05, B + 0.05);
      p.rod('metal', [[0.02, 1.04, B + 0.06], [0.05, 0.75, B + 0.1], [0.1, 0.8, B + 0.08], [0.12, 1.45, B + 0.06]], 0.006, 8);
      p.box('metal', w / 2 - 0.13, 1.25, B + 0.06, 0.24, 0.006, 0.11, 0.002);
      p.turned('white', [[0, 0], [0.027, 0], [0.027, 0.13], [0.012, 0.145], [0.012, 0.165], [0, 0.165]], w / 2 - 0.18, 1.256, B + 0.06);
      p.turned('throw', [[0, 0], [0.024, 0], [0.024, 0.11], [0.01, 0.122], [0.01, 0.14], [0, 0.14]], w / 2 - 0.1, 1.256, B + 0.065);
      break;
    }
    case 'shelf': {
      const H = 1.85;
      const rows = 5;
      four(w / 2 - 0.012, d / 2 - 0.012, (x, z) => p.box('iron', x, 0, z, 0.022, H, 0.022, 0));
      each(rows, (i) => {
        const y = 0.1 + i * 0.42;
        p.box('oak', 0, y, 0, w - 0.006, 0.026, d - 0.004, 0.004);
        const t = y + 0.026;
        if (i === rows - 1) return;
        if ((i + seed) % 2) {
          books(p, -w / 2 + 0.05, -w * 0.08, t, 0, seed + i);
          p.turned('ceramic', [[0, 0], [0.05, 0], [0.085, 0.07], [0.075, 0.15], [0.03, 0.2], [0.035, 0.22], [0.028, 0.22], [0, 0.19]], w * 0.12, t, 0);
          p.box('duvet', w * 0.33, t, 0, Math.min(0.32, w * 0.26), 0.2, d * 0.7, 0.012);
        } else {
          each(4, (j) => {
            const x = -w / 2 + 0.12 + (j * (w * 0.5)) / 4;
            p.turned('glass', [[0, 0], [0.045, 0], [0.045, 0.15], [0.036, 0.165], [0.036, 0.18]], x, t, 0.02);
            p.turned((['cushionB', 'cream', 'cushionA', 'walnut'] as Look[])[(j + i) % 4], [[0, 0.004], [0.041, 0.004], [0.041, 0.1 + 0.012 * j], [0, 0.104 + 0.012 * j]], x, t, 0.02);
            p.turned('oak', [[0, 0.018], [0.04, 0.018], [0.04, 0], [0, 0]], x, t + 0.176, 0.02);
          });
          p.box('oak', w * 0.28, t, 0, Math.min(0.42, w * 0.34), 0.17, d * 0.76, 0.01);
        }
      });
      p.shade('oak', 0, 0.1, 0, w, 0.03, d);
      p.shade('cream', 0, 0.52, 0, w, 0.22, d * 0.8);
      p.shade('cream', 0, 1.36, 0, w, 0.22, d * 0.8);
      break;
    }
    case 'table': {
      p.box('walnut', 0, 0, 0, w, 0.88, d, 0.008);
      const n = Math.round(w / 0.07);
      each(n, (i) => p.box('oak', -w / 2 + (w * (i + 0.5)) / n, 0.06, F + 0.004, w / n - 0.012, 0.8, 0.02, 0.004));
      p.box('marble', 0, 0.88, 0.01, w + 0.05, 0.03, d + 0.05, 0.006);
      p.box('black', w * 0.28, 0.91, -0.02, 0.3, 0.09, 0.3, 0.012);
      p.add('screen', rounded(0.28, 0.18, 0.012, 0.004, 2), [w * 0.28, 1.09, -0.04], [-0.3, Math.PI, 0]);
      p.shade('walnut', 0, 0, 0, w, 0.9, d);
      break;
    }
    case 'bench': {
      for (const s of [-1, 1]) {
        p.box('door', s * (w / 2 - 0.05), 0, F - 0.05, 0.055, 0.62, 0.055, 0.006);
        p.box('door', s * (w / 2 - 0.05), 0, B + 0.05, 0.055, 0.86, 0.055, 0.006, [-0.07, 0, 0]);
        p.box('door', s * (w / 2 - 0.05), 0.6, 0, 0.07, 0.03, d - 0.03, 0.01);
      }
      each(4, (i) => p.box('door', 0, 0.4, F - 0.055 - i * 0.105, w - 0.1, 0.022, 0.09, 0.006));
      each(3, (i) => p.box('door', 0, 0.52 + i * 0.115, B + 0.045 - i * 0.008, w - 0.14, 0.085, 0.02, 0.006, [-0.08, 0, 0]));
      p.add('cushionA', pillow(0.42, 0.42, 0.14, seed), [-w * 0.28, 0.62, B + 0.16], [1.25, 0, 0.1]);
      p.shade('door', 0, 0.38, 0, w, 0.05, d);
      break;
    }
  }
}
