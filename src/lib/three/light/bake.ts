/**
 * Works out how daylight and lamps bounce around a house.
 *
 * The house is a list of flat, one-sided quads. Each quad gets a grid of small patches. From every patch many rays
 * go out once and remember what they hit: another patch or the sky. After that, a new time of day only needs
 * quick sums, so the sun can move without tracing everything again.
 *
 * The file has no drawing code, so it runs in a worker and in tests.
 */

/** A flat four-sided area that gets one rectangle of the light picture. */
export interface Sheet {
  /** Four corners in scene metres, anticlockwise when seen from the front: x, y, z each. */
  p: number[];
  /** Wanted patch size in metres. */
  size: number;
  /** Sheets that only cast shade and colour, such as furniture, need no place in the picture. */
  hidden?: boolean;
}
export interface BakeQuad {
  p: number[];
  /** How much light the surface gives back, 0 to 1 for red, green and blue. */
  albedo: [number, number, number];
  /** The sheet this quad lies on. Many quads of one wall share a sheet, so the light runs on without seams. */
  sheet: number;
  /** Place of the four corners on the sheet, from 0 to 1. */
  st: number[];
}
export interface Lamp {
  p: [number, number, number];
  color: [number, number, number];
  /** Radius of the shade, which softens the shadows. */
  r: number;
}
export interface Daylight {
  /** Unit vector to the sun. */
  dir: [number, number, number];
  sun: [number, number, number];
  zenith: [number, number, number];
  horizon: [number, number, number];
  /** Light reflected by the land outside. */
  land: [number, number, number];
  lamps: number;
}
export interface Chart {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Packed {
  charts: Chart[];
  width: number;
  height: number;
}

const edge = (p: number[], a: number, b: number) => Math.hypot(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]);

/** Gives every quad its own rectangle in one picture, with a border of one pixel. Patches grow until all of them fit. */
export function pack(quads: Sheet[], width = 1024, maxHeight = 1024): Packed {
  for (let grow = 1; ; grow *= 1.18) {
    const charts: Chart[] = quads.map((q) => {
      const s = q.size * grow;
      const long = Math.max(edge(q.p, 0, 1), edge(q.p, 3, 2));
      const high = Math.max(edge(q.p, 1, 2), edge(q.p, 0, 3));
      return { x: 0, y: 0, w: Math.min(width - 2, Math.max(1, Math.ceil(long / s))), h: Math.max(1, Math.ceil(high / s)) };
    });
    const order = charts.map((_, i) => i).filter((i) => !quads[i].hidden).sort((a, b) => charts[b].h - charts[a].h);
    let [x, y, row] = [0, 0, 0];
    for (const i of order) {
      const c = charts[i];
      if (x + c.w + 2 > width) [x, y, row] = [0, y + row, 0];
      c.x = x + 1;
      c.y = y + 1;
      x += c.w + 2;
      row = Math.max(row, c.h + 2);
    }
    const height = y + row;
    if (height <= maxHeight || grow > 40) return { charts, width, height: Math.max(4, height) };
  }
}

