import * as THREE from 'three';
import { cylinder, type Kit, rounded } from './kit';
import type { Look, Materials } from './materials';
import type { ModelName, Models } from './models';

/** A steady stream of numbers that look random, so every visit shows the same garden. */
export const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** One palm leaf: a strip that rises, bends over and hangs, with its sides folded down. */
function frond(len: number, droop: number, wide: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 12, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [t, s] = [p.getX(i) + 0.5, p.getY(i) * 2];
    p.setXYZ(i, len * (t - 0.18 * t * t), len * (0.42 * t - droop * t * t) - Math.abs(s) * wide * 0.42, s * wide * 0.5);
  }
  g.computeVertexNormals();
  // Lit from above on both sides.
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) {
    const v = new THREE.Vector3(n.getX(i), Math.abs(n.getY(i)) + 0.5, n.getZ(i)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** A coconut palm with a ringed trunk, hanging leaves and a few nuts. */
export function palm(kit: Kit, x: number, ground: number, z: number, h: number, seed: number, zone: string) {
  const rnd = dice(seed);
  const m = new THREE.Matrix4().makeRotationY(rnd() * 6.3).setPosition(x, ground, z);
  const bend = h * (0.06 + rnd() * 0.1);
  const n = 12;
  const at = (t: number) => new THREE.Vector3(bend * t * t, h * t, 0);
  const path = new THREE.CatmullRomCurve3(Array.from({ length: n + 1 }, (_, i) => at(i / n)));
  const trunk = new THREE.TubeGeometry(path, 22, 1, 12);
  const p = trunk.attributes.position;
  const uv = trunk.attributes.uv;
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const t = uv.getX(i);
    path.getPointAt(Math.min(1, t), c);
    const r = 0.095 + 0.06 * (1 - t) + 0.12 * Math.exp(-t * h * 2.4);
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r);
    uv.setXY(i, uv.getY(i), t * h * 0.75);
  }
  kit.add('palm', trunk, m, { zone, metres: false });
  const top = at(1);
  const leaves = 17;
  for (let i = 0; i < leaves; i++) {
    const young = i % 3 === 0;
    const g = frond(2.7 + rnd() * 0.7, young ? 0.25 + rnd() * 0.15 : 0.75 + rnd() * 0.5, 0.95);
    kit.add('frond', g, m.clone().multiply(new THREE.Matrix4().compose(top, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, i * 2.4 + rnd() * 0.3, young ? 0.55 : 0.12, 'YXZ')), new THREE.Vector3(1, 1, 1))), { zone, metres: false });
  }
  for (let i = 0; i < 6; i++) kit.add('fruit', new THREE.SphereGeometry(0.115, 14, 10), m.clone().multiply(new THREE.Matrix4().makeTranslation(top.x + Math.cos(i * 1.05) * 0.2, top.y - 0.16 - (i % 2) * 0.12, Math.sin(i * 1.05) * 0.2)), { zone });
}

export interface Plant {
  n: ModelName;
  x: number;
  y: number;
  z: number;
  size: number;
  turn: number;
}

/** Draws many copies of a tree at once. */
export function grove(models: Models, plants: Plant[], light: (n: THREE.BufferAttribute, p: THREE.BufferAttribute, inside: (i: number) => number) => THREE.BufferAttribute): THREE.Group {
  const out = new THREE.Group();
  for (const name of new Set(plants.map((p) => p.n))) {
    const src = models.get(name);
    const mine = plants.filter((p) => p.n === name);
    src?.updateMatrixWorld(true);
    src?.traverse((o) => {
      const s = o as THREE.Mesh;
      if (!s.isMesh) return;
      const g = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, s.geometry.attributes[k]);
      g.setIndex(s.geometry.index);
      const box = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);
      const c = box.getCenter(new THREE.Vector3());
      const r = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      const p = g.attributes.position as THREE.BufferAttribute;
      const bark = (s.material as THREE.Material).name === 'bark';
      // The middle of a crown gets less light than its outside.
      const inside = (i: number) => (bark ? 0.55 : 0.42 + 0.58 * Math.min(1, Math.hypot((p.getX(i) - c.x) / r.x, (p.getY(i) - c.y) / r.y, (p.getZ(i) - c.z) / r.z) ** 2));
      g.setAttribute('gi', light(g.attributes.normal as THREE.BufferAttribute, p, inside));
      const mesh = new THREE.InstancedMesh(g, s.material, mine.length);
      mine.forEach((q, i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(q.x, q.y, q.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), q.turn), new THREE.Vector3(q.size, q.size, q.size)).multiply(s.matrixWorld)));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.light = inside;
      out.add(mesh);
    });
  }
  return out;
}

