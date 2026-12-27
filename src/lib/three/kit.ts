import * as THREE from 'three';
import { type BakeQuad, pack, type Packed, type Sheet, shine, SIDES } from './light/bake';
import type { Look, Materials } from './materials';

type V3 = [number, number, number];

/** Light probes of one room or of the garden: a small grid of points. */
interface Zone {
  id: string;
  min: V3;
  max: V3;
  n: V3;
  from: number;
  /** Distance from the outermost probes to the walls. */
  edge: number;
}

interface Bucket {
  look: Look;
  chart: boolean;
  layer: string;
  pos: number[];
  nor: number[];
  uv: number[];
  uv1: number[];
  color: number[];
  idx: number[];
  /** Which quad each corner belongs to, for chart buckets. */
  quad: number[];
  st: number[];
  /** Runs of corners and the zone that lights them. */
  runs: { from: number; to: number; zone: string }[];
}

export interface QuadOptions {
  /** Patch size for the light calculation. 0 leaves the quad out of the light picture. */
  size?: number;
  layer?: string;
  /** Turns the picture by 90 degrees. */
  turn?: boolean;
  /** Moves the picture, so neighbouring parts differ. */
  shift?: number;
  zone?: string;
  /** Lie on a shared sheet made with `sheet`. */
  on?: number;
}

/** Collects all parts of a house, joins those with the same look into one mesh, and lights them. */
export class Kit {
  private buckets = new Map<string, Bucket>();
  private quads: BakeQuad[] = [];
  private sheets: Sheet[] = [];
  private zones: Zone[] = [];
  private probes: number[] = [];
  packed: Packed | null = null;
  /** Meshes that need new corner light when the calculation answers. */
  private lit: { attr: THREE.BufferAttribute; pos: Float32Array; nor: Float32Array; runs: { from: number; to: number; zone: string }[] }[] = [];

  constructor(private mats: Materials, private fine: number) {}

