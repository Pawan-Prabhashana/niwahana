/**
 * A tiny neural network engine, just large enough for our floor plan reader.
 * It replaces a 15 MB runtime, which matters on mobile data. Images are stored as height x width x channels.
 * tests/unit/reader.test.ts checks its answers against TensorFlow.
 */
export interface Step {
  op: 'conv' | 'sep' | 'bn' | 'relu' | 'pool' | 'up' | 'concat' | 'add';
  /** Index of the steps this one reads. -1 is the picture. */
  from: number[];
  k?: number;
  stride?: number;
  dilation?: number;
  out?: number;
  relu?: boolean;
  /** Offsets and lengths into the weights. */
  w?: [number, number][];
}
export interface Net {
  size: number;
  steps: Step[];
}
interface Image {
  h: number;
  w: number;
  c: number;
  d: Float32Array;
}

/** Weights are stored as 16 bit floats to halve the download. */
export function halfToFloat(b: Uint16Array): Float32Array {
  const out = new Float32Array(b.length);
  for (let i = 0; i < b.length; i++) {
    const v = b[i];
    const s = v & 0x8000 ? -1 : 1;
    const e = (v >> 10) & 31;
    const f = v & 1023;
    out[i] = e === 0 ? s * f * 2 ** -24 : s * (1 + f / 1024) * 2 ** (e - 15);
  }
  return out;
}

export function run(net: Net, weights: Float32Array, input: Float32Array): Float32Array {
  const memory: Image[] = [];
  const get = (i: number): Image => (i < 0 ? { h: net.size, w: net.size, c: 1, d: input } : memory[i]);
  const last = new Map<number, number>();
  net.steps.forEach((s, i) => s.from.forEach((f) => last.set(f, i)));
  const W = (s: Step, i: number) => weights.subarray(s.w![i][0], s.w![i][0] + s.w![i][1]);
  net.steps.forEach((s, i) => {
    const a = get(s.from[0]);
    let r: Image;
    if (s.op === 'conv') r = s.k === 1 ? point(a, W(s, 0), s.w![1] ? W(s, 1) : null, s.out!) : conv(a, W(s, 0), s.w![1] ? W(s, 1) : null, s.k!, s.stride ?? 1, s.out!);
    else if (s.op === 'sep') r = point(depth(a, W(s, 0), s.k!, s.dilation ?? 1), W(s, 1), s.w![2] ? W(s, 2) : null, s.out!);
    else if (s.op === 'bn') r = scale(a, W(s, 0), W(s, 1));
    else if (s.op === 'relu') r = { ...a, d: a.d };
    else if (s.op === 'pool') r = pool(a);
    else if (s.op === 'up') r = up(a);
    else if (s.op === 'concat') r = concat(s.from.map(get));
    else r = add(a, get(s.from[1]));
    if (s.op === 'relu' || s.relu) {
      // A copy keeps the input intact for any later step that also reads it.
      const d = s.op === 'relu' && (last.get(s.from[0]) ?? 0) > i ? r.d.slice() : r.d;
      for (let j = 0; j < d.length; j++) if (d[j] < 0) d[j] = 0;
      r = { ...r, d };
    }
    memory[i] = r;
    for (const f of s.from) if (f >= 0 && last.get(f) === i) memory[f] = { h: 0, w: 0, c: 0, d: new Float32Array(0) };
  });
  return memory[memory.length - 1].d;
}

function conv(a: Image, w: Float32Array, b: Float32Array | null, k: number, stride: number, out: number): Image {
  const h = Math.ceil(a.h / stride);
  const wd = Math.ceil(a.w / stride);
  const pad = Math.floor(Math.max(0, (h - 1) * stride + k - a.h) / 2);
  const d = new Float32Array(h * wd * out);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < wd; x++) {
      const o = (y * wd + x) * out;
      if (b) for (let c = 0; c < out; c++) d[o + c] = b[c];
      for (let ky = 0; ky < k; ky++) {
        const sy = y * stride + ky - pad;
        if (sy < 0 || sy >= a.h) continue;
        for (let kx = 0; kx < k; kx++) {
          const sx = x * stride + kx - pad;
          if (sx < 0 || sx >= a.w) continue;
          const s = (sy * a.w + sx) * a.c;
          for (let ci = 0; ci < a.c; ci++) {
            const v = a.d[s + ci];
            if (v === 0) continue;
            const q = ((ky * k + kx) * a.c + ci) * out;
            for (let c = 0; c < out; c++) d[o + c] += v * w[q + c];
          }
        }
      }
    }
  return { h, w: wd, c: out, d };
}