/** Short blades of grass over the garden, thinner where people walk. */
export function lawn(mats: Materials, spots: (x: number, z: number) => boolean, w: number, d: number, ground: number, count: number, seed = 5): THREE.InstancedMesh {
  const rnd = dice(seed);
  // One tuft of seven bent blades.
  const [pos, nor, uv]: number[][] = [[], [], []];
  for (let i = 0; i < 7; i++) {
    const a = rnd() * 6.3;
    const [ox, oz, lean, h] = [(rnd() - 0.5) * 0.11, (rnd() - 0.5) * 0.11, 0.012 + rnd() * 0.03, 0.045 + rnd() * 0.05];
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    const q = (t: number, s: number) => {
      const half = 0.0032 * (1 - t * 0.85) * s;
      pos.push(ox + cx * lean * t * t - cz * half, h * t, oz + cz * lean * t * t + cx * half);
      nor.push(cx * 0.25, 0.94, cz * 0.25);
      uv.push(0.5, t);
    };
    q(0, -1); q(0, 1); q(0.55, 1); q(0, -1); q(0.55, 1); q(0.55, -1); q(0.55, -1); q(0.55, 1); q(1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const places: THREE.Matrix4[] = [];
  const tint: THREE.Color[] = [];
  for (let i = 0; i < count; i++) {
    const [x, z] = [(rnd() - 0.5) * w, (rnd() - 0.5) * d];
    if (!spots(x, z)) continue;
    const s = 0.75 + rnd() * 0.6;
    places.push(new THREE.Matrix4().makeRotationY(rnd() * 6.3).scale(new THREE.Vector3(s, s * (0.7 + rnd() * 0.6), s)).setPosition(x, ground, z));
    tint.push(new THREE.Color().setHSL(0.215 + rnd() * 0.05, 0.42 + rnd() * 0.16, 0.17 + rnd() * 0.09));
  }
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide });
  mats.lightUp(m, false, 'blade');
  const mesh = new THREE.InstancedMesh(g, m, places.length);
  places.forEach((p, i) => (mesh.setMatrixAt(i, p), mesh.setColorAt(i, tint[i])));
  mesh.receiveShadow = true;
  g.setAttribute('gi', new THREE.InstancedBufferAttribute(new Float32Array(places.length * 3), 3));
  mesh.userData.places = places;
  return mesh;
}

const WALLS = ['#f3e7cf', '#e9d9c0', '#dfe6e2', '#f0d8c2', '#e6e1d2', '#cfdde4', '#f2e3b8', '#ffffff'];
const TILES = ['#ffffff', '#e0b8a4', '#c9a08f', '#f0d3c4'];

/**
 * A quiet Sri Lankan lane around the family's land. It is imaginary and only for atmosphere.
 * Returns the trees, which are drawn separately because there are many copies.
 */