  private bucket(look: Look, chart: boolean, layer: string): Bucket {
    const key = `${look}|${chart}|${layer}`;
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { look, chart, layer, pos: [], nor: [], uv: [], uv1: [], color: [], idx: [], quad: [], st: [], runs: [] }));
    return b;
  }

  albedo = (k: Look) => this.mats.albedo(k);

  /** One rectangle of light for many quads in the same plane. */
  sheet(c: [V3, V3, V3, V3], size: number): number {
    return this.sheets.push({ p: c.flat(), size: size * this.fine }) - 1;
  }

  /** A flat four-cornered surface seen from the side where its corners run anticlockwise. */
  quad(look: Look, c: [V3, V3, V3, V3], o: QuadOptions = {}) {
    const [a, b, , d] = c;
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const e: V3 = [c[2][0] - a[0], c[2][1] - a[1], c[2][2] - a[2]];
    let n = cross(u, e);
    let l = Math.hypot(...n);
    if (l < 1e-9) (n = cross(e, v)), (l = Math.hypot(...n));
    if (l < 1e-9) return;
    n = [n[0] / l, n[1] / l, n[2] / l];
    const chart = o.size !== 0;
    const k = this.bucket(look, chart, o.layer ?? '');
    const at = k.pos.length / 3;
    const s = o.shift ?? 0;
    const on = chart ? (o.on ?? this.sheet(c, o.size ?? 0.13)) : -1;
    const st: number[] = [];
    c.forEach((p, i) => {
      k.pos.push(...p);
      k.nor.push(...n);
      const [x, y] = flat(p, n);
      k.uv.push(...(o.turn ? [y + s, x] : [x + s, y]));
      if (!chart) return;
      if (o.on === undefined) st.push(i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0);
      else {
        const q = this.sheets[on].p;
        for (const e of [3, 9]) {
          const [ax, ay, az] = [q[e] - q[0], q[e + 1] - q[1], q[e + 2] - q[2]];
          st.push(((p[0] - q[0]) * ax + (p[1] - q[1]) * ay + (p[2] - q[2]) * az) / (ax * ax + ay * ay + az * az));
        }
      }
      k.st.push(st[i * 2], st[i * 2 + 1]);
      k.quad.push(on);
    });
    k.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
    if (chart) this.quads.push({ p: c.flat(), albedo: this.mats.albedo(look), sheet: on, st });
    else k.runs.push({ from: at, to: at + 4, zone: o.zone ?? 'auto' });
  }

  /** A solid with a level floor plan and any heights at its four corners. `skip` leaves faces out. */
  prism(look: Look | Partial<Record<Face, Look>>, x0: number, x1: number, z0: number, z1: number, lo: (x: number, z: number) => number, hi: (x: number, z: number) => number, o: QuadOptions & { skip?: Face[] } = {}) {
    const p = (x: number, z: number, f: (x: number, z: number) => number): V3 => [x, f(x, z), z];
    const faces: Record<Face, [V3, V3, V3, V3]> = {
      top: [p(x0, z1, hi), p(x1, z1, hi), p(x1, z0, hi), p(x0, z0, hi)],
      bottom: [p(x0, z0, lo), p(x1, z0, lo), p(x1, z1, lo), p(x0, z1, lo)],
      front: [p(x0, z1, lo), p(x1, z1, lo), p(x1, z1, hi), p(x0, z1, hi)],
      back: [p(x1, z0, lo), p(x0, z0, lo), p(x0, z0, hi), p(x1, z0, hi)],
      right: [p(x1, z1, lo), p(x1, z0, lo), p(x1, z0, hi), p(x1, z1, hi)],
      left: [p(x0, z0, lo), p(x0, z1, lo), p(x0, z1, hi), p(x0, z0, hi)],
    };
    for (const f of Object.keys(faces) as Face[]) {
      if (o.skip?.includes(f)) continue;
      const k = typeof look === 'string' ? look : look[f];
      if (k) this.quad(k, faces[f], o);
    }
  }
  box(look: Look | Partial<Record<Face, Look>>, x0: number, y0: number, z0: number, w: number, h: number, d: number, o: QuadOptions & { skip?: Face[] } = {}) {
    if (w <= 0 || h <= 0 || d <= 0) return;
    this.prism(look, x0, x0 + w, z0, z0 + d, () => y0, () => y0 + h, o);
  }

  /** Any shape. Its light comes from the probes around it. */
  add(look: Look, g: THREE.BufferGeometry, m?: THREE.Matrix4, o: { zone?: string; layer?: string; metres?: boolean; tint?: string } = {}) {
    const k = this.bucket(look, false, o.layer ?? '');
    const at = k.pos.length / 3;
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const uv = g.attributes.uv;
    const c = o.tint ? new THREE.Color(o.tint) : null;
    const flip = !!m && m.determinant() < 0;
    const e = m?.elements;
    const f = e ? new THREE.Matrix3().getNormalMatrix(m!).elements : null;
    const [P, N] = [p.array as Float32Array, n.array as Float32Array];
    const plain = o.metres === false && uv;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z, u, v, w] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
      if (e && f) {
        k.pos.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
        const [a, b, c2] = [f[0] * u + f[3] * v + f[6] * w, f[1] * u + f[4] * v + f[7] * w, f[2] * u + f[5] * v + f[8] * w];
        const l = Math.sqrt(a * a + b * b + c2 * c2) || 1;
        k.nor.push(a / l, b / l, c2 / l);
      } else {
        k.pos.push(x, y, z);
        k.nor.push(u, v, w);
      }
      if (plain) k.uv.push(uv.getX(i), uv.getY(i));
      else {
        const [ax, ay, az] = [Math.abs(u), Math.abs(v), Math.abs(w)];
        if (ay >= ax && ay >= az) k.uv.push(x, -z * (ay < 0.98 ? 1 / Math.max(0.3, ay) : 1));
        else if (ax > az) k.uv.push(u > 0 ? -z : z, y);
        else k.uv.push(w > 0 ? x : -x, y);
      }
      if (c) k.color.push(c.r, c.g, c.b);
    }
    const I = g.index?.array;
    const count = I ? I.length : p.count;
    for (let i = 0; i < count; i += 3) {
      const [a, b, d] = I ? [at + I[i], at + I[i + 1], at + I[i + 2]] : [at + i, at + i + 1, at + i + 2];
      if (flip) k.idx.push(a, d, b);
      else k.idx.push(a, b, d);
    }
    k.runs.push({ from: at, to: at + p.count, zone: o.zone ?? 'auto' });
    g.dispose();
  }

  /** An unseen block that casts shade and gives back colour, standing in for detailed furniture. */
  block(albedo: V3, x0: number, y0: number, z0: number, w: number, h: number, d: number) {
    const [x1, y1, z1] = [x0 + w, y0 + h, z0 + d];
    const f: number[][] = [
      [x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0], [x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1],
      [x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], [x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0],
      [x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1], [x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0],
    ];
    for (const p of f) this.quads.push({ p, albedo, sheet: this.sheets.push({ p, size: 0.4 * this.fine, hidden: true }) - 1, st: [0, 0, 1, 0, 1, 1, 0, 1] });
  }

  zone(id: string, min: V3, max: V3, step: number, edge = 0) {
    const n = [0, 1, 2].map((k) => Math.max(2, Math.round((max[k] - min[k]) / step) + 1)) as V3;
    this.zones.push({ id, min, max, n, from: this.probes.length / 3, edge });
    for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++)
      this.probes.push(min[0] + ((max[0] - min[0]) * i) / (n[0] - 1), min[1] + ((max[1] - min[1]) * j) / (n[1] - 1), min[2] + ((max[2] - min[2]) * k) / (n[2] - 1));
  }

  /** The numbers the light calculation needs. */
  plan(width: number, height: number) {
    this.packed = pack(this.sheets, width, height);
    return { sheets: this.sheets, quads: this.quads, packed: this.packed, probes: new Float32Array(this.probes) };
  }

  /** Makes the meshes. Call it after `plan`, because the light picture's places are needed. */
  meshes(to: THREE.Object3D, layerOf: (layer: string) => THREE.Object3D = () => to) {
    for (const b of this.buckets.values()) {
      const g = new THREE.BufferGeometry();
      const pos = new Float32Array(b.pos);
      const nor = new Float32Array(b.nor);
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b.uv), 2));
      if (b.color.length) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.color), 3));
      if (b.chart) {
        const { charts, width, height } = this.packed!;
        const uv1 = new Float32Array(b.quad.length * 2);
        b.quad.forEach((q, i) => {
          const c = charts[q];
          uv1[i * 2] = (c.x + b.st[i * 2] * c.w) / width;
          uv1[i * 2 + 1] = (c.y + b.st[i * 2 + 1] * c.h) / height;
        });
        g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
      } else {
        const attr = new THREE.BufferAttribute(new Float32Array(b.pos.length).fill(0.75), 3);
        g.setAttribute('gi', attr);
        this.lit.push({ attr, pos, nor, runs: b.runs });
      }
      g.setIndex(b.pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(b.idx), 1) : new THREE.BufferAttribute(new Uint16Array(b.idx), 1));
      const mesh = new THREE.Mesh(g, this.mats.get(b.look, b.chart));
      mesh.name = b.look;
      mesh.castShadow = b.look !== 'glass' && b.look !== 'lamp';
      mesh.receiveShadow = b.look !== 'glass';
      if (b.look === 'glass') mesh.renderOrder = 5;
      layerOf(b.layer).add(mesh);
    }
    this.buckets.clear();
  }

  /** Places a loaded model. Its shape is shared, but it carries its own light. */
  model(src: THREE.Object3D, m: THREE.Matrix4, zone: string, to: THREE.Object3D) {
    src.updateMatrixWorld(true);
    src.traverse((o) => {
      const s = o as THREE.Mesh;
      if (!s.isMesh) return;
      const world = new THREE.Matrix4().multiplyMatrices(m, s.matrixWorld);
      const nm = new THREE.Matrix3().getNormalMatrix(world);
      const g = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv', 'tangent']) if (s.geometry.attributes[k]) g.setAttribute(k, s.geometry.attributes[k]);
      g.setIndex(s.geometry.index);
      const n = g.attributes.position.count;
      const pos = new Float32Array(n * 3);
      const nor = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        A.fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, i).applyMatrix4(world).toArray(pos, i * 3);
        B.fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, i).applyMatrix3(nm).normalize().toArray(nor, i * 3);
      }
      const attr = new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.75), 3);
      g.setAttribute('gi', attr);
      this.lit.push({ attr, pos, nor, runs: [{ from: 0, to: n, zone }] });
      const mesh = new THREE.Mesh(g, s.material);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(world);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.shared = true;
      to.add(mesh);
    });
  }

  /** Spreads the calculated probe light over all corners that do not use the light picture. */
  shine(sh: Float32Array, bad: Uint8Array) {
    const by = new Map(this.zones.map((z) => [z.id, z]));
    const out = by.get('out');
    const rooms = this.zones.filter((z) => z.id !== 'out');
    const c = [0, 0, 0];
    for (const l of this.lit) {
      const a = l.attr.array as Float32Array;
      for (const r of l.runs) {
        const fixed = by.get(r.zone);
        for (let i = r.from; i < r.to; i++) {
          const [x, y, z] = [l.pos[i * 3], l.pos[i * 3 + 1], l.pos[i * 3 + 2]];
          const [nx, ny, nz] = [l.nor[i * 3], l.nor[i * 3 + 1], l.nor[i * 3 + 2]];
          let q = fixed;
          // Parts of doors and windows belong to whichever side they face.
          if (!q) {
            const [px, py, pz] = [x + nx * 0.14, y + ny * 0.14, z + nz * 0.14];
            let near = 0.08;
            q = out;
            for (const w of rooms) {
              if (py < w.min[1] - 0.3 || py > w.max[1] + 0.35) continue;
              const far = Math.hypot(Math.max(0, w.min[0] - w.edge - px, px - w.max[0] - w.edge), Math.max(0, w.min[2] - w.edge - pz, pz - w.max[2] - w.edge));
              if (far < near) [q, near] = [w, far];
            }
          }
          if (q) sample(q, sh, bad, x, y, z, nx, ny, nz, c);
          a[i * 3] = Math.max(0, c[0]);
          a[i * 3 + 1] = Math.max(0, c[1]);
          a[i * 3 + 2] = Math.max(0, c[2]);
        }
      }
      l.attr.needsUpdate = true;
    }
  }

  /** Light at one place, for the camera's exposure. */
  at(sh: Float32Array, bad: Uint8Array, x: number, y: number, z: number): { id: string; light: number } {
    const q = this.zones.find((w) => w.id !== 'out' && x > w.min[0] - 0.2 && x < w.max[0] + 0.2 && y > w.min[1] - 0.6 && y < w.max[1] + 0.6 && z > w.min[2] - 0.2 && z < w.max[2] + 0.2) ?? this.zones.find((w) => w.id === 'out');
    if (!q) return { id: 'out', light: 1 };
    const c = [0, 0, 0];
    let s = 0;
    for (const n of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      sample(q, sh, bad, x, y, z, n[0], n[1], n[2], c);
      s += Math.max(0, c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1);
    }
    // Half of the answer is the mean of the whole room, so the picture does not flicker near a window.
    let all = 0;
    let n = 0;
    for (let i = q.from; i < q.from + q.n[0] * q.n[1] * q.n[2]; i++) {
      if (bad[i]) continue;
      for (let k = 0; k < 6; k++) all += sh[i * SIDES + k * 3] * 0.3 + sh[i * SIDES + k * 3 + 1] * 0.6 + sh[i * SIDES + k * 3 + 2] * 0.1;
      n += 6;
    }
    return { id: q.id, light: n ? Math.sqrt((s / 6) * (all / n)) : s / 6 };
  }

  /** Light from one zone on a surface that faces n. */
  around(zone: string, sh: Float32Array, bad: Uint8Array, x: number, y: number, z: number, nx: number, ny: number, nz: number, out: number[]) {
    const q = this.zones.find((w) => w.id === zone);
    if (q) sample(q, sh, bad, x, y, z, nx, ny, nz, out);
    for (let k = 0; k < 3; k++) out[k] = Math.max(0, out[k]);
  }
}