function point(a: Image, w: Float32Array, b: Float32Array | null, out: number): Image {
  const n = a.h * a.w;
  const d = new Float32Array(n * out);
  for (let i = 0; i < n; i++) {
    const o = i * out;
    if (b) for (let c = 0; c < out; c++) d[o + c] = b[c];
    for (let ci = 0; ci < a.c; ci++) {
      const v = a.d[i * a.c + ci];
      if (v === 0) continue;
      const q = ci * out;
      for (let c = 0; c < out; c++) d[o + c] += v * w[q + c];
    }
  }
  return { h: a.h, w: a.w, c: out, d };
}

function depth(a: Image, w: Float32Array, k: number, dil: number): Image {
  const d = new Float32Array(a.d.length);
  const pad = ((k - 1) * dil) / 2;
  const { c } = a;
  for (let y = 0; y < a.h; y++)
    for (let ky = 0; ky < k; ky++) {
      const sy = y + ky * dil - pad;
      if (sy < 0 || sy >= a.h) continue;
      for (let x = 0; x < a.w; x++) {
        const o = (y * a.w + x) * c;
        for (let kx = 0; kx < k; kx++) {
          const sx = x + kx * dil - pad;
          if (sx < 0 || sx >= a.w) continue;
          const s = (sy * a.w + sx) * c;
          const q = (ky * k + kx) * c;
          for (let i = 0; i < c; i++) d[o + i] += a.d[s + i] * w[q + i];
        }
      }
    }
  return { ...a, d };
}

function scale(a: Image, m: Float32Array, b: Float32Array): Image {
  const d = new Float32Array(a.d.length);
  for (let i = 0; i < d.length; i += a.c) for (let c = 0; c < a.c; c++) d[i + c] = a.d[i + c] * m[c] + b[c];
  return { ...a, d };
}

function pool(a: Image): Image {
  const h = a.h >> 1;
  const w = a.w >> 1;
  const d = new Float32Array(h * w * a.c).fill(-Infinity);
  for (let y = 0; y < h * 2; y++)
    for (let x = 0; x < w * 2; x++) {
      const o = ((y >> 1) * w + (x >> 1)) * a.c;
      const s = (y * a.w + x) * a.c;
      for (let c = 0; c < a.c; c++) if (a.d[s + c] > d[o + c]) d[o + c] = a.d[s + c];
    }
  return { h, w, c: a.c, d };
}

/** Doubles the size with bilinear blending, measured from pixel centres as TensorFlow does. */
function up(a: Image): Image {
  const h = a.h * 2;
  const w = a.w * 2;
  const d = new Float32Array(h * w * a.c);
  const at = (i: number, n: number): [number, number, number] => {
    const p = Math.max(0, Math.min(n - 1, (i + 0.5) / 2 - 0.5));
    const lo = Math.floor(p);
    return [lo, Math.min(n - 1, lo + 1), p - lo];
  };
  const xs = Array.from({ length: w }, (_, x) => at(x, a.w));
  for (let y = 0; y < h; y++) {
    const [y0, y1, fy] = at(y, a.h);
    for (let x = 0; x < w; x++) {
      const [x0, x1, fx] = xs[x];
      const [p, q, r, s] = [(y0 * a.w + x0) * a.c, (y0 * a.w + x1) * a.c, (y1 * a.w + x0) * a.c, (y1 * a.w + x1) * a.c];
      const o = (y * w + x) * a.c;
      const [wa, wb, wc, wd] = [(1 - fy) * (1 - fx), (1 - fy) * fx, fy * (1 - fx), fy * fx];
      for (let c = 0; c < a.c; c++) d[o + c] = a.d[p + c] * wa + a.d[q + c] * wb + a.d[r + c] * wc + a.d[s + c] * wd;
    }
  }
  return { h, w, c: a.c, d };
}

function concat(list: Image[]): Image {
  const c = list.reduce((s, a) => s + a.c, 0);
  const n = list[0].h * list[0].w;
  const d = new Float32Array(n * c);
  let at = 0;
  for (const a of list) {
    for (let i = 0; i < n; i++) for (let j = 0; j < a.c; j++) d[i * c + at + j] = a.d[i * a.c + j];
    at += a.c;
  }
  return { h: list[0].h, w: list[0].w, c, d };
}

function add(a: Image, b: Image): Image {
  const d = new Float32Array(a.d.length);
  for (let i = 0; i < d.length; i++) d[i] = a.d[i] + b.d[i];
  return { ...a, d };
}