/** Finds the nearest surface along a ray, using a tree of boxes. */
class Tree {
  private box: Float32Array;
  private kids: Int32Array;
  private order: Int32Array;
  private t: Float32Array;
  /** What the last ray hit. */
  tri = -1;
  far = 0;
  u = 0;
  v = 0;
  constructor(tris: Float32Array) {
    const n = tris.length / 9;
    this.t = tris;
    this.order = Int32Array.from({ length: n }, (_, i) => i);
    this.box = new Float32Array(Math.max(1, 2 * n) * 6);
    this.kids = new Int32Array(Math.max(1, 2 * n) * 2);
    const mid = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) mid[i * 3 + k] = (Math.min(tris[i * 9 + k], tris[i * 9 + 3 + k], tris[i * 9 + 6 + k]) + Math.max(tris[i * 9 + k], tris[i * 9 + 3 + k], tris[i * 9 + 6 + k])) / 2;
    let used = 1;
    const work: [number, number, number][] = [[0, 0, n]];
    while (work.length) {
      const [node, from, to] = work.pop()!;
      const b = node * 6;
      for (let k = 0; k < 3; k++) {
        let [lo, hi] = [Infinity, -Infinity];
        for (let i = from; i < to; i++) for (let c = 0; c < 3; c++) {
          const q = tris[this.order[i] * 9 + c * 3 + k];
          if (q < lo) lo = q;
          if (q > hi) hi = q;
        }
        this.box[b + k] = lo - 1e-5;
        this.box[b + 3 + k] = hi + 1e-5;
      }
      if (to - from <= 3) {
        this.kids[node * 2] = -1 - from;
        this.kids[node * 2 + 1] = to;
        continue;
      }
      // Try twelve cuts along each axis and keep the one that is cheapest for a passing ray.
      const part = this.order.subarray(from, to);
      let best = Infinity;
      let axis = -1;
      let half = 0;
      for (let k = 0; k < 3; k++) {
        let [l, h] = [Infinity, -Infinity];
        for (const i of part) {
          const q = mid[i * 3 + k];
          if (q < l) l = q;
          if (q > h) h = q;
        }
        if (h - l < 1e-6) continue;
        const B = 12;
        const num = new Int32Array(B);
        const lo = new Float64Array(B * 3).fill(Infinity);
        const hi = new Float64Array(B * 3).fill(-Infinity);
        for (const i of part) {
          const q = Math.min(B - 1, Math.floor(((mid[i * 3 + k] - l) / (h - l)) * B));
          num[q]++;
          for (let c = 0; c < 9; c++) {
            const v = tris[i * 9 + c];
            const o = q * 3 + (c % 3);
            if (v < lo[o]) lo[o] = v;
            if (v > hi[o]) hi[o] = v;
          }
        }
        const cost = new Float64Array(B);
        for (const way of [0, 1]) {
          const [a, b] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
          let n = 0;
          for (let j = 0; j < B - 1; j++) {
            const q = way ? B - 1 - j : j;
            n += num[q];
            for (let c = 0; c < 3; c++) {
              a[c] = Math.min(a[c], lo[q * 3 + c]);
              b[c] = Math.max(b[c], hi[q * 3 + c]);
            }
            const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            cost[way ? q - 1 : q] += n ? n * (x * y + y * z + z * x) : 0;
          }
        }
        for (let q = 0; q < B - 1; q++) if (cost[q] < best) [best, axis, half] = [cost[q], k, l + ((q + 1) / B) * (h - l)];
      }
      let cut = 0;
      if (axis >= 0) for (let i = 0; i < part.length; i++) if (mid[part[i] * 3 + axis] < half) {
        const s = part[i];
        part[i] = part[cut];
        part[cut++] = s;
      }
      if (!cut || cut === part.length) cut = part.length >> 1;
      const kid = used;
      used += 2;
      this.kids[node * 2] = kid;
      this.kids[node * 2 + 1] = kid + 1;
      work.push([kid, from, from + cut], [kid + 1, from + cut, to]);
    }
  }
  private stack = new Int32Array(96);
  private when = new Float32Array(96);
  /** True when something lies closer than `max`. With `any`, the first thing found is enough. */
  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, any: boolean): boolean {
    const { box, kids, order, t, stack, when } = this;
    const [ix, iy, iz] = [1 / dx, 1 / dy, 1 / dz];
    this.tri = -1;
    this.far = max;
    // Distance at which the ray enters a box, or -1 when it misses.
    const enter = (b: number) => {
      const ax = (box[b] - ox) * ix, bx = (box[b + 3] - ox) * ix;
      const ay = (box[b + 1] - oy) * iy, by = (box[b + 4] - oy) * iy;
      const az = (box[b + 2] - oz) * iz, bz = (box[b + 5] - oz) * iz;
      let near = ax < bx ? ax : bx;
      let out = ax < bx ? bx : ax;
      const ny = ay < by ? ay : by, fy = ay < by ? by : ay;
      const nz = az < bz ? az : bz, fz = az < bz ? bz : az;
      if (ny > near) near = ny;
      if (nz > near) near = nz;
      if (fy < out) out = fy;
      if (fz < out) out = fz;
      if (near < 0) near = 0;
      return near <= out && near < this.far ? near : -1;
    };
    let top = 0;
    if (enter(0) < 0) return false;
    stack[top] = 0;
    when[top++] = 0;
    while (top) {
      const node = stack[--top];
      if (when[top] >= this.far) continue;
      const first = kids[node * 2];
      if (first >= 0) {
        const second = kids[node * 2 + 1];
        const [a, b] = [enter(first * 6), enter(second * 6)];
        // The nearer half goes on top, so distant ones are often skipped.
        if (a >= 0 && b >= 0) {
          const swap = a < b;
          stack[top] = swap ? second : first;
          when[top++] = swap ? b : a;
          stack[top] = swap ? first : second;
          when[top++] = swap ? a : b;
        } else if (a >= 0) (stack[top] = first), (when[top++] = a);
        else if (b >= 0) (stack[top] = second), (when[top++] = b);
        continue;
      }
      for (let i = -1 - first; i < kids[node * 2 + 1]; i++) {
        const k = order[i] * 9;
        const e1x = t[k + 3] - t[k], e1y = t[k + 4] - t[k + 1], e1z = t[k + 5] - t[k + 2];
        const e2x = t[k + 6] - t[k], e2y = t[k + 7] - t[k + 1], e2z = t[k + 8] - t[k + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-12 && det < 1e-12) continue;
        const inv = 1 / det;
        const sx = ox - t[k], sy = oy - t[k + 1], sz = oz - t[k + 2];
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < -1e-6 || u > 1.000001) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < -1e-6 || u + v > 1.000001) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (d < 1e-4 || d >= this.far) continue;
        this.far = d;
        this.tri = order[i];
        this.u = u;
        this.v = v;
        if (any) return true;
      }
    }
    return this.tri >= 0;
  }
}