export type Face = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';
const A = new THREE.Vector3();
const B = new THREE.Vector3();
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Picture coordinates in metres, seen straight on. */
function flat(p: V3, n: V3): [number, number] {
  const [x, y, z] = n.map(Math.abs);
  if (y >= x && y >= z) return [p[0], -p[2] * (y < 0.98 ? 1 / Math.max(0.3, y) : 1)];
  return x > z ? [n[0] > 0 ? -p[2] : p[2], p[1]] : [n[2] > 0 ? p[0] : -p[0], p[1]];
}

const T = [0, 0, 0];
function sample(q: Zone, sh: Float32Array, bad: Uint8Array, x: number, y: number, z: number, nx: number, ny: number, nz: number, out: number[]) {
  const f = [x, y, z].map((v, k) => Math.max(0, Math.min(q.n[k] - 1.0001, ((v - q.min[k]) / Math.max(1e-6, q.max[k] - q.min[k])) * (q.n[k] - 1))));
  const i = f.map(Math.floor);
  const t = [f[0] - i[0], f[1] - i[1], f[2] - i[2]];
  out[0] = out[1] = out[2] = 0;
  let sum = 0;
  for (let k = 0; k < 8; k++) {
    const [a, b, c] = [k & 1, (k >> 1) & 1, k >> 2];
    const at = q.from + ((i[2] + c) * q.n[1] + i[1] + b) * q.n[0] + i[0] + a;
    if (bad[at]) continue;
    const w = (a ? t[0] : 1 - t[0]) * (b ? t[1] : 1 - t[1]) * (c ? t[2] : 1 - t[2]) + 1e-4;
    shine(sh, at, nx, ny, nz, T);
    for (let j = 0; j < 3; j++) out[j] += T[j] * w;
    sum += w;
  }
  if (sum > 0) for (let j = 0; j < 3; j++) out[j] /= sum;
}

