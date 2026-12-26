import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { textures } from './textures';

/**
 * A quiet Sri Lankan lane around the family's land. It is imaginary and only for atmosphere.
 * Everything with the same material is joined into one mesh, so phones can draw it easily.
 */

const WALLS = ['#f3e7cf', '#e9d9c0', '#dfe6e2', '#f0d8c2', '#e6e1d2', '#d6e2e8', '#f2e3b8'];
const ROOFS = ['#b2573a', '#a34e34', '#8f9ea3', '#bd6a48', '#7d8b90'];

export function neighbours(plot: { w: number; d: number }, gateX: number, ground: number): THREE.Group {
  let seed = 41;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const between = (a: number, b: number) => a + rnd() * (b - a);
  const parts: THREE.BufferGeometry[] = [];
  const color = new THREE.Color();

  /** Adds a shape in one colour. */
  const add = (g: THREE.BufferGeometry, c: string, m?: THREE.Matrix4) => {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.deleteAttribute('uv');
    if (m) flat.applyMatrix4(m);
    flat.computeVertexNormals();
    color.set(c);
    const n = flat.attributes.position.count;
    const v = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(v, i * 3);
    flat.setAttribute('color', new THREE.BufferAttribute(v, 3));
    parts.push(flat);
  };
  const at = (x: number, y: number, z: number, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
  /** A box standing on the ground. When it belongs to something that is turned, pass that thing's matrix. */
  const box = (x: number, z: number, y0: number, w: number, d: number, h: number, c: string, m?: THREE.Matrix4) => add(new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z), c, m);
  const tube = (a: THREE.Vector3, b: THREE.Vector3, r: number, c: string) => {
    const l = a.distanceTo(b);
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())).setPosition(a.clone().add(b).multiplyScalar(0.5));
    add(new THREE.CylinderGeometry(r, r, l, 4, 1, true), c, m);
  };

  const house = (x: number, z: number, turn: number, w: number, d: number, floors: number) => {
    const m = at(x, ground, z, turn);
    const wall = pick(WALLS);
    const roof = pick(ROOFS);
    const h = 3 * floors;
    box(0, 0, 0, w + 0.2, d + 0.2, 0.3, '#8f918b', m);
    box(0, 0, 0.3, w, d, h, wall, m);
    if (floors > 1) box(0, 0, 3.2, w + 0.3, d + 0.3, 0.16, '#d9d6cb', m);
    // A roof with two slopes and a wide overhang.
    const [a, b, top, eave] = [w / 2 + 0.6, d / 2 + 0.7, 0.3 + h + d * 0.24, 0.3 + h - 0.12];
    const v = (p: number[][]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3)); return g; };
    const [A, B, C, D, E, F] = [[-a, eave, b], [a, eave, b], [a, eave, -b], [-a, eave, -b], [-a, top, 0], [a, top, 0]];
    add(v([A, B, F, A, F, E, C, D, E, C, E, F, B, A, D, B, D, C]), roof, m);
    add(v([[-w / 2, 0.3 + h, d / 2], [-w / 2, 0.3 + h + d * 0.2, 0], [-w / 2, 0.3 + h, -d / 2], [w / 2, 0.3 + h, -d / 2], [w / 2, 0.3 + h + d * 0.2, 0], [w / 2, 0.3 + h, d / 2]]), wall, m);
    for (let f = 0; f < floors; f++) {
      const y = 0.3 + 3 * f;
      for (const side of [1, -1])
        for (let i = 0; i < 3; i++) {
          const px = (i - 1) * w * 0.31;
          if (side > 0 && i === 1 && f === 0) {
            box(px, (d / 2) * side, y, 1, 0.08, 2.1, '#6d4229', m);
            continue;
          }
          box(px, (d / 2) * side, y + 0.85, 1.4, 0.1, 1.25, '#fbfaf5', m);
          box(px, (d / 2 + 0.02) * side, y + 0.93, 1.24, 0.1, 1.09, '#4c626b', m);
          box(px, (d / 2 + 0.03) * side, y + 0.93, 0.05, 0.1, 1.09, '#fbfaf5', m);
        }
      for (const side of [1, -1]) {
        box((w / 2) * side, 0, y + 0.85, 0.1, 1.4, 1.25, '#fbfaf5', m);
        box((w / 2 + 0.02) * side, 0, y + 0.93, 0.1, 1.24, 1.09, '#4c626b', m);
      }
    }
    // A small porch over the door.
    box(0, d / 2 + 0.9, 2.55, 3, 1.8, 0.12, roof, m);
    for (const s of [-1.35, 1.35]) box(s, d / 2 + 1.65, 0, 0.16, 0.16, 2.6, '#f7f3e8', m);
  };

  const tree = (x: number, z: number, size: number) => {
    const green = pick(['#5b8a4c', '#4f7f45', '#6c9a56', '#557f4e']);
    add(new THREE.CylinderGeometry(0.11 * size, 0.17 * size, 1.9 * size, 6).translate(0, 0.95 * size, 0), '#7d6247', at(x, ground, z));
    for (const [dx, dy, dz, r] of [[0, 2.9, 0, 1.35], [0.85, 2.4, 0.3, 0.95], [-0.75, 2.5, -0.35, 1], [0.1, 2.4, -0.85, 0.85]])
      add(new THREE.IcosahedronGeometry(r * size, 1).scale(1, 0.85, 1).translate(dx * size, dy * size, dz * size), green, at(x, ground, z, rnd() * 6));
  };
  const palm = (x: number, z: number, h: number) => {
    const m = at(x, ground, z, rnd() * 6.3);
    const bend = between(0.5, 1.3);
    const n = 14;
    for (let i = 0; i < n; i++) add(new THREE.CylinderGeometry(0.12 - i * 0.006, 0.135 - i * 0.006, h / n + 0.06, 6).translate(bend * ((i + 0.5) / n) ** 2, (h * (i + 0.5)) / n, 0), i % 2 ? '#9f8b6b' : '#a69273', m);
    for (let i = 0; i < 11; i++) {
      const p: number[] = [];
      const L = between(1.9, 2.5);
      const spine = (t: number) => [t * L, 0.55 * t - 1.6 * t * t, 0];
      for (let q = 0; q < 5; q++) for (const s of [-1, 1]) {
        const [t0, t1] = [q / 5, (q + 1) / 5];
        const edge = (t: number) => { const [ex, ey] = spine(t); const wide = 0.42 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.12)); return [ex, ey - wide * 0.55, s * wide]; };
        const quad = [spine(t0), edge(t0), edge(t1), spine(t0), edge(t1), spine(t1)];
        p.push(...(s > 0 ? quad : quad.reverse()).flat());
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      add(g, i % 2 ? '#5f9455' : '#4d8048', m.clone().multiply(new THREE.Matrix4().makeRotationY((i * Math.PI * 2) / 11 + rnd() * 0.3).setPosition(bend, h, 0)));
    }
    for (let i = 0; i < 4; i++) add(new THREE.IcosahedronGeometry(0.14, 0).translate(bend + Math.cos(i * 1.6) * 0.2, h - 0.18, Math.sin(i * 1.6) * 0.2), '#c99a43', m);
  };
  const banana = (x: number, z: number) => {
    const m = at(x, ground, z, rnd() * 6);
    add(new THREE.CylinderGeometry(0.09, 0.13, 1.7, 6).translate(0, 0.85, 0), '#93a562', m);
    for (let i = 0; i < 7; i++) {
      const p: number[] = [];
      for (let q = 0; q < 4; q++) {
        const f = (t: number, s: number) => [t * 1.35, 1.1 * t - 1.35 * t * t, s * 0.24 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1))];
        const [t0, t1] = [q / 4, (q + 1) / 4];
        p.push(...f(t0, -1), ...f(t0, 1), ...f(t1, 1), ...f(t0, -1), ...f(t1, 1), ...f(t1, -1));
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      add(g, i % 2 ? '#7bab4f' : '#699b46', m.clone().multiply(new THREE.Matrix4().makeRotationY((i * Math.PI * 2) / 7).setPosition(0, 1.65, 0)));
    }
  };
  const hedge = (x: number, z: number) => {
    add(new THREE.IcosahedronGeometry(between(0.4, 0.65), 1).scale(1.2, 0.9, 1), pick(['#5b8f4c', '#6b9b57']), at(x, ground + 0.35, z));
    for (let i = 0; i < 4; i++) add(new THREE.IcosahedronGeometry(0.07, 0), '#cf4646', at(x + between(-0.45, 0.45), ground + between(0.5, 0.85), z + 0.42));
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
    box(cx, cz, ground - 0.1, across ? long : 0.12, across ? 0.12 : long, h, '#ece4d2');
    box(cx, cz, ground - 0.1 + h, across ? long + 0.04 : 0.2, across ? 0.2 : long + 0.04, 0.07, '#c9bfa8');
  };
  const e = 0.07;
  const gate = Math.max(-W + 1.7, Math.min(W - 1.7, gateX));
  wallAround(-W - e, -D - e, W + e, -D - e, 1.7);
  wallAround(-W - e, -D - e, -W - e, D + e, 1.7);
  wallAround(W + e, -D - e, W + e, D + e, 1.7);
  wallAround(-W - e, D + e, gate - 1.5, D + e, 1.15);
  wallAround(gate + 1.5, D + e, W + e, D + e, 1.15);
  for (const s of [-1.5, 1.5]) {
    box(gate + s, D + e, ground - 0.1, 0.3, 0.3, 1.6, '#f3ecdc');
    box(gate + s, D + e, ground + 1.5, 0.4, 0.4, 0.08, '#c9bfa8');
  }
  for (const s of [-1, 1]) {
    for (const y of [0.15, 0.7, 1.2]) box(gate + s * 0.68, D + e, ground + y, 1.32, 0.05, 0.05, '#39444a');
    for (let i = 0; i <= 8; i++) box(gate + s * (0.03 + i * 0.163), D + e, ground + 0.12, 0.025, 0.03, 1.16, '#39444a');
  }
  box(gate, D + 0.85, ground - 0.04, 2.8, 1.4, 0.06, '#bdb9ac');

  // The lane, with drains on both sides.
  const L = 190;
  box(0, mid, ground - 0.1, L, lane, 0.09, '#6d7072');
  for (const z of [kerb - 0.2, kerb + lane + 0.2]) box(0, z, ground - 0.1, L, 0.34, 0.12, '#a9aaa3');
  for (let x = -L / 2; x < L / 2; x += 4) box(x, mid, ground - 0.008, 1.6, 0.1, 0.006, '#e9e6da');
  // Concrete poles and wires.
  const poleZ = kerb + lane + 0.75;
  const span = 26;
  const first = -span * 3 + 9;
  for (let i = 0; i < 7; i++) {
    const x = first + i * span;
    add(new THREE.CylinderGeometry(0.11, 0.17, 8.4, 6).translate(0, 4.2, 0), '#b7b4a8', at(x, ground, poleZ));
    box(x, poleZ, ground + 7.7, 0.1, 1.5, 0.1, '#8c8a80');
    if (i === 6) continue;
    for (const dz of [-0.65, 0, 0.65]) {
      const pt = (t: number) => new THREE.Vector3(x + span * t, ground + 7.85 - 1.1 * 4 * t * (1 - t) * 0.5, poleZ + dz);
      for (let q = 0; q < 6; q++) tube(pt(q / 6), pt((q + 1) / 6), 0.012, '#3a3f42');
    }
  }

  // Homes on both sides, behind, and across the lane.
  const row = (z: number, turn: number, from: number, dir: 1 | -1, n: number) => {
    let x = from;
    for (let i = 0; i < n; i++) {
      const w = between(8, 11.5);
      const d = between(7, 9);
      const c = x + dir * (w / 2 + between(2.2, 4));
      house(c, z + between(-1.2, 1.2), turn, w, d, rnd() < 0.35 ? 2 : 1);
      rnd() < 0.6 ? palm(c + dir * (w / 2 + 1.4), z - Math.cos(turn) * between(3, 6), between(6.5, 9.5)) : tree(c + dir * (w / 2 + 1.5), z + between(-3, 3), between(1, 1.6));
      hedge(c - w * 0.3, z + Math.cos(turn) * (d / 2 + 2.6));
      hedge(c + w * 0.33, z + Math.cos(turn) * (d / 2 + 2.4));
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
  for (let i = 0; i < 6; i++) tree(between(-W - 3, W + 3), -D - between(2.2, 4.5), between(0.9, 1.5));
  for (let i = 0; i < 3; i++) banana(between(-W, W), -D - between(1.2, 2));
  banana(-W - 1.3, D - 3.5);
  banana(W + 1.3, -D + 3);
  palm(-W - 2, -D + 4, 8.5);
  for (let i = 0; i < 34; i++) {
    const a = rnd() * Math.PI * 2;
    const r = between(48, 88);
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    if (Math.abs(z - mid) < 6) continue;
    rnd() < 0.4 ? palm(x, z, between(8, 12)) : tree(x, z, between(1.7, 2.9));
  }

  // A parked three-wheeler.
  const tuk = at(-W - 5, ground, kerb + 1, 0);
  const red = '#b9322c';
  box(0, 0, 0.32, 1.9, 1.2, 0.5, red, tuk);
  box(-0.35, 0, 0.8, 1.1, 1.16, 0.25, red, tuk);
  box(-0.1, 0, 1.62, 1.9, 1.24, 0.1, '#23282b', tuk);
  box(-0.98, 0, 0.8, 0.06, 1.16, 0.85, '#23282b', tuk);
  box(0.82, 0, 0.8, 0.05, 1.1, 0.8, '#9fc3cf', tuk);
  for (const s of [-0.55, 0.55]) box(0.8, s, 0.8, 0.06, 0.06, 0.85, '#23282b', tuk);
  box(1.05, 0, 0.32, 0.35, 0.7, 0.42, red, tuk);
  for (const [x, z] of [[-0.6, -0.55], [-0.6, 0.55], [0.95, 0]]) add(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 12).rotateX(Math.PI / 2).translate(x, 0.24, z), '#1f2325', tuk);

  // Hills on the horizon.
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rnd() * 0.15;
    const r = between(125, 165);
    add(new THREE.ConeGeometry(between(24, 42), between(9, 27), 7, 1, true).translate(0, 3, 0), pick(['#7f9f83', '#8aa892', '#76977f']), at(Math.cos(a) * r, ground, Math.sin(a) * r, rnd() * 3));
  }

  const out = new THREE.Group();
  const all = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  out.add(new THREE.Mesh(all, new THREE.MeshLambertMaterial({ vertexColors: true })));
  const field = new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2);
  const uv = field.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 420, uv.getY(i) * 420);
  const grass = new THREE.Mesh(field, new THREE.MeshLambertMaterial({ map: textures.grass(), color: '#eef2df' }));
  grass.position.y = ground - 0.07;
  grass.receiveShadow = true;
  out.add(grass);
  return out;
}

