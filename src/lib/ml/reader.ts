import type { RoomKind } from '../house/types';

/**
 * Finds rooms in a picture of a floor plan, on the family's own device.
 * The network was trained on drawings made from ResPlan homes. Training code and results: ml/reader.
 */
export const SIZE = 192;
const KIND: (RoomKind | null)[] = [null, null, null, null, 'living', 'bedroom', 'bathroom', 'kitchen', 'veranda'];

/** A room in picture units, from 0 to 1 across the longer side. */
export interface FoundRoom {
  kind: RoomKind;
  x: number;
  y: number;
  w: number;
  d: number;
  /** Average confidence of the network in this room's type. */
  sure: number;
}

let worker: Worker | null = null;
let job = 0;
const waiting = new Map<number, { ok: (v: Float32Array) => void; no: (e: Error) => void }>();

function infer(input: Float32Array): Promise<Float32Array> {
  if (!worker) {
    worker = new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; out?: Float32Array; error?: boolean }>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.out) w?.ok(e.data.out);
      else w?.no(new Error('model'));
    };
    worker.onerror = () => {
      waiting.forEach((w) => w.no(new Error('model')));
      waiting.clear();
      worker = null;
    };
  }
  return new Promise((ok, no) => {
    waiting.set(++job, { ok, no });
    worker!.postMessage({ id: job, input });
  });
}

/** Every picture is made equally bright before reading. The same step is in ml/reader/train.py. */
export function normalise(grey: Float32Array): Float32Array {
  let mean = 0;
  for (const v of grey) mean += v / grey.length;
  let sd = 0;
  for (const v of grey) sd += (v - mean) ** 2 / grey.length;
  sd = Math.sqrt(sd) + 1e-3;
  return grey.map((v) => (v - mean) / sd);
}

/** Part of the square picture, in picture units. */
interface View {
  x: number;
  y: number;
  size: number;
}

/** Puts the picture in the middle of a square, on paper of its own colour, in shades of grey. A view looks closer at one part. */
function toSquare(source: CanvasImageSource, width: number, height: number, turns: number, view: View = { x: 0, y: 0, size: 1 }): Float32Array {
  // Draw it four times larger first, then average blocks of 4 x 4, so thin walls survive in every browser.
  const F = 4;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE * F;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingQuality = 'high';
  const k = SIZE / Math.max(width, height);
  c.scale(F / view.size, F / view.size);
  c.translate(SIZE / 2 - view.x * SIZE, SIZE / 2 - view.y * SIZE);
  c.rotate((turns * Math.PI) / 2);
  c.drawImage(source, (-width * k) / 2, (-height * k) / 2, width * k, height * k);
  const { data } = c.getImageData(0, 0, SIZE * F, SIZE * F);
  const grey = new Float32Array(SIZE * SIZE);
  const light: number[] = [];
  for (let i = 0; i < grey.length; i++) {
    let sum = 0;
    let seen = 0;
    for (let q = 0; q < F * F; q++) {
      const j = ((Math.floor(i / SIZE) * F + Math.floor(q / F)) * SIZE * F + (i % SIZE) * F + (q % F)) * 4;
      if (data[j + 3] < 128) continue;
      sum += 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
      seen++;
    }
    grey[i] = seen > (F * F) / 2 ? sum / seen : NaN;
    if (!Number.isNaN(grey[i])) light.push(grey[i]);
  }
  light.sort((a, b) => a - b);
  const paper = light[Math.floor(light.length * 0.7)] ?? 255;
  for (let i = 0; i < grey.length; i++) if (Number.isNaN(grey[i])) grey[i] = paper;
  return grey;
}