// ---------------------------------------------------------------- shapes

/** A box with soft edges. Small parts get one bevel, which looks the same and needs only 24 corners. */
export function rounded(w: number, h: number, d: number, r = 0.01, n = 3): THREE.BufferGeometry {
  r = Math.min(r, w / 2 - 0.0005, h / 2 - 0.0005, d / 2 - 0.0005);
  if (n <= 2) return bevel(w, h, d, Math.max(0.0002, r));
  return round(w, h, d, r, n);
}

/** Corner i of the box, seen from the face along axis a. */
const BEVEL = (() => {
  const idx: number[] = [];
  const v = (x: number, y: number, z: number, a: number) => (x * 4 + y * 2 + z) * 3 + a;
  const corner = (p: number[]) => (a: number) => v(p[0], p[1], p[2], a);
  const face = (q: number[]) => idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  for (let a = 0; a < 3; a++) {
    const [b, c] = [(a + 1) % 3, (a + 2) % 3];
    for (const s of [0, 1]) {
      const at = (i: number, j: number) => { const p = [0, 0, 0]; p[a] = s; p[b] = i; p[c] = j; return corner(p)(a); };
      face(s ? [at(0, 0), at(1, 0), at(1, 1), at(0, 1)] : [at(0, 0), at(0, 1), at(1, 1), at(1, 0)]);
    }
    // The four edges that run along this axis join the two faces beside them.
    for (const i of [0, 1]) for (const j of [0, 1]) {
      const at = (k: number, on: number) => { const p = [0, 0, 0]; p[a] = k; p[b] = i; p[c] = j; return corner(p)(on); };
      const q = [at(0, b), at(1, b), at(1, c), at(0, c)];
      face(i === j ? q.reverse() : q);
    }
  }
  for (let i = 0; i < 8; i++) {
    const p = [i >> 2, (i >> 1) & 1, i & 1];
    const t = [0, 1, 2].map(corner(p));
    idx.push(...((p[0] + p[1] + p[2]) % 2 ? t : [t[0], t[2], t[1]]));
  }
  return idx;
})();
function bevel(w: number, h: number, d: number, r: number) {
  const half = [w / 2, h / 2, d / 2];
  const pos = new Float32Array(72);
  const nor = new Float32Array(72);
  for (let i = 0; i < 8; i++) for (let a = 0; a < 3; a++) {
    const o = (i * 3 + a) * 3;
    for (let k = 0; k < 3; k++) {
      const s = (k === 0 ? i >> 2 : k === 1 ? (i >> 1) & 1 : i & 1) ? 1 : -1;
      pos[o + k] = s * (k === a ? half[k] : half[k] - r);
      nor[o + k] = k === a ? s : 0;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(BEVEL);
  return g;
}
/** A box with truly round edges, for cushions and large soft shapes. */
function round(w: number, h: number, d: number, r: number, n: number) {
  const s = n * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, s, s, s);
  const p = g.attributes.position;
  const q = g.attributes.normal;
  const b = [w / 2 - r, h / 2 - r, d / 2 - r];
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)];
    const u = v.map((x) => x - (Math.sign(x) * 0.5) / s);
    const l = Math.hypot(...u) || 1;
    const m = u.map((x) => x / l);
    p.setXYZ(i, b[0] * Math.sign(v[0]) + m[0] * r, b[1] * Math.sign(v[1]) + m[1] * r, b[2] * Math.sign(v[2]) + m[2] * r);
    q.setXYZ(i, m[0], m[1], m[2]);
  }
  return g;
}