export function neighbourhood(kit: Kit, plot: { w: number; d: number }, gateX: number, ground: number): Plant[] {
  const rnd = dice(41);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const between = (a: number, b: number) => a + rnd() * (b - a);
  const zone = 'out';
  const plants: Plant[] = [];
  /** Parts that can be hidden together: each house, and the poles with their wires. */
  let layer = '';
  const at = (x: number, y: number, z: number, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
  /** A box standing on the ground. When it belongs to something that is turned, pass that thing's matrix. */
  const box = (k: Look, x: number, z: number, y0: number, w: number, d: number, h: number, m?: THREE.Matrix4, tint?: string, r = 0) =>
    kit.add(k, (r ? rounded(w, h, d, r, 2) : new THREE.BoxGeometry(w, h, d)).translate(x, y0 + h / 2, z), m, { zone, layer, tint: k === 'paint' || k === 'roofFar' ? (tint ?? '#ffffff') : undefined });
  const shape = (k: Look, p: number[][], m: THREE.Matrix4, tint?: string) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3));
    g.computeVertexNormals();
    kit.add(k, g, m, { zone, layer, tint });
  };

  const house = (x: number, z: number, turn: number, w: number, d: number, floors: number) => {
    layer = `lot:${x.toFixed(1)}:${z.toFixed(1)}`;
    const m = at(x, ground, z, turn);
    const wall = pick(WALLS);
    const clay = rnd() < 0.7;
    const roof: Look = clay ? 'roofFar' : 'zinc';
    const tone = clay ? pick(TILES) : undefined;
    const h = 3 * floors;
    box('plinth', 0, 0, 0, w + 0.24, d + 0.24, 0.34, m);
    box('paint', 0, 0, 0.3, w, d, h, m, wall);
    if (floors > 1) {
      box('slab', 0, 0, 3.16, w + 0.36, d + 0.36, 0.18, m);
      // A balcony with a rail across the front.
      box('slab', 0, d / 2 + 0.6, 3.16, w * 0.7, 1.4, 0.16, m);
      for (const y of [3.42, 4.18]) box('iron', 0, d / 2 + 1.24, y, w * 0.7, 0.04, 0.04, m);
      const n = Math.round((w * 0.7) / 0.14);
      for (let i = 0; i <= n; i++) box('iron', -w * 0.35 + (w * 0.7 * i) / n, d / 2 + 1.24, 3.32, 0.018, 0.018, 0.88, m);
    }
    // A roof with two slopes, a wide overhang, a ridge and a white board along the eaves.
    const [a, b, top, eave] = [w / 2 + 0.65, d / 2 + 0.75, 0.3 + h + d * 0.24, 0.3 + h - 0.15];
    const t = 0.09;
    for (const s of [1, -1]) {
      const q = [[-a, eave + t, s * b], [a, eave + t, s * b], [a, top + t, 0], [-a, eave + t, s * b], [a, top + t, 0], [-a, top + t, 0]];
      shape(roof, s > 0 ? q : [q[1], q[0], q[2], q[2], q[3], q[5]], m, tone);
      const u = q.map(([px, py, pz]) => [px, py - t, pz]);
      shape('timber', s > 0 ? [u[1], u[0], u[2], u[2], u[3], u[5]] : u, m);
      box('white', 0, s * b, eave - 0.06, 2 * a, 0.03, 0.17, m);
    }
    kit.add(clay ? 'roofFar' : 'zinc', cylinder(0.1, 0.1, 2 * a, 12).rotateZ(Math.PI / 2).translate(0, top + 0.06, 0), m, { zone, layer, tint: tone });
    shape('paint', [[-w / 2, 0.3 + h, d / 2], [-w / 2, 0.3 + h + d * 0.2, 0], [-w / 2, 0.3 + h, -d / 2], [w / 2, 0.3 + h, -d / 2], [w / 2, 0.3 + h + d * 0.2, 0], [w / 2, 0.3 + h, d / 2]], m, wall);
    const window = (px: number, pz: number, y: number, along: boolean, s: number) => {
      const [bw, bd] = along ? [1.5, 0.14] : [0.14, 1.5];
      box('white', px, pz, y, bw, bd, 1.35, m);
      const o = along ? [0, s * 0.045] : [s * 0.045, 0];
      for (const q of [-0.35, 0.35]) box(rnd() < 0.55 ? 'pane' : 'screen', px + o[0] + (along ? q : 0), pz + o[1] + (along ? 0 : q), y + 0.08, along ? 0.62 : 0.07, along ? 0.07 : 0.62, 1.19, m);
      box('slab', px + o[0] * 1.6, pz + o[1] * 1.6, y - 0.07, bw + (along ? 0.16 : 0.08), bd + (along ? 0.08 : 0.16), 0.07, m);
      // A small concrete shade keeps rain and sun off the glass.
      box('slab', px + o[0] * 6, pz + o[1] * 6, y + 1.42, along ? 1.9 : 0.6, along ? 0.6 : 1.9, 0.07, m);
    };
    for (let f = 0; f < floors; f++) {
      const y = 1.18 + 3 * f;
      for (const s of [1, -1]) {
        for (let i = -1; i <= 1; i++) {
          if (s > 0 && i === 0) {
            box('door', 0, d / 2, y - 0.88, 1.1, 0.12, 2.15, m);
            for (const q of [-0.26, 0.26]) for (const v of [0.2, 1.1]) box('walnut', q, d / 2 + 0.05, y - 0.88 + v, 0.36, 0.05, 0.75, m);
          } else window(i * w * 0.32, (d / 2) * s, y, true, s);
        }
        window((w / 2) * s, 0, y, false, s);
      }
    }
    // A porch over the door on two columns.
    box('slab', 0, d / 2 + 0.95, 2.62, 3.2, 1.9, 0.14, m);
    for (const s of [-1.42, 1.42]) {
      kit.add('paint', cylinder(0.11, 0.13, 2.6, 20).translate(s, 1.3, d / 2 + 1.7), m, { zone, layer, tint: '#ffffff' });
      box('slab', s, d / 2 + 1.7, 0, 0.36, 0.36, 0.3, m);
    }
    for (let i = 0; i < 2; i++) box('cement', 0, d / 2 + 0.9 + i * 0.3, 0, 2.6, 2 - i * 0.2, 0.3 - i * 0.14, m);
    layer = '';
  };
  const tree = (x: number, z: number, size: number) => plants.push({ n: 'tree-a', x, y: ground - 0.05, z, size: size * 3.6, turn: rnd() * 6.3 });
  const hedge = (x: number, z: number, size = between(1, 1.45)) => plants.push({ n: 'bush', x, y: ground - 0.05, z, size, turn: rnd() * 6.3 });
  let palms = 0;
  const coconut = (x: number, z: number, h: number) => palm(kit, x, ground - 0.05, z, h, 77 + palms++ * 13, zone);
  /** Banana plants: wide leaves around a green stem. */
  const banana = (x: number, z: number) => {
    const m = at(x, ground, z, rnd() * 6);
    kit.add('leafC', cylinder(0.08, 0.12, 1.8, 14).translate(0, 0.9, 0), m, { zone });
    for (let i = 0; i < 9; i++) {
      const g = new THREE.PlaneGeometry(1, 1, 10, 4);
      const p = g.attributes.position;
      const [L, up] = [between(1.3, 1.8), i % 3 ? 0.9 : 1.6];
      for (let j = 0; j < p.count; j++) {
        const [t, s] = [p.getX(j) + 0.5, p.getY(j) * 2];
        const wide = 0.27 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.13)), 0.6);
        p.setXYZ(j, L * t * (up > 1 ? 0.5 : 0.85), L * (up * t - 0.95 * t * t) - Math.abs(s) * wide * 0.35 + 0.012 * Math.sin(t * 40 + s), s * wide);
      }
      g.computeVertexNormals();
      kit.add('leafC', g, m.clone().multiply(new THREE.Matrix4().makeRotationY(i * 2.4).setPosition(0, 1.7, 0)), { zone });
    }
  };

  const [W, D] = [plot.w / 2, plot.d / 2];
  const lane = 5.2;
  const kerb = D + 1.5;
  const mid = kerb + lane / 2;

  // The family's own boundary wall and gate, just outside the land.
  const wallAround = (x0: number, z0: number, x1: number, z1: number, h: number) => {
    const long = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
    if (long < 0.2) return;
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    const across = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    box('paint', cx, cz, ground - 0.1, across ? long : 0.13, across ? 0.13 : long, h, undefined, '#efe6d4');
    box('kerb', cx, cz, ground - 0.1 + h, across ? long + 0.04 : 0.22, across ? 0.22 : long + 0.04, 0.06);
    const n = Math.floor(long / 3);
    for (let i = 1; i < n; i++) box('paint', across ? x0 + (long * i) / n : cx, across ? cz : Math.min(z0, z1) + (long * i) / n, ground - 0.1, 0.24, 0.24, h, undefined, '#e6dcc8');
  };
  const e = 0.07;
  const gate = Math.max(-W + 1.7, Math.min(W - 1.7, gateX));
  wallAround(-W - e, -D - e, W + e, -D - e, 1.7);
  wallAround(-W - e, -D - e, -W - e, D + e, 1.7);
  wallAround(W + e, -D - e, W + e, D + e, 1.7);
  wallAround(-W - e, D + e, gate - 1.5, D + e, 1.15);
  wallAround(gate + 1.5, D + e, W + e, D + e, 1.15);
  for (const s of [-1.5, 1.5]) {
    box('paint', gate + s, D + e, ground - 0.1, 0.34, 0.34, 1.62, undefined, '#f6efe0');
    box('kerb', gate + s, D + e, ground + 1.5, 0.44, 0.44, 0.07);
    kit.add('lamp', new THREE.SphereGeometry(0.1, 20, 16).translate(gate + s, ground + 1.68, D + e), undefined, { zone });
    box('iron', gate + s, D + e, ground + 1.56, 0.1, 0.1, 0.04);
  }
  for (const s of [-1, 1]) {
    for (const y of [0.13, 0.95, 1.22]) box('iron', gate + s * 0.68, D + e, ground + y, 1.3, 0.035, 0.035);
    for (let i = 0; i <= 12; i++) box('iron', gate + s * (0.045 + i * 0.106), D + e, ground + 0.12, 0.016, 0.016, 1.13 + 0.09 * Math.sin((i / 12) * Math.PI));
    for (const x of [0.03, 1.33]) box('iron', gate + s * x, D + e, ground + 0.05, 0.04, 0.04, 1.24);
  }
  box('cement', gate, D + 0.85, ground - 0.04, 2.8, 1.4, 0.06);

  // The lane, with open drains and kerbs on both sides.
  const L = 190;
  box('asphalt', 0, mid, ground - 0.1, L, lane, 0.09);
  for (const z of [kerb - 0.2, kerb + lane + 0.2]) {
    box('kerb', 0, z - 0.15, ground - 0.1, L, 0.08, 0.13);
    box('kerb', 0, z + 0.15, ground - 0.1, L, 0.08, 0.13);
    box('soil', 0, z, ground - 0.1, L, 0.24, 0.045);
  }
  for (let x = -L / 2; x < L / 2; x += 4) box('white', x, mid, ground - 0.012, 1.6, 0.09, 0.005);
  // Concrete poles, wires and a street lamp on each pole.
  const poleZ = kerb + lane + 0.75;
  const span = 26;
  const first = -span * 3 + 9;
  layer = 'wires';
  for (let i = 0; i < 7; i++) {
    const x = first + i * span;
    kit.add('slab', cylinder(0.1, 0.17, 8.4, 14).translate(0, 4.2, 0), at(x, ground, poleZ), { zone, layer });
    box('iron', x, poleZ, ground + 7.7, 0.09, 1.5, 0.09);
    for (const dz of [-0.65, 0, 0.65]) kit.add('ceramic', cylinder(0.035, 0.05, 0.12, 10).translate(x, ground + 7.84, poleZ + dz), undefined, { zone, layer });
    box('iron', x, poleZ - 0.6, ground + 6.3, 0.05, 1.2, 0.05);
    box('metal', x, poleZ - 1.25, ground + 6.27, 0.16, 0.42, 0.09, undefined, undefined, 0.03);
    box('lamp', x, poleZ - 1.27, ground + 6.255, 0.11, 0.3, 0.02);
    if (i === 6) continue;
    for (const dz of [-0.65, 0, 0.65]) {
      const pts = Array.from({ length: 13 }, (_, q) => new THREE.Vector3(x + (span * q) / 12, ground + 7.9 - 2.2 * (q / 12) * (1 - q / 12), poleZ + dz));
      kit.add('black', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.011, 5), undefined, { zone, layer });
    }
  }
  layer = '';

  // Homes on both sides, behind, and across the lane.
  const row = (z: number, turn: number, from: number, dir: 1 | -1, n: number) => {
    let x = from;
    for (let i = 0; i < n; i++) {
      const w = between(8, 11.5);
      const d = between(7, 9);
      const c = x + dir * (w / 2 + between(2.2, 4));
      house(c, z + between(-1.2, 1.2), turn, w, d, rnd() < 0.35 ? 2 : 1);
      rnd() < 0.6 ? coconut(c + dir * (w / 2 + 1.4), z - Math.cos(turn) * between(3, 6), between(6.5, 9.5)) : tree(c + dir * (w / 2 + 1.5), z + between(-3, 3), between(1, 1.5));
      for (const q of [-0.42, -0.26, 0.28, 0.44]) hedge(c + w * q, z + Math.cos(turn) * (d / 2 + 2.5 + rnd() * 0.4));
      x = c + dir * (w / 2 + between(1, 2.5));
      wallAround(x, z - 7, x, z + 6.5, 1.4);
    }
  };
  const line = Math.min(0, D - 11);
  row(line, 0, W + 0.4, 1, 3);
  row(line, 0, -W - 0.4, -1, 3);
  const far = kerb + lane + 9.5;
  row(far, Math.PI, 1.5, 1, 3);
  row(far, Math.PI, -1.5, -1, 3);
  row(-D - 13, Math.PI, 1, 1, 2);
  row(-D - 13, Math.PI, -1, -1, 2);
  // Trees behind the back wall, and further away.
  for (let i = 0; i < 6; i++) tree(between(-W - 3, W + 3), -D - between(2.4, 4.5), between(0.9, 1.4));
  for (let i = 0; i < 3; i++) banana(between(-W, W), -D - between(1.2, 2));
  banana(-W - 1.3, D - 3.5);
  banana(W + 1.3, -D + 3);
  coconut(-W - 2, -D + 4, 8.5);
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2;
    const r = between(46, 92);
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    if (Math.abs(z - mid) < 7) continue;
    i % 5 === 0 ? coconut(x, z, between(9, 13)) : tree(x, z, between(1.9, 3.2));
  }

  // A parked three-wheeler.
  const tuk = at(-W - 5, ground, kerb + 1, 0);
  const panel = (p: [number, number][], z: number, th: number, k: Look) => {
    const s = new THREE.Shape(p.map(([a, b]) => new THREE.Vector2(a, b)));
    kit.add(k, new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }).translate(0, 0, z), tuk, { zone });
  };
  for (const s of [-0.62, 0.58]) panel([[-1.05, 0.4], [-1.1, 0.95], [-0.35, 0.98], [-0.25, 0.62], [0.55, 0.6], [0.75, 0.35], [-0.7, 0.32]], s, 0.04, 'red');
  panel([[-1.1, 1.0], [-1.05, 1.62], [-0.8, 1.74], [0.55, 1.74], [0.82, 1.62], [0.8, 1.56], [0.5, 1.66], [-0.78, 1.66], [-0.97, 1.56], [-1.03, 1.0]], -0.62, 1.24, 'black');
  box('red', -0.95, 0, 0.42, 0.28, 1.2, 0.55, tuk, undefined, 0.05);
  box('black', -0.55, 0, 0.62, 0.6, 1.08, 0.14, tuk, undefined, 0.05);
  box('black', -0.82, 0, 0.75, 0.14, 1.08, 0.5, tuk, undefined, 0.05);
  box('black', 0.28, 0, 0.62, 0.34, 0.6, 0.12, tuk, undefined, 0.04);
  box('red', 0.92, 0, 0.42, 0.3, 0.9, 0.62, tuk, undefined, 0.09);
  kit.add('glass', new THREE.PlaneGeometry(1.1, 0.66).rotateY(Math.PI / 2).rotateZ(0.22).translate(0.88, 1.33, 0), tuk, { zone });
  for (const s of [-0.58, 0.58]) kit.add('black', new THREE.CylinderGeometry(0.02, 0.02, 0.72, 8).rotateZ(0.22).translate(0.88, 1.34, s), tuk, { zone });
  kit.add('lamp', new THREE.SphereGeometry(0.075, 18, 14).scale(0.5, 1, 1).translate(1.07, 0.82, 0), tuk, { zone });
  kit.add('red', new THREE.SphereGeometry(0.26, 22, 12, 0, 6.3, 0, 1.5).scale(1, 0.8, 0.5).translate(0.95, 0.27, 0), tuk, { zone });
  for (const [x, z] of [[-0.68, -0.55], [-0.68, 0.55], [0.95, 0]]) {
    kit.add('black', new THREE.TorusGeometry(0.16, 0.055, 14, 28).translate(x, 0.21, z), tuk, { zone });
    kit.add('metal', cylinder(0.11, 0.11, 0.05, 20).rotateX(Math.PI / 2).translate(x, 0.21, z), tuk, { zone });
  }

  // Hills on the horizon, faded by the air.
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rnd() * 0.15;
    const r = between(125, 165);
    const g = new THREE.SphereGeometry(1, 20, 10, 0, 6.3, 0, 1.57).scale(between(26, 46), between(8, 24), between(18, 30));
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) p.setY(j, p.getY(j) * (0.85 + 0.15 * Math.sin(p.getX(j) * 0.35 + i) * Math.cos(p.getZ(j) * 0.4)));
    g.computeVertexNormals();
    kit.add('hill', g, at(Math.cos(a) * r, ground - 1, Math.sin(a) * r, -a + 1.57), { zone });
  }
  // Grass everywhere around the family's land.
  const R = 210;
  for (const [x0, x1, z0, z1] of [[-R, R, -R, -D], [-R, R, D, R], [-R, -W, -D, D], [W, R, -D, D]]) {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, ground - 0.06, (z0 + z1) / 2);
    kit.add('grass', g, undefined, { zone });
  }
  return plants;
}