/** Reads a picture. If the house is small on the page, it looks a second time from closer. */
export async function readPlan(source: CanvasImageSource, width: number, height: number, turns = 0): Promise<FoundRoom[]> {
  const look = async (v?: View) => findRooms(await infer(normalise(toSquare(source, width, height, turns, v))));
  const first = await look();
  const { x0, y0, x1, y1 } = first.house;
  const size = Math.max(x1 - x0, y1 - y0) * 1.16;
  if (!first.rooms.length || size > 0.88 || size < 0.12) return first.rooms;
  const view = { x: (x0 + x1 - size) / 2, y: (y0 + y1 - size) / 2, size };
  const second = await look(view);
  if (!second.rooms.length) return first.rooms;
  return second.rooms.map((r) => ({ ...r, x: view.x + r.x * size, y: view.y + r.y * size, w: r.w * size, d: r.d * size }));
}

/** The rectangle that covers a group of pixels best: as much of the group and as little else as possible. */
function bestBox(px: number[]): { x0: number; x1: number; y0: number; y1: number; inside: number } {
  let [x0, x1, y0, y1] = [SIZE, 0, SIZE, 0];
  for (const p of px) {
    const [x, y] = [p % SIZE, Math.floor(p / SIZE)];
    if (x < x0) x0 = x;
    if (x >= x1) x1 = x + 1;
    if (y < y0) y0 = y;
    if (y >= y1) y1 = y + 1;
  }
  const [w, h] = [x1 - x0, y1 - y0];
  const sum = new Int32Array((w + 1) * (h + 1));
  for (const p of px) sum[(Math.floor(p / SIZE) - y0 + 1) * (w + 1) + (p % SIZE) - x0 + 1] = 1;
  for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) sum[y * (w + 1) + x] += sum[(y - 1) * (w + 1) + x] + sum[y * (w + 1) + x - 1] - sum[(y - 1) * (w + 1) + x - 1];
  const inside = (a: number, b: number, c: number, d: number) => sum[d * (w + 1) + b] - sum[c * (w + 1) + b] - sum[d * (w + 1) + a] + sum[c * (w + 1) + a];
  let best = { x0: 0, x1: w, y0: 0, y1: h, score: 0, inside: 0 };
  const step = Math.max(1, Math.floor(Math.max(w, h) / 24));
  const look = (as: number[], bs: number[], cs: number[], ds: number[]) => {
    for (const a of as) for (const b of bs) if (b > a) for (const c of cs) for (const d of ds) if (d > c) {
      const n = inside(a, b, c, d);
      const score = n / (px.length + (b - a) * (d - c) - n);
      if (score > best.score) best = { x0: a, x1: b, y0: c, y1: d, score, inside: n };
    }
  };
  const every = (m: number) => [...new Set([...Array.from({ length: Math.ceil(m / step) }, (_, i) => i * step), m])];
  look(every(w), every(w), every(h), every(h));
  const near = (v: number, m: number) => Array.from({ length: 2 * step + 1 }, (_, i) => v - step + i).filter((q) => q >= 0 && q <= m);
  if (step > 1) look(near(best.x0, w), near(best.x1, w), near(best.y0, h), near(best.y1, h));
  return { x0: x0 + best.x0, x1: x0 + best.x1, y0: y0 + best.y0, y1: y0 + best.y1, inside: best.inside };
}