/** The sky: pale at the horizon and blue above, with a few clouds. */
export function skyDome(): THREE.Group {
  const out = new THREE.Group();
  const g = new THREE.SphereGeometry(215, 24, 14);
  const c = new Float32Array(g.attributes.position.count * 3);
  const [low, high] = [new THREE.Color('#dcebef'), new THREE.Color('#7fb4d8')];
  for (let i = 0; i < g.attributes.position.count; i++) low.clone().lerp(high, Math.max(0, Math.min(1, g.attributes.position.getY(i) / 150)) ** 0.7).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  out.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
  let s = 9;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const puffs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 11; i++) {
    const a = rnd() * Math.PI * 2;
    const y = 52 + rnd() * 48;
    for (let q = 0; q < 5; q++) {
      const r = 5 + rnd() * 7;
      const p = new THREE.IcosahedronGeometry(r, 2).scale(1.7, 0.42, 1).translate((q - 2) * 8, rnd() * 2, rnd() * 5);
      puffs.push(p.applyMatrix4(new THREE.Matrix4().makeRotationY(-a + Math.PI / 2).setPosition(Math.cos(a) * 165, y, Math.sin(a) * 165)));
    }
  }
  const m = new THREE.Mesh(mergeGeometries(puffs)!, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.82, fog: false, depthWrite: false }));
  puffs.forEach((p) => p.dispose());
  out.add(m);
  out.children.forEach((m2, i) => (m2.renderOrder = -2 + i));
  return out;
}
