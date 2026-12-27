import { Baker, type BakeQuad, type Daylight, type Lamp, type Packed, type Sheet } from './bake';

export type Ask =
  | { type: 'house'; id: number; sheets: Sheet[]; quads: BakeQuad[]; packed: Packed; probes: Float32Array; lamps: Lamp[]; day: Daylight; rays: number }
  | { type: 'day'; id: number; day: Daylight };
export interface Answer {
  id: number;
  picture: Uint16Array;
  sh: Float32Array;
  bad: Uint8Array;
  done: boolean;
}

let baker: Baker | null = null;
/** The house that is being worked on. */
let house = 0;
/** The newest question. Every answer carries the number of the question it belongs to. */
let newest = 0;
let day: Daylight | null = null;
let state: 'new' | 'rough' | 'fine' = 'new';
let queue = 0;

const ctx = self as unknown as { postMessage: (m: Answer, t: Transferable[]) => void; onmessage: ((e: MessageEvent<Ask>) => void) | null };

/** Half precision numbers, which is what the graphics card wants. */
const f = new Float32Array(1);
const u = new Uint32Array(f.buffer);
function half(v: number): number {
  f[0] = Math.min(65000, Math.max(0, v));
  const x = u[0];
  const e = ((x >> 23) & 255) - 112;
  if (e <= 0) return e < -10 ? 0 : ((x & 0x7fffff) | 0x800000) >> (14 - e);
  return (e << 10) | ((x >> 13) & 1023);
}

function send() {
  if (!baker || !day) return;
  const id = newest;
  const got = baker.gather(day);
  const p = baker.picture(got.light);
  const picture = new Uint16Array(p.length);
  for (let i = 0; i < p.length; i++) picture[i] = half(p[i]);
  const bad = got.bad.slice();
  ctx.postMessage({ id, picture, sh: got.sh, bad, done: state === 'fine' }, [picture.buffer, got.sh.buffer as ArrayBuffer, bad.buffer as ArrayBuffer]);
}

ctx.onmessage = ({ data: m }) => {
  if (m.id < newest) return;
  newest = m.id;
  day = m.day;
  const mine = ++queue;
  if (m.type === 'day') {
    // Only the newest position of the sun slider matters. While the rays are still being followed, the next result already uses it.
    setTimeout(() => mine === queue && state !== 'new' && send(), 0);
    return;
  }
  house = m.id;
  state = 'new';
  baker = new Baker(m.sheets, m.quads, m.packed, m.probes, m.lamps, m.rays);
  // A quick first result, then finer ones. Between steps the worker listens for a newer house.
  const steps = [Math.min(16, m.rays), m.rays];
  const next = (i: number) => {
    if (m.id !== house || !baker) return;
    baker.trace(steps[i]);
    state = i === steps.length - 1 ? 'fine' : 'rough';
    send();
    if (state !== 'fine') setTimeout(() => next(i + 1), 0);
  };
  setTimeout(() => next(0), 0);
};
