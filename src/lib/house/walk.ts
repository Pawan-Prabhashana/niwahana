import { type Building, FLOOR_1, type Rect } from './geometry';
import { type Project, SLAB_ID } from './types';

/** Height of the garden below the ground floor. */
export const GROUND = -0.3;
/** Half the width of a walking person. */
export const BODY = 0.2;

/** Something a person cannot walk through, between two heights. */
export interface Solid extends Rect {
  z0: number;
  z1: number;
}
interface Spot {
  x: number;
  y: number;
  z: number;
}

/** Where a person can walk in one stage of a house: over floors, through doors, up the stairs and never through walls. */
export class Walker {
  constructor(private p: Project, private b: Building, private here: (id: string) => boolean, private solids: Solid[]) {}

  /** Height of the stairs at a point, or null beside them. */
  stairAt(x: number, y: number): number | null {
    const s = this.b.stairs;
    if (!s || !this.p.slab || !this.here(SLAB_ID) || x < s.x || x > s.x + s.w || y < s.y || y > s.y + s.d) return null;
    if (y > s.landing.y && y < s.landing.y + s.landing.d) return FLOOR_1;
    const run = s.d - 1;
    const t = s.up === 'rear' ? (s.y + s.d - y) / run : (y - s.y) / run;
    return GROUND + (FLOOR_1 - GROUND) * Math.max(0, Math.min(1, t + 0.05));
  }

  /** Height of the floor under a point, for someone who is at height z now. */
  floorAt(x: number, y: number, z: number): number {
    const { b, p } = this;
    if (p.slab && this.here(SLAB_ID)) {
      const h = this.stairAt(x, y);
      if (h !== null && Math.abs(h - z) < 0.7) return h;
      if (z > 1.8 && b.slab.some((r) => x > r.x - 0.15 && x < r.x + r.w + 0.15 && y > r.y - 0.15 && y < r.y + r.d + 0.15)) return FLOOR_1;
    }
    return p.rooms.some((r) => r.floor === 0 && this.here(r.id) && x > r.x - 0.15 && x < r.x + r.w + 0.15 && y > r.y - 0.15 && y < r.y + r.d + 0.15) ? 0 : GROUND;
  }

  /** Answers for the search grid are kept, so the next click is found at once. */
  private known = new Map<number, boolean>();
  private shut(x: number, y: number, z: number, rad: number): boolean {
    const k = ((Math.round(x * 100) * 20000 + Math.round(y * 100)) * 500 + Math.round((z + 1) * 100)) * 2 + (rad > BODY ? 1 : 0);
    let v = this.known.get(k);
    if (v === undefined) this.known.set(k, (v = this.blocked(x, y, z, rad)));
    return v;
  }

  blocked(x: number, y: number, z: number, rad = BODY): boolean {
    const { plot } = this.p;
    if (x < rad || y < rad || x > plot.w - rad || y > plot.d - rad) return true;
    // Nobody walks under the stairs, up through them, or over an edge.
    for (const [dx, dy] of [[0, 0], [rad, 0], [-rad, 0], [0, rad], [0, -rad]]) {
      const h = this.stairAt(x + dx, y + dy);
      if (h !== null && h - z > 0.7) return true;
      if (z - this.floorAt(x + dx, y + dy, z) > 0.6) return true;
    }
    if (this.floorAt(x, y, z) - z > 0.5) return true;
    return this.solids.some((q) => z + 0.45 < q.z1 && z + 1.5 > q.z0 && x > q.x - rad && x < q.x + q.w + rad && y > q.y - rad && y < q.y + q.d + rad);
  }

  /** A way around walls and furniture to a point, over the stairs if needed. Ends at the closest free place. */
  find(me: Spot, to: Spot): { x: number; y: number }[] {
    const { plot } = this.p;
    const step = 0.15;
    const [nx, ny] = [Math.ceil(plot.w / step), Math.ceil(plot.d / step)];
    const at = (c: number) => ({ x: ((c % nx) + 0.5) * step, y: (Math.floor((c % (nx * ny)) / nx) + 0.5) * step });
    const cell = (x: number, y: number) => Math.min(ny - 1, Math.floor(y / step)) * nx + Math.min(nx - 1, Math.floor(x / step));
    const upper = (z: number) => (z > 1.5 ? nx * ny : 0);
    const back = new Map<number, number>();
    const high = new Map<number, number>();
    const start = cell(me.x, me.y) + upper(me.z);
    const queue = [start];
    back.set(start, start);
    high.set(start, me.z);
    let best = start;
    let near = Infinity;
    for (let k = 0; k < queue.length; k++) {
      const c = queue[k];
      const p = at(c);
      const z = high.get(c)!;
      const d = Math.hypot(p.x - to.x, p.y - to.y) + (Math.abs(z - to.z) > 0.8 ? 6 : 0);
      if (d < near) [best, near] = [c, d];
      if (d < step * 0.72) break;
      const flat = c % (nx * ny);
      const [i, j] = [flat % nx, Math.floor(flat / nx)];
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const [u, v] = [i + a, j + b];
        if (u < 0 || v < 0 || u >= nx || v >= ny) continue;
        const [x, y] = [(u + 0.5) * step, (v + 0.5) * step];
        const h = this.floorAt(x, y, z);
        const n = v * nx + u + upper(h);
        if (back.has(n) || this.shut(x, y, z, BODY + 0.02)) continue;
        if (a && b && (this.shut(x, p.y, z, BODY) || this.shut(p.x, y, z, BODY))) continue;
        back.set(n, c);
        high.set(n, h);
        queue.push(n);
      }
    }
    if (best === start) return [];
    const steps: { x: number; y: number; z: number }[] = [];
    for (let c = best; back.get(c) !== c; c = back.get(c)!) steps.push({ ...at(c), z: high.get(c)! });
    steps.push({ x: me.x, y: me.y, z: me.z });
    steps.reverse();
    // Straighten the way: skip points while the straight line stays free.
    const open = (a: (typeof steps)[0], b: (typeof steps)[0]) => {
      const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.08);
      let z = a.z;
      for (let i = 1; i <= n; i++) {
        const [x, y] = [a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n];
        if (this.blocked(x, y, z, BODY + 0.01)) return false;
        z = this.floorAt(x, y, z);
      }
      return Math.abs(z - b.z) < 0.4;
    };
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i < steps.length - 1; ) {
      let j = steps.length - 1;
      while (j > i + 1 && !open(steps[i], steps[j])) j--;
      out.push(steps[j]);
      i = j;
    }
    return out;
  }
}