/** A soft cushion: thick in the middle, thin at the seams, with small creases. */
export function cushion(w: number, h: number, d: number, puff = 0.35, seed = 1) {
  const g = round(w, h, d, Math.min(w, h, d) * 0.46, 5);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i) / (w / 2), p.getY(i) / (h / 2), p.getZ(i) / (d / 2)];
    const thin = [w, h, d].indexOf(Math.min(w, h, d));
    const [a, b] = thin === 0 ? [y, z] : thin === 1 ? [x, z] : [x, y];
    const full = 1 - puff * (Math.pow(Math.abs(a), 3) + Math.pow(Math.abs(b), 3)) * 0.5;
    const crease = 1 + 0.03 * Math.sin(a * 7 + seed) * Math.cos(b * 6 + seed * 2);
    if (thin === 0) p.setX(i, p.getX(i) * full * crease);
    else if (thin === 1) p.setY(i, p.getY(i) * full * crease);
    else p.setZ(i, p.getZ(i) * full * crease);
  }
  g.computeVertexNormals();
  return smooth(g);
}

/** A pillow: full in the middle, pinched at the seam, with slightly pulled-out corners. Lies flat with y up. */
export function pillow(w: number, d: number, h: number, seed = 1) {
  const n = 22;
  const g = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2);
  const under = g.clone();
  for (const [q, side] of [[g, 1], [under, -1]] as const) {
    const p = q.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [a, b] = [p.getX(i), p.getZ(i)];
      const full = Math.pow(Math.max(0, (1 - Math.abs(a) ** 2.4) * (1 - Math.abs(b) ** 2.4)), 0.42);
      const pull = 1 - 0.07 * (1 - Math.abs(a * b)) * Math.max(Math.abs(a), Math.abs(b)) ** 6;
      const crease = 1 + 0.05 * Math.sin(a * 5 + seed) * Math.cos(b * 4 + seed * 1.7) + 0.03 * Math.sin((a + b) * 9 + seed);
      p.setXYZ(i, (a * w * pull) / 2, (side * full * crease * h) / 2, (b * d * pull) / 2);
    }
    if (side < 0) for (let i = 0; i < q.index!.count; i += 3) {
      const t = q.index!.getX(i);
      q.index!.setX(i, q.index!.getX(i + 1));
      q.index!.setX(i + 1, t);
    }
  }
  const out = new THREE.BufferGeometry();
  const join = (k: string) => new THREE.Float32BufferAttribute([...(g.attributes[k].array as Float32Array), ...(under.attributes[k].array as Float32Array)], g.attributes[k].itemSize);
  out.setAttribute('position', join('position'));
  out.setAttribute('uv', join('uv'));
  const c = g.attributes.position.count;
  out.setIndex([...g.index!.array, ...Array.from(under.index!.array, (v) => v + c)]);
  out.computeVertexNormals();
  g.dispose();
  under.dispose();
  return out;
}