/** The sky and the land around, cut into cells by height and compass direction. */
const UP = 64;
const ROUND = 96;
const cellOf = (x: number, y: number, z: number) => {
  const a = Math.min(ROUND - 1, Math.floor((Math.atan2(z, x) / (2 * Math.PI) + 0.5) * ROUND));
  return Math.min(UP - 1, Math.floor((y * 0.5 + 0.5) * UP)) * ROUND + a;
};
/** Brightness of the sky in one direction. The page draws its sky with the same rule. */
export function skyAt(l: Daylight, x: number, y: number, z: number, out: number[]) {
  if (y < 0) {
    for (let k = 0; k < 3; k++) out[k] = l.land[k];
    return;
  }
  const h = Math.pow(1 - y, 2.6);
  const near = Math.max(0, x * l.dir[0] + y * l.dir[1] + z * l.dir[2]);
  const glow = 0.32 * Math.pow(near, 5);
  for (let k = 0; k < 3; k++) out[k] = (l.zenith[k] + (l.horizon[k] - l.zenith[k]) * h) * (1 + glow);
}

/** Even spread of points in a square that stays even when more are added. */
const R1 = 0.7548776662466927;
const R2 = 0.5698402909980532;
const chance = (i: number, k: number) => {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** Light arriving at a point from six sides (+x -x +y -y +z -z), three colours each. */
export const SIDES = 18;
export class Baker {
  /** Patches of quad q start at first[q]. */
  readonly first: Int32Array;
  readonly count: number;
  private pos: Float32Array;
  private nor: Float32Array;
  private quadOf: Int32Array;
  private tree: Tree;
  private hits: Int32Array;
  /** The quad that covers each patch, or -1 where the sheet has a hole. */
  private cover: Int32Array;
  private bad: Uint8Array;
  private rays = 0;
  private probeHits: Int32Array;
  private probeDirs: Float64Array;
  private probeBad: Uint8Array;
  private lit: { patch: number[]; lamp: number[]; amount: number[] } = { patch: [], lamp: [], amount: [] };
  private probeLit: { probe: number[]; lamp: number[]; amount: number[] } = { probe: [], lamp: [], amount: [] };

  constructor(private sheets: Sheet[], private quads: BakeQuad[], private packed: Packed, private probes: Float32Array, private lamps: Lamp[], private maxRays = 96) {
    const n = sheets.length;
    this.first = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) this.first[i + 1] = this.first[i] + packed.charts[i].w * packed.charts[i].h;
    this.count = this.first[n];
    this.pos = new Float32Array(this.count * 3);
    this.nor = new Float32Array(n * 3);
    this.quadOf = new Int32Array(this.count);
    this.bad = new Uint8Array(this.count);
    this.cover = new Int32Array(this.count).fill(-1);
    this.hits = new Int32Array(this.count * maxRays);
    sheets.forEach(({ p }, i) => {
      const [ux, uy, uz, vx, vy, vz] = [p[3] - p[0], p[4] - p[1], p[5] - p[2], p[9] - p[0], p[10] - p[1], p[11] - p[2]];
      let [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(nx, ny, nz) || 1;
      [nx, ny, nz] = [nx / l, ny / l, nz / l];
      this.nor.set([nx, ny, nz], i * 3);
      const { w, h } = packed.charts[i];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const [s, t] = [(x + 0.5) / w, (y + 0.5) / h];
        const k = this.first[i] + y * w + x;
        this.quadOf[k] = i;
        for (let c = 0; c < 3; c++) this.pos[k * 3 + c] = (p[c] * (1 - s) + p[3 + c] * s) * (1 - t) + (p[9 + c] * (1 - s) + p[6 + c] * s) * t + this.nor[i * 3 + c] * 0.004;
      }
    });
    const tris = new Float32Array(quads.length * 18);
    quads.forEach(({ p, st, sheet }, i) => {
      tris.set([...p.slice(0, 9), ...p.slice(0, 3), ...p.slice(6, 12)], i * 18);
      // Mark the patches whose middle lies on this quad.
      const { w, h } = packed.charts[sheet];
      const [xs, ys] = [[0, 2, 4, 6].map((k) => st[k] * w), [1, 3, 5, 7].map((k) => st[k] * h)];
      for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(h, Math.ceil(Math.max(...ys))); y++)
        for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < Math.min(w, Math.ceil(Math.max(...xs))); x++) {
          let [plus, minus] = [0, 0];
          for (let k = 0; k < 4; k++) {
            const q = (k + 1) % 4;
            const side = (xs[q] - xs[k]) * (y + 0.5 - ys[k]) - (ys[q] - ys[k]) * (x + 0.5 - xs[k]);
            if (side > 1e-6) plus++;
            if (side < -1e-6) minus++;
          }
          if (!plus || !minus) this.cover[this.first[sheet] + y * w + x] = i;
        }
    });
    this.tree = new Tree(tris);
    const m = probes.length / 3;
    const N = 128;
    this.probeHits = new Int32Array(m * N);
    this.probeBad = new Uint8Array(m);
    this.probeDirs = new Float64Array(N * 3);
    for (let k = 0; k < N; k++) {
      const y = 1 - (2 * (k + 0.5)) / N;
      const r = Math.sqrt(1 - y * y);
      const a = k * 2.399963229728653;
      this.probeDirs.set([Math.cos(a) * r, y, Math.sin(a) * r], k * 3);
    }
  }

  /** The patch a ray landed on, the sky cell it escaped to, or the inside of a solid. */
  private land(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number {
    const t = this.tree;
    if (!t.cast(ox, oy, oz, dx, dy, dz, 400, false)) return -2 - cellOf(dx, dy, dz);
    const q = this.quads[t.tri >> 1];
    const at = q.sheet;
    if (this.nor[at * 3] * dx + this.nor[at * 3 + 1] * dy + this.nor[at * 3 + 2] * dz > 0) return -1;
    const [b, c] = t.tri & 1 ? [2, 3] : [1, 2];
    const m = q.st;
    const s = m[0] + (m[b * 2] - m[0]) * t.u + (m[c * 2] - m[0]) * t.v;
    const v = m[1] + (m[b * 2 + 1] - m[1]) * t.u + (m[c * 2 + 1] - m[1]) * t.v;
    const { w, h } = this.packed.charts[at];
    return this.first[at] + Math.min(h - 1, Math.max(0, Math.floor(v * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(s * w)));
  }

  /** Sends more rays from every patch. Call it again for a finer result. */
  trace(until: number) {
    const to = Math.min(this.maxRays, until);
    const { pos, nor, quadOf, hits, maxRays } = this;
    for (let i = 0; i < this.count; i++) {
      if (this.cover[i] < 0) continue;
      const q = quadOf[i] * 3;
      const [nx, ny, nz] = [nor[q], nor[q + 1], nor[q + 2]];
      const [tx, ty, tz] = Math.abs(ny) < 0.9 ? unit(nz, 0, -nx) : unit(0, -nz, ny);
      const [bx, by, bz] = [ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx];
      const [ja, jb] = [chance(i, 1), chance(i, 2)];
      for (let k = this.rays; k < to; k++) {
        const r2 = (k * R1 + ja) % 1;
        const a = ((k * R2 + jb) % 1) * 2 * Math.PI;
        const r = Math.sqrt(r2);
        const [c, s, z] = [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - r2)];
        hits[i * maxRays + k] = this.land(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], tx * c + bx * s + nx * z, ty * c + by * s + ny * z, tz * c + bz * s + nz * z);
      }
    }
    if (!this.rays) this.traceOnce();
    this.rays = to;
    for (let i = 0; i < this.count; i++) {
      let inside = 0;
      for (let k = 0; k < to; k++) if (hits[i * maxRays + k] === -1) inside++;
      this.bad[i] = this.cover[i] < 0 || inside > to * 0.35 ? 1 : 0;
    }
  }

  private traceOnce() {
    const N = this.probeDirs.length / 3;
    const D = this.probeDirs;
    const P = this.probes;
    for (let i = 0; i < P.length / 3; i++) {
      let inside = 0;
      for (let k = 0; k < N; k++) {
        const h = this.land(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], D[k * 3], D[k * 3 + 1], D[k * 3 + 2]);
        this.probeHits[i * N + k] = h;
        if (h === -1) inside++;
      }
      this.probeBad[i] = inside > N * 0.2 ? 1 : 0;
    }
    // Lamps are small and close, so rays to them are aimed instead of left to chance.
    const seen = (x: number, y: number, z: number, l: Lamp, tries: number, salt: number) => {
      let open = 0;
      for (let k = 0; k < tries; k++) {
        const [a, c] = [chance(salt, k + 3) * 2 * Math.PI, chance(salt, k + 40) * 2 - 1];
        const r = Math.sqrt(1 - c * c) * l.r;
        const [dx, dy, dz] = [l.p[0] + Math.cos(a) * r - x, l.p[1] + c * l.r - y, l.p[2] + Math.sin(a) * r - z];
        const d = Math.hypot(dx, dy, dz);
        if (!this.tree.cast(x, y, z, dx / d, dy / d, dz / d, d - 0.02, true)) open++;
      }
      return open / tries;
    };
    this.lamps.forEach((l, j) => {
      for (let i = 0; i < this.count; i++) {
        if (this.cover[i] < 0) continue;
        const q = this.quadOf[i] * 3;
        const [dx, dy, dz] = [l.p[0] - this.pos[i * 3], l.p[1] - this.pos[i * 3 + 1], l.p[2] - this.pos[i * 3 + 2]];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 64) continue;
        const d = Math.sqrt(d2);
        const cos = (dx * this.nor[q] + dy * this.nor[q + 1] + dz * this.nor[q + 2]) / d;
        if (cos <= 0) continue;
        const v = seen(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2], l, 6, i);
        if (v) (this.lit.patch.push(i), this.lit.lamp.push(j), this.lit.amount.push((v * cos) / Math.max(0.05, d2)));
      }
      for (let i = 0; i < P.length / 3; i++) {
        const d2 = (l.p[0] - P[i * 3]) ** 2 + (l.p[1] - P[i * 3 + 1]) ** 2 + (l.p[2] - P[i * 3 + 2]) ** 2;
        if (d2 > 64 || d2 < 0.01) continue;
        const v = seen(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], l, 4, i + 7000);
        if (v) (this.probeLit.probe.push(i), this.probeLit.lamp.push(j), this.probeLit.amount.push(v / Math.max(0.12, d2)));
      }
    });
  }

  /** Light on every patch and probe for one time of day. The sun's own beams are left out, because the page draws them live. */
  gather(l: Daylight, bounces = 4): { light: Float32Array; sh: Float32Array; bad: Uint8Array } {
    const { count: n, quadOf, nor, pos, hits, maxRays, rays } = this;
    const sky = new Float32Array(UP * ROUND * 3);
    const c = [0, 0, 0];
    for (let u = 0; u < UP; u++) for (let r = 0; r < ROUND; r++) {
      const y = ((u + 0.5) / UP) * 2 - 1;
      const a = ((r + 0.5) / ROUND - 0.5) * 2 * Math.PI;
      const f = Math.sqrt(1 - y * y);
      skyAt(l, Math.cos(a) * f, y, Math.sin(a) * f, c);
      sky.set(c, (u * ROUND + r) * 3);
    }
    // Direct sun and lamps on every patch.
    const sun = new Float32Array(n);
    if (l.dir[1] > 0.01 && l.sun[0] > 0) for (let i = 0; i < n; i++) {
      if (this.cover[i] < 0) continue;
      const q = quadOf[i] * 3;
      const cos = nor[q] * l.dir[0] + nor[q + 1] * l.dir[1] + nor[q + 2] * l.dir[2];
      if (cos > 0 && !this.tree.cast(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], l.dir[0], l.dir[1], l.dir[2], 400, true)) sun[i] = cos;
    }
    const lamp = new Float32Array(n * 3);
    if (l.lamps > 0) this.lit.patch.forEach((i, k) => {
      const q = this.lamps[this.lit.lamp[k]].color;
      for (let j = 0; j < 3; j++) lamp[i * 3 + j] += q[j] * this.lit.amount[k] * l.lamps;
    });
    const back = new Float32Array(n * 3);
    let light = new Float32Array(n * 3);
    for (let b = 0; b < bounces; b++) {
      for (let i = 0; i < n; i++) {
        if (this.bad[i]) continue;
        const al = this.quads[this.cover[i]].albedo;
        for (let j = 0; j < 3; j++) back[i * 3 + j] = (al[j] / Math.PI) * (sun[i] * l.sun[j] + lamp[i * 3 + j] + light[i * 3 + j]);
      }
      const next = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        if (this.cover[i] < 0) continue;
        let [r, g, d] = [0, 0, 0];
        let seen = 0;
        for (let k = 0; k < rays; k++) {
          const h = hits[i * maxRays + k];
          if (h === -1) continue;
          seen++;
          const from = h >= 0 ? back : sky;
          const o = (h >= 0 ? h : -2 - h) * 3;
          r += from[o];
          g += from[o + 1];
          d += from[o + 2];
        }
        const f = Math.PI / Math.max(1, seen);
        next[i * 3] = r * f;
        next[i * 3 + 1] = g * f;
        next[i * 3 + 2] = d * f;
      }
      light = next;
    }
    // Probes see the same patches and sky.
    const N = this.probeDirs.length / 3;
    const m = this.probes.length / 3;
    const sh = new Float32Array(m * SIDES);
    const add = (i: number, x: number, y: number, z: number, c: ArrayLike<number>, o: number, f: number) => {
      const at = i * SIDES;
      for (const [v, q] of [[x, 0], [y, 6], [z, 12]] as const) {
        const side = at + q + (v > 0 ? 0 : 3);
        const w = Math.abs(v) * f;
        for (let j = 0; j < 3; j++) sh[side + j] += c[o + j] * w;
      }
    };
    for (let k = 0; k < N; k++) for (let i = 0; i < m; i++) {
      const h = this.probeHits[i * N + k];
      if (h === -1) continue;
      add(i, this.probeDirs[k * 3], this.probeDirs[k * 3 + 1], this.probeDirs[k * 3 + 2], h >= 0 ? back : sky, (h >= 0 ? h : -2 - h) * 3, (4 * Math.PI) / N);
    }
    if (l.lamps > 0) this.probeLit.probe.forEach((i, k) => {
      const q = this.lamps[this.probeLit.lamp[k]];
      const [dx, dy, dz] = [q.p[0] - this.probes[i * 3], q.p[1] - this.probes[i * 3 + 1], q.p[2] - this.probes[i * 3 + 2]];
      const d = Math.hypot(dx, dy, dz);
      add(i, dx / d, dy / d, dz / d, q.color, 0, this.probeLit.amount[k] * l.lamps);
    });
    for (let i = 0; i < n * 3; i++) light[i] += lamp[i];
    return { light, sh, bad: this.probeBad };
  }

  /** Smooths the grain and lays all patches out in one picture, four numbers per pixel. */
  picture(light: Float32Array, soften = 3): Float32Array {
    const { width, height, charts } = this.packed;
    const out = new Float32Array(width * height * 4);
    this.sheets.forEach((q, i) => {
      if (q.hidden) return;
      const { x: X, y: Y, w, h } = charts[i];
      const at = this.first[i];
      let a = new Float32Array(w * h * 4);
      for (let k = 0; k < w * h; k++) {
        const ok = this.bad[at + k] ? 0 : 1;
        for (let j = 0; j < 3; j++) a[k * 4 + j] = light[(at + k) * 3 + j] * ok;
        a[k * 4 + 3] = ok;
      }
      const blur = (keep: boolean) => {
        const b = new Float32Array(a.length);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const o = (y * w + x) * 4;
          if (keep && a[o + 3] > 0) {
            for (let j = 0; j < 4; j++) b[o + j] = a[o + j];
            continue;
          }
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const [u, v] = [x + dx, y + dy];
            if (u < 0 || v < 0 || u >= w || v >= h) continue;
            const f = (dx ? 1 : 2) * (dy ? 1 : 2);
            const p = (v * w + u) * 4;
            for (let j = 0; j < 4; j++) b[o + j] += a[p + j] * f;
          }
          if (b[o + 3] > 0) {
            const f = 1 / b[o + 3];
            for (let j = 0; j < 4; j++) b[o + j] *= f;
          }
        }
        a = b;
      };
      for (let k = 0; k < soften; k++) blur(false);
      // Patches buried in another wall borrow the light of their neighbours.
      for (let k = 0; k < 6 && a.some((v, j) => j % 4 === 3 && !v); k++) blur(true);
      for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
        const o = (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4;
        const t = ((Y + y) * width + X + x) * 4;
        for (let j = 0; j < 3; j++) out[t + j] = a[o + j];
        out[t + 3] = 1;
      }
    });
    return out;
  }
}

const unit = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

/** Light falling on a surface that faces n, from one probe. */
export function shine(sh: Float32Array, at: number, x: number, y: number, z: number, out: Float32Array | number[]) {
  const o = at * SIDES;
  const [a, b, c] = [o + (x > 0 ? 0 : 3), o + (y > 0 ? 6 : 9), o + (z > 0 ? 12 : 15)];
  for (let j = 0; j < 3; j++) out[j] = x * x * sh[a + j] + y * y * sh[b + j] + z * z * sh[c + j];
}