/** Turns the network's answer for every pixel into tidy rectangles that share walls. The limits were chosen on homes kept apart from the final test. */
export function findRooms(logits: Float32Array): { rooms: FoundRoom[]; labels: Uint8Array; house: { x0: number; y0: number; x1: number; y1: number } } {
  const n = SIZE * SIZE;
  const C = KIND.length;
  const labels = new Uint8Array(n);
  const chance = new Float32Array(n * C);
  for (let i = 0; i < n; i++) {
    let best = 0;
    let sum = 0;
    for (let c = 1; c < C; c++) if (logits[i * C + c] > logits[i * C + best]) best = c;
    for (let c = 0; c < C; c++) sum += chance[i * C + c] = Math.exp(logits[i * C + c] - logits[i * C + best]);
    for (let c = 0; c < C; c++) chance[i * C + c] /= sum;
    labels[i] = best;
  }
  /** Groups touching pixels that pass a test. */
  const groups = (from: number[], same: (a: number, b: number) => boolean): number[][] => {
    const inside = new Uint8Array(n);
    for (const i of from) inside[i] = 1;
    const out: number[][] = [];
    for (const i of from) {
      if (inside[i] !== 1) continue;
      const px = [i];
      inside[i] = 2;
      for (let q = 0; q < px.length; q++) {
        const j = px[q];
        const x = j % SIZE;
        for (const k of [x > 0 ? j - 1 : -1, x < SIZE - 1 ? j + 1 : -1, j - SIZE, j + SIZE])
          if (k >= 0 && k < n && inside[k] === 1 && same(j, k)) {
            inside[k] = 2;
            px.push(k);
          }
      }
      out.push(px);
    }
    return out;
  };
  // Only the largest drawing on the page is the house. The rest is the edge of the paper, a title or a shadow.
  const main = groups([...Array(n).keys()].filter((i) => labels[i] > 0), () => true).sort((a, b) => b.length - a.length)[0] ?? [];
  const house = main.length;
  const outline = { x0: SIZE, y0: SIZE, x1: 0, y1: 0 };
  for (const i of main) {
    outline.x0 = Math.min(outline.x0, i % SIZE);
    outline.x1 = Math.max(outline.x1, (i % SIZE) + 1);
    outline.y0 = Math.min(outline.y0, Math.floor(i / SIZE));
    outline.y1 = Math.max(outline.y1, Math.floor(i / SIZE) + 1);
  }
  const vote = (px: number[]) => {
    const sum = new Float32Array(C);
    for (const i of px) for (let c = 4; c < C; c++) sum[c] += chance[i * C + c];
    let best = 4;
    for (let c = 5; c < C; c++) if (sum[c] > sum[best]) best = c;
    let next = best === 4 ? 5 : 4;
    for (let c = 4; c < C; c++) if (c !== best && sum[c] > sum[next]) next = c;
    return { best, next, sure: sum[best] / px.length };
  };
  const big = Math.max(24, house * 0.012);
  const blobs: { kind: RoomKind; next: RoomKind; px: number[]; sure: number }[] = [];
  const spaces = groups(main.filter((i) => labels[i] >= 4), () => true);
  for (const space of spaces) {
    if (space.length < big) continue;
    // Everything between the same walls is one room, unless a clear second room shares the space, such as an open kitchen.
    const whole = vote(space);
    const parts = groups(space, (a, b) => labels[a] === labels[b]).filter((q) => q.length > Math.max(big, space.length * 0.05)).map((q) => ({ px: q, ...vote(q) }));
    // Living rooms and verandas are often open to another room. A bedroom and a kitchen inside one plain rectangle are not.
    const box = bestBox(space);
    const plain = box.inside > 0.88 * (box.x1 - box.x0) * (box.y1 - box.y0) && box.inside > 0.88 * space.length;
    const open = (c: number) => KIND[c] === 'living' || KIND[c] === 'veranda';
    const clear = parts.filter((q) => q.best !== whole.best && q.sure > 0.8 && (!plain || open(q.best) || open(whole.best)));
    if (!clear.length) blobs.push({ kind: KIND[whole.best]!, next: KIND[whole.next]!, px: space, sure: whole.sure });
    else {
      const taken = new Set(clear.flatMap((q) => q.px));
      const rest = space.filter((i) => !taken.has(i));
      if (rest.length > big) blobs.push({ kind: KIND[whole.best]!, next: KIND[whole.next]!, px: rest, sure: vote(rest).sure });
      for (const q of clear) blobs.push({ kind: KIND[q.best]!, next: KIND[q.next]!, px: q.px, sure: q.sure });
    }
  }
  // A home rarely has two kitchens. Keep the surest one, and give an unsure second one its next best type.
  const kitchens = blobs.filter((b) => b.kind === 'kitchen').sort((a, b) => b.sure - a.sure).slice(1);
  for (const b of kitchens) if (b.sure < 0.75) [b.kind, b.sure] = [b.next, 1 - b.sure];
  type Box = { kind: RoomKind; x0: number; x1: number; y0: number; y1: number; sure: number; size: number };
  let boxes: Box[] = blobs.flatMap((b) => {
    const first = bestBox(b.px);
    const out: Box[] = [{ kind: b.kind, ...first, sure: b.sure, size: b.px.length }];
    // An L-shaped living room becomes two rectangles. The second is usually where the dining table stands.
    if (b.kind === 'living') {
      const rest = b.px.filter((p) => p % SIZE < first.x0 - 1 || p % SIZE > first.x1 || p / SIZE < first.y0 - 1 || p / SIZE > first.y1 + 1);
      const side = groups(rest, () => true).sort((p, q) => q.length - p.length)[0];
      if (side && side.length > Math.max(0.03 * house, first.inside * 0.25)) {
        const second = bestBox(side);
        const thin = Math.min(second.x1 - second.x0, second.y1 - second.y0);
        if (thin > Math.sqrt(house) * 0.16 && second.inside > 0.7 * (second.x1 - second.x0) * (second.y1 - second.y0)) out.push({ kind: 'dining', ...second, sure: b.sure, size: side.length });
      }
    }
    return out;
  });
  boxes = boxes.filter((b) => b.x1 - b.x0 >= 5 && b.y1 - b.y0 >= 5 && b.sure >= (b.kind === 'veranda' ? 0.75 : 0)).sort((a, b) => b.size - a.size).slice(0, 16);
  // The space between two neighbours is a wall. Move both edges to the middle of it, and line up edges that nearly match.
  const join = (lo: 'x0' | 'y0', hi: 'x1' | 'y1', from: 'x0' | 'y0', to: 'x1' | 'y1') => {
    const edges = boxes.flatMap((b) => [{ b, k: lo, v: b[lo], in: 0 }, { b, k: hi, v: b[hi], in: 0 }]);
    edges.forEach((e, i) => (e.in = i));
    const pairs = edges.flatMap((e, i) => edges.slice(i + 1).map((f) => ({ e, f, gap: Math.abs(e.v - f.v) }))).sort((p, q) => p.gap - q.gap);
    for (const { e, f, gap } of pairs) {
      if (gap > 7 || e.b === f.b || e.in === f.in) continue;
      const facing = Math.min(e.b[to], f.b[to]) - Math.max(e.b[from], f.b[from]) > 3;
      if (gap > (e.k !== f.k && facing ? 7 : 2)) continue;
      const group = edges.filter((g) => g.in === e.in || g.in === f.in);
      const spread = Math.max(...group.map((g) => g.v)) - Math.min(...group.map((g) => g.v));
      if (spread > 7) continue;
      for (const g of group) g.in = e.in;
    }
    for (const id of new Set(edges.map((e) => e.in))) {
      const group = edges.filter((e) => e.in === id);
      const mid = group.reduce((q, e) => q + e.v, 0) / group.length;
      for (const e of group) e.b[e.k] = mid;
    }
  };
  join('x0', 'x1', 'y0', 'y1');
  join('y0', 'y1', 'x0', 'x1');
  boxes = boxes.filter((b) => b.x1 - b.x0 >= 5 && b.y1 - b.y0 >= 5);
  // Rooms that still overlap: trim the larger one along its shorter overlap.
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (w <= 0.5 || h <= 0.5) continue;
      if (w < h) a.x0 < b.x0 ? (a.x1 = Math.min(a.x1, b.x0)) : (a.x0 = Math.max(a.x0, b.x1));
      else a.y0 < b.y0 ? (a.y1 = Math.min(a.y1, b.y0)) : (a.y0 = Math.max(a.y0, b.y1));
    }
  return { labels, house: { x0: outline.x0 / SIZE, y0: outline.y0 / SIZE, x1: outline.x1 / SIZE, y1: outline.y1 / SIZE }, rooms: boxes.filter((b) => b.x1 - b.x0 >= 5 && b.y1 - b.y0 >= 5).map((b) => ({ kind: b.kind, x: b.x0 / SIZE, y: b.y0 / SIZE, w: (b.x1 - b.x0) / SIZE, d: (b.y1 - b.y0) / SIZE, sure: b.sure })) };
}