/** Joins the shading of corners that share a place, so seams do not show. */
export function smooth(g: THREE.BufferGeometry) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const sum = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const v = sum.get(k) ?? new THREE.Vector3();
    v.x += n.getX(i);
    v.y += n.getY(i);
    v.z += n.getZ(i);
    sum.set(k, v);
  }
  for (let i = 0; i < p.count; i++) {
    const v = sum.get(key(i))!;
    const l = v.length() || 1;
    n.setXYZ(i, v.x / l, v.y / l, v.z / l);
  }
  return g;
}
export const cylinder = (r0: number, r1: number, h: number, n = 24) => new THREE.CylinderGeometry(r0, r1, h, n);
export const lathe = (p: [number, number][], n = 32) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n);
/** A round bar through a list of points. */
export const tube = (p: V3[], r: number, n = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q)), false, 'catmullrom', 0.3), Math.max(8, p.length * 8), r, n);
/** Cloth hanging in folds: w wide, h high, folds along the width. */
export function folds(w: number, h: number, waves: number, deep: number, seed = 0) {
  const nx = waves * 10;
  const g = new THREE.PlaneGeometry(w, h, nx, 10);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y] = [p.getX(i) / w + 0.5, p.getY(i) / h + 0.5];
    const a = x * waves * Math.PI * 2 + seed;
    p.setZ(i, deep * (Math.sin(a) + 0.25 * Math.sin(a * 2.3 + seed)) * (0.75 + 0.35 * (1 - y)));
    p.setX(i, p.getX(i) + deep * 0.35 * Math.cos(a) + (1 - y) * 0.03 * Math.sin(seed + x * 5));
  }
  g.computeVertexNormals();
  return g;
}
