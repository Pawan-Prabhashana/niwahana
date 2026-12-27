import * as THREE from 'three';
import { boundsOf, type Building, existsAt, FLOOR_1, isOpen, type Opening, type Rect, type Wall, WALL, ridgeOf, roofHeight, underSlab } from '../house/geometry';
import { type Furniture, furnish } from '../house/furnish';
import { type Project, type Room, SLAB_ID } from '../house/types';
import { GROUND, type Solid } from '../house/walk';
import { dress, fan } from './dress';
import { drawFurniture, Pen } from './furniture';
import { extras } from './extras';
import { dice, palm } from './garden';
import { cylinder, type Face, type Kit, rounded } from './kit';
import type { Lamp } from './light/bake';
import type { Look } from './materials';
import type { ModelName } from './models';

type V3 = [number, number, number];

export interface Placed {
  n: ModelName;
  m: THREE.Matrix4;
  zone: string;
  layer: string;
}
export interface HouseInput {
  project: Project;
  building: Building;
  stage: number;
  stageOf: Record<string, number>;
  early: string[];
  highlight: boolean;
  roof: boolean;
  /** Inside view: doors stand open, ceilings are drawn, and stage colours are off. */
  walk: boolean;
}

const COLOR = { later: '#2f7fd6' };
const NONE = { size: 0 };

/** Draws one house into a kit: walls, floors, roofs, stairs, furniture and garden. */
export class HouseMaker {
  readonly solids: Solid[] = [];
  readonly placed: Placed[] = [];
  readonly lamps: Lamp[] = [];
  readonly fans: { x: number; y: number; z: number; layer: string; zone: string }[] = [];
  readonly later = new THREE.Group();
  private p: Project;
  private b: Building;
  private rooms: Room[];
  private slabHere: boolean;
  private sheets = new Map<string, number>();
  /** Garden places that a tree or a shrub uses. */
  private taken: Rect[] = [];

  constructor(private kit: Kit, private s: HouseInput) {
    this.p = s.project;
    this.b = s.building;
    this.rooms = this.p.rooms.filter((r) => this.here(r.id));
    this.slabHere = !!this.p.slab && this.here(SLAB_ID);
  }

  private X = (x: number) => x - this.p.plot.w / 2;
  private Z = (y: number) => y - this.p.plot.d / 2;
  private here = (id: string, stage = this.s.stage) => existsAt(this.p, id, stage, this.s.stageOf);
  /** Built in this very stage. */
  private fresh = (id: string) => this.s.stage > 0 && this.here(id) && !this.here(id, this.s.stage - 1);
  private isNew = (id: string) => this.s.highlight && !this.s.walk && this.fresh(id);
  private layer = (id: string) => (this.fresh(id) ? 'fresh' : '');
  /** A box in plan metres: corner x, y, bottom z, then width, depth and height. */
  private box(k: Look | Partial<Record<Face, Look>>, x: number, y: number, z: number, w: number, d: number, h: number, o: Parameters<Kit['box']>[7] = {}) {
    this.kit.box(k, this.X(x), z, this.Z(y), w, h, d, o);
  }

  make(front: { x: number; y: number } | undefined) {
    for (const r of this.rooms) this.zone(r);
    const { w, d } = this.p.plot;
    this.kit.zone('out', [-w / 2 - 1, GROUND + 0.25, -d / 2 - 1], [w / 2 + 1, 7.2, d / 2 + 1], 2);
    this.land(front);
    for (const r of this.rooms) this.floor(r);
    for (const q of this.b.walls) this.wall(q);
    if (this.slabHere) this.slab();
    if (this.s.roof || this.s.walk) this.roofs();
    if (this.s.roof || this.s.walk) for (const r of this.rooms) this.ceiling(r);
    for (const r of this.rooms) this.furnish(r);
    extras({ kit: this.kit, p: this.p, b: this.b, rooms: this.rooms, slabHere: this.slabHere, front, here: (id) => this.here(id), layer: this.layer, X: this.X, Z: this.Z, place: (...q) => this.place(...q), solids: this.solids, lamps: this.lamps, taken: this.taken });
    if (!this.s.walk) this.future();
  }

  private zone(r: Room) {
    const base = r.floor ? FLOOR_1 : 0;
    const i = Math.min(0.32, r.w / 4, r.d / 4);
    this.kit.zone(r.id, [this.X(r.x + i), base + 0.3, this.Z(r.y + i)], [this.X(r.x + r.w - i), base + 2.25, this.Z(r.y + r.d - i)], 1, i);
  }

  // ---------------------------------------------------------------- land

  private land(front: { x: number; y: number } | undefined) {
    const { w, d } = this.p.plot;
    const { b } = this;
    this.box({ top: 'grass', front: 'soil', back: 'soil', left: 'soil', right: 'soil' }, 0, 0, GROUND - 0.55, w, d, 0.55, { size: 0.42, skip: ['bottom'] });
    if (front) {
      // Square paving stones from the gate to the front door.
      const x = Math.max(0.65, Math.min(w - 0.65, front.x));
      const y0 = Math.min(d, b.bounds.y + b.bounds.d + 0.55);
      for (let y = y0; y < d - 0.2; y += 0.66) this.box('paving', x - 0.6, y, GROUND, 1.2, Math.min(0.6, d - y), 0.025, { size: 0.3, skip: ['bottom'], shift: y * 3 });
    }
    const all = this.p.rooms;
    const free = (x: number, y: number, m: number) => x > m && y > m && x < w - m && y < d - m && !all.some((r) => x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.d + m) && !(b.stairs && x > b.stairs.x - m && x < b.stairs.x + b.stairs.w + m && y > b.stairs.y - m && y < b.stairs.y + b.stairs.d + m);
    const rnd = dice(17);
    // Shrubs along the edges of the garden.
    for (const [fx, fy] of [[0.05, 0.95], [0.13, 0.955], [0.22, 0.95], [0.72, 0.955], [0.8, 0.95], [0.88, 0.955], [0.955, 0.72], [0.955, 0.62], [0.045, 0.42], [0.045, 0.3], [0.55, 0.04], [0.63, 0.045]]) {
      const [x, y] = [fx * w, fy * d];
      if (!free(x, y, 0.4) || (front && Math.abs(x - front.x) < 1.5 && y > d / 2)) continue;
      this.taken.push({ x: x - 0.35, y: y - 0.35, w: 0.7, d: 0.7 });
      this.place('bush', x, y, GROUND - 0.03, rnd() * 6, 0.75 + rnd() * 0.4, 'out');
    }
    const spots = [[1.4, 1.5], [w - 1.5, 1.4], [w - 1.4, d - 1.7], [1.4, d - 1.7]].filter(([x, y]) => free(x, y, 0.7) && !(front && Math.abs(x - front.x) < 1.6 && y > d / 2));
    if (spots[0]) {
      const [x, y] = spots[0];
      this.taken.push({ x: x - 0.3, y: y - 0.3, w: 0.6, d: 0.6 });
      palm(this.kit, this.X(x), GROUND - 0.05, this.Z(y), 5.6, 31, 'out');
      this.solids.push({ x: x - 0.15, y: y - 0.15, w: 0.3, d: 0.3, z0: GROUND, z1: 3 });
    }
    if (spots[1]) {
      const [x, y] = spots[1];
      this.taken.push({ x: x - 0.4, y: y - 0.4, w: 0.8, d: 0.8 });
      this.place('tree-a', x, y, GROUND - 0.05, 1.3, 5.2, 'out');
      this.solids.push({ x: x - 0.15, y: y - 0.15, w: 0.3, d: 0.3, z0: GROUND, z1: 3 });
    }
  }

  private place(n: ModelName, x: number, y: number, z: number, turn: number, size: number, zone: string, layer = '') {
    this.placed.push({ n, m: new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(size, size, size)).setPosition(this.X(x), z, this.Z(y)), zone, layer });
  }

  /** Where grass may grow, in scene metres. */
  grassy = (front: { x: number } | undefined) => {
    const { w, d } = this.p.plot;
    const s = this.b.stairs;
    return (X: number, Z: number) => {
      const [x, y] = [X + w / 2, Z + d / 2];
      if (this.rooms.some((r) => x > r.x - 0.2 && x < r.x + r.w + 0.2 && y > r.y - 0.2 && y < r.y + r.d + 0.2)) return false;
      if (front && Math.abs(x - front.x) < 0.66 && y > this.b.bounds.y + this.b.bounds.d) return false;
      return !(this.slabHere && s && x > s.x - 0.05 && x < s.x + s.w + 0.05 && y > s.y && y < s.y + s.d);
    };
  };

  // ---------------------------------------------------------------- floors and walls

  private floor(r: Room) {
    const t = WALL.outer / 2;
    const layer = this.layer(r.id);
    const k: Look = r.kind === 'bathroom' ? 'terrazzo' : isOpen(r.kind) || (this.p.finish === 'basic' && this.p.style?.floor !== 'red') ? 'cement' : 'porcelain';
    const flat = (z: number) => this.kit.quad(k, [[this.X(r.x), z, this.Z(r.y + r.d)], [this.X(r.x + r.w), z, this.Z(r.y + r.d)], [this.X(r.x + r.w), z, this.Z(r.y)], [this.X(r.x), z, this.Z(r.y)]], { size: 0.09, layer });
    if (r.floor === 1) return flat(FLOOR_1 + 0.02);
    const ready = this.s.early.includes('foundation') && underSlab(this.p, r.id);
    const early = ready && this.s.highlight && !this.s.walk && !this.slabHere;
    this.box(early ? 'newDark' : 'plinth', r.x - t - 0.04, r.y - t - 0.04, GROUND - 0.02, r.w + 2 * t + 0.08, r.d + 2 * t + 0.08, 0.28, { size: 0.3, skip: ['bottom', 'top'], layer });
    // Its narrow top edge is lit from outside.
    const [a, c, e, f] = [this.X(r.x - t - 0.04), this.X(r.x + r.w + t + 0.04), this.Z(r.y - t - 0.04), this.Z(r.y + r.d + t + 0.04)];
    this.kit.quad(early ? 'newDark' : 'plinth', [[a, -0.04, f], [c, -0.04, f], [c, -0.04, e], [a, -0.04, e]], { size: 0, zone: 'out', layer });
    flat(0);
    if (!isOpen(r.kind)) return;
    for (const [x, y] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.d], [r.x + r.w, r.y + r.d]]) {
      const other = this.rooms.some((q) => q !== r && !isOpen(q.kind) && x >= q.x - 0.05 && x <= q.x + q.w + 0.05 && y >= q.y - 0.05 && y <= q.y + q.d + 0.05);
      if (other) continue;
      const [cx, cy] = [Math.max(r.x + 0.12, Math.min(r.x + r.w - 0.12, x)), Math.max(r.y + 0.12, Math.min(r.y + r.d - 0.12, y))];
      const h = Math.max(2.1, roofHeight(this.b, 0, cy));
      const m = new THREE.Matrix4().makeTranslation(this.X(cx), 0, this.Z(cy));
      const o = { zone: 'out', layer };
      const wall: Look = this.isNew(r.id) ? 'new' : 'inner';
      this.kit.add(wall, cylinder(0.075, 0.095, h - 0.1, 28).translate(0, h / 2, 0), m, o);
      this.kit.add(wall, rounded(0.26, 0.24, 0.26, 0.012, 2).translate(0, 0.12, 0), m, o);
      this.kit.add(wall, rounded(0.24, 0.1, 0.24, 0.012, 2).translate(0, h - 0.06, 0), m, o);
      this.kit.block([0.7, 0.66, 0.58], this.X(cx) - 0.08, 0, this.Z(cy) - 0.08, 0.16, h, 0.16);
      this.solids.push({ x: cx - 0.1, y: cy - 0.1, w: 0.2, d: 0.2, z0: 0, z1: 3 });
    }
  }

  private wall(w: Wall) {
    const { b, p } = this;
    const near = [w.a, w.b].map((id) => (id ? this.rooms.find((r) => r.id === id) : undefined));
    const real = near.filter((r): r is Room => !!r && !isOpen(r.kind));
    if (!real.length) return;
    const outside = real.length === 1;
    const t = outside ? WALL.outer : WALL.inner;
    const z0 = w.floor ? FLOOR_1 : 0;
    // A wall under the finished slab stops at the slab. Any other wall runs up to the roof.
    const capped = !w.floor && this.slabHere && real.every((r) => underSlab(p, r.id));
    // Between a room under the slab and one under a sheet roof, it must reach whichever is higher.
    const meets = !w.floor && this.slabHere && !capped && real.some((r) => underSlab(p, r.id));
    const top = (y: number) => (capped ? WALL.height : Math.max(meets ? WALL.height : 0, roofHeight(b, w.floor, y)));
    const topAt = (v: number) => (w.dir === 'h' ? top(w.line) : top(v));
    const bends = w.dir === 'v' && !capped ? [ridgeOf(b, w.floor), ...(meets ? [b.ridge.ground - b.ridge.half + 1, b.ridge.ground + b.ridge.half - 1] : [])] : [];
    const isNew = real.every((r) => this.isNew(r.id));
    const layer = real.every((r) => this.fresh(r.id)) ? 'fresh' : '';
    // A wall runs a little past its ends to close the corners, except where the next piece carries on in line.
    const stands = (q: Wall) => [q.a, q.b].some((id) => this.rooms.some((r) => r.id === id && !isOpen(r.kind)));
    const row = b.walls.filter((q) => q.floor === w.floor && q.dir === w.dir && Math.abs(q.line - w.line) < 0.01 && stands(q));
    const ends = t / 2 - 0.002;
    const [from, to] = [w.from - (row.some((q) => Math.abs(q.to - w.from) < 0.01) ? 0 : ends), w.to + (row.some((q) => Math.abs(q.from - w.to) < 0.01) ? 0 : ends)];
    const list = w.openings.filter((o) => this.here(o.room)).sort((a, c) => a.at - c.at).map((o) => ({ o, s: w.from + o.at - o.width / 2, e: w.from + o.at + o.width / 2 }));
    /** A point on one side of the wall. */
    const at = (u: number, v: number, side: number): V3 => (w.dir === 'h' ? [this.X(u), v, this.Z(w.line) + (side * t) / 2] : [this.X(w.line) + (side * t) / 2, v, this.Z(u)]);
    const face = (k: Look, side: number, u0: number, u1: number, lo: (u: number) => number, hi: (u: number) => number, size: number) => {
      if (u1 - u0 < 0.005) return;
      const [a, c] = (w.dir === 'h') === side > 0 ? [u0, u1] : [u1, u0];
      this.kit.quad(k, [at(a, lo(a), side), at(c, lo(c), side), at(c, hi(c), side), at(a, hi(a), side)], { size, layer, on });
    };
    let on = 0;
    for (const side of [-1, 1]) {
      const room = side < 0 ? near[0] : near[1];
      const inside = !!room && !isOpen(room.kind);
      const k: Look = isNew ? 'new' : inside ? 'inner' : 'outer';
      const size = inside ? 0.1 : 0.22;
      // The inner side of a wall ends at the corner of its room, so it never shows in the room next door.
      const [r0, r1] = inside ? (w.dir === 'h' ? [room.x, room.x + room.w] : [room.y, room.y + room.d]) : [-99, 99];
      // It also ends at the ceiling, because nothing above it is seen from the room.
      const cap = inside ? this.topOf(room) : null;
      const limit = cap && (cap.covered || (cap.panel && (this.s.roof || this.s.walk))) ? cap.top + 0.004 : Infinity;
      // All pieces of a wall in one line share their light, so no seams show.
      const line = `${w.floor}${w.dir}${w.line}${side}${t}${inside ? room.id : ''}`;
      if (!this.sheets.has(line)) {
        const [u0, u1] = inside ? [r0, r1] : [Math.min(...row.map((q) => q.from)) - ends, Math.max(...row.map((q) => q.to)) + ends];
        // Some pieces of the line may stop at the slab while others run up to the roof.
        const peak = w.dir === 'h' ? w.line : Math.max(u0, Math.min(u1, ridgeOf(b, w.floor)));
        const high = Math.min(limit, Math.max(WALL.height + (w.floor ? z0 : 0), roofHeight(b, w.floor, peak)));
        const [a, c] = (w.dir === 'h') === side > 0 ? [u0, u1] : [u1, u0];
        this.sheets.set(line, this.kit.sheet([at(a, z0 - 0.05, side), at(c, z0 - 0.05, side), at(c, high, side), at(a, high, side)], size));
      }
      on = this.sheets.get(line)!;
      // Bathrooms are tiled to the height of the door, and kitchens too on the walls that get wet.
      const tiled = inside && !isNew && room.kind === 'bathroom' ? 2.1 : 0;
      const bands = (from: number, to: number, lo: number, hi?: number) => {
        const [u0, u1] = [Math.max(from, r0), Math.min(to, r1)];
        if (u1 <= u0) return;
        const cuts = [u0, ...bends.filter((q) => q > u0 + 0.01 && q < u1 - 0.01).sort((a, c) => a - c), u1];
        for (let i = 0; i + 1 < cuts.length; i++) {
          const up = (u: number) => (hi === undefined ? Math.min(limit, topAt(u)) : z0 + hi);
          const end = hi ?? 9;
          if (tiled && lo < tiled) {
            const cut = Math.min(tiled, end);
            face('glaze', side, cuts[i], cuts[i + 1], () => z0 + lo, () => z0 + cut, size);
            if (end > cut) face(k, side, cuts[i], cuts[i + 1], () => z0 + cut, up, size);
          } else face(k, side, cuts[i], cuts[i + 1], () => z0 + lo, up, size);
        }
      };
      let pos = from;
      for (const { o, s, e } of list) {
        bands(pos, s, -0.05);
        if (o.sill > 0) bands(s, e, -0.05, o.sill);
        bands(s, e, o.head);
        pos = e;
      }
      bands(pos, to, -0.05);
      if (inside && room.kind !== 'bathroom') this.skirting(w, side, t, z0, list.filter((q) => q.o.kind === 'door'), from + t, to - t, room.id, layer);
    }
    // The cut edges of every opening, the free ends and the top.
    const edge = (a: V3, c: V3, d: V3, e: V3, k: Look = isNew ? 'new' : 'reveal') => this.kit.quad(k, [a, c, d, e], { size: 0.12, layer });
    const flip = w.dir === 'v';
    const across = (v: number, u0: number, u1: number, up: boolean) => {
      const q: [V3, V3, V3, V3] = [at(u0, v, 1), at(u1, v, 1), at(u1, v, -1), at(u0, v, -1)];
      up !== flip ? edge(...q) : edge(q[1], q[0], q[3], q[2]);
    };
    const jamb = (u: number, lo: number, hi: number, dir: number, k?: Look) => {
      const q: [V3, V3, V3, V3] = [at(u, lo, -1), at(u, lo, 1), at(u, hi, 1), at(u, hi, -1)];
      dir < 0 !== flip ? edge(...q, k) : edge(q[1], q[0], q[3], q[2], k);
    };
    for (const { o, s, e } of list) {
      jamb(s, z0 + o.sill, z0 + o.head, 1);
      jamb(e, z0 + o.sill, z0 + o.head, -1);
      across(z0 + o.head, s, e, false);
      if (o.sill > 0) across(z0 + o.sill, s, e, true);
      this.opening(w, o, t, z0, layer, isNew);
    }
    // The ends show as a hair line at the corners of the house, so they have the colour of the side that is seen.
    const tip: Look = isNew ? 'new' : outside ? 'outer' : 'reveal';
    jamb(from, z0 - 0.05, topAt(from), -1, tip);
    jamb(to, z0 - 0.05, topAt(to), 1, tip);
    if (!capped && !this.s.roof && !this.s.walk) {
      const cuts = [from, ...bends.filter((q) => q > from + 0.01 && q < to - 0.01).sort((a, c) => a - c), to];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const q: [V3, V3, V3, V3] = [at(cuts[i], topAt(cuts[i]), 1), at(cuts[i + 1], topAt(cuts[i + 1]), 1), at(cuts[i + 1], topAt(cuts[i + 1]), -1), at(cuts[i], topAt(cuts[i]), -1)];
        flip ? edge(q[1], q[0], q[3], q[2], isNew ? 'newDark' : 'plinth') : edge(...q, isNew ? 'newDark' : 'plinth');
      }
    }
    // What a walking person bumps into.
    let pos = from;
    const stop = (s: number, e: number) => e - s > 0.01 && this.solids.push(w.dir === 'h' ? { x: s, y: w.line - t / 2, w: e - s, d: t, z0, z1: z0 + 2.4 } : { x: w.line - t / 2, y: s, w: t, d: e - s, z0, z1: z0 + 2.4 });
    for (const { o, s, e } of list) if (o.kind === 'door') (stop(pos, s), (pos = e));
    stop(pos, to);
    // A doorway made ready for a later room: the lintel is in and the opening is filled.
    for (const o of w.openings) {
      if (o.kind !== 'door' || o.role !== 'inside' || this.here(o.room) || !this.s.early.includes(`wall:${o.room}`)) continue;
      const s = w.from + o.at - o.width / 2;
      const k: Look = this.s.highlight && !this.s.walk ? 'new' : 'plinth';
      const out = t / 2 + 0.012;
      const strip = (a: number, c: number, lo: number, hi: number) => (w.dir === 'h' ? this.box(k, a, w.line - out, z0 + lo, c - a, 2 * out, hi - lo, NONE) : this.box(k, w.line - out, a, z0 + lo, 2 * out, c - a, hi - lo, NONE));
      strip(s - 0.1, s + o.width + 0.1, o.head, o.head + 0.16);
      strip(s - 0.05, s, 0, o.head);
      strip(s + o.width, s + o.width + 0.05, 0, o.head);
    }
  }

  private skirting(w: Wall, side: number, t: number, z0: number, doors: { s: number; e: number }[], from: number, to: number, zone: string, layer: string) {
    const f = z0 + (w.floor ? 0.02 : 0);
    const strip = (a: number, c: number) => {
      if (c - a < 0.05) return;
      const off = side > 0 ? t / 2 : -t / 2 - 0.013;
      const o = { size: 0, zone, layer, skip: ['bottom'] as Face[] };
      w.dir === 'h' ? this.box('white', a, w.line + off, f, c - a, 0.013, 0.085, o) : this.box('white', w.line + off, a, f, 0.013, c - a, 0.085, o);
    };
    let pos = from;
    for (const d of doors) (strip(pos, d.s - 0.055), (pos = d.e + 0.055));
    strip(pos, to);
    // A light switch beside the first door.
    if (doors[0]) {
      const u = doors[0].e + 0.2 < to ? doors[0].e + 0.2 : doors[0].s - 0.2;
      const m = new THREE.Matrix4().makeRotationY(w.dir === 'h' ? 0 : Math.PI / 2).setPosition(w.dir === 'h' ? this.X(u) : this.X(w.line) + side * (t / 2 + 0.004), z0 + 1.2, w.dir === 'h' ? this.Z(w.line) + side * (t / 2 + 0.004) : this.Z(u));
      this.kit.add('white', rounded(0.085, 0.085, 0.012, 0.004, 2), m, { zone, layer });
      for (const q of [-0.018, 0.018]) this.kit.add('white', rounded(0.028, 0.05, 0.008, 0.003, 2).translate(q, 0, side * 0.007), m, { zone, layer });
    }
  }

  private opening(w: Wall, o: Opening, t: number, z0: number, layer: string, isNew: boolean) {
    const c = w.from + o.at;
    // In its own coordinates an opening runs along x and is seen from +z.
    const g = new THREE.Matrix4().makeRotationY(w.dir === 'v' ? -Math.PI / 2 : 0).setPosition(this.X(w.dir === 'h' ? c : w.line), z0, this.Z(w.dir === 'h' ? w.line : c));
    const put = (k: Look, x: number, y: number, z: number, lw: number, h: number, d: number, r = 0.004, m = g) => this.kit.add(k, r ? rounded(lw, h, d, r, 2) : new THREE.BoxGeometry(lw, h, d), m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)), { layer, zone: m === g || !this.s.walk ? undefined : o.room });
    const h = o.head - o.sill;
    const mid = o.sill + h / 2;
    if (o.kind === 'door') {
      const f: Look = 'door';
      const deep = t + 0.02;
      for (const s of [-1, 1]) put(f, s * (o.width / 2 - 0.018), mid, 0, 0.052, h + 0.01, deep);
      put(f, 0, o.head - 0.018, 0, o.width + 0.016, 0.052, deep);
      for (const z of [-1, 1]) {
        for (const s of [-1, 1]) put(f, s * (o.width / 2 + 0.022), mid + 0.02, z * (deep / 2), 0.075, h + 0.045, 0.016);
        put(f, 0, o.head + 0.024, z * (deep / 2), o.width + 0.12, 0.075, 0.016);
      }
      const lw = o.width - 0.096;
      const s = o.hinge === 'end' ? -1 : 1;
      // In a walk every door stands open, swinging into the room it belongs to.
      const into = w.b === o.room ? 1 : -1;
      const turn = this.s.walk ? -s * into * (w.dir === 'h' ? 1 : -1) * 1.5 : 0;
      const leaf = g.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(s * (-o.width / 2 + 0.048), 0, 0));
      const lh = h - 0.056;
      const on = (k: Look, x: number, y: number, z: number, a: number, b: number, d: number, r = 0.004) => put(k, s * x, y, z, a, b, d, r, leaf);
      on(f, lw / 2, 0.006 + lh / 2, 0, lw, lh, 0.036);
      const glass = o.role !== 'inside' && o.role !== undefined && lw > 0.7;
      for (const z of [-1, 1]) {
        const panel = (y0: number, y1: number, x0: number, x1: number) => on(f, (x0 + x1) / 2, (y0 + y1) / 2, z * 0.019, x1 - x0, y1 - y0, 0.014, 0.006);
        const [a, m1, m2, e] = [0.11, lw / 2 - 0.045, lw / 2 + 0.045, lw - 0.11];
        for (const [x0, x1] of [[a, m1], [m2, e]]) {
          panel(0.2, 0.82, x0, x1);
          panel(1, glass ? 1.55 : lh - 0.12, x0, x1);
          if (glass) panel(1.66, lh - 0.12, x0, x1);
        }
        on('brass', lw - 0.06, 1.0, z * 0.021, 0.045, 0.17, 0.006, 0.002);
        on('brass', lw - 0.06, 1.03, z * 0.045, 0.016, 0.016, 0.05, 0.005);
        on('brass', lw - 0.112, 1.03, z * 0.066, 0.12, 0.018, 0.014, 0.006);
      }
      for (const y of [0.25, 1.05, 1.85]) on('brass', 0.002, y, 0, 0.012, 0.09, 0.042, 0.002);
    } else {
      const f: Look = 'white';
      const deep = 0.075;
      const back = 0;
      for (const s of [-1, 1]) put(f, s * (o.width / 2 - 0.018), mid, back, 0.052, h + 0.016, deep);
      for (const y of [o.sill + 0.018, o.head - 0.018]) put(f, 0, y, back, o.width + 0.016, 0.052, deep);
      const panes = Math.max(1, Math.round(o.width / 0.75));
      const pw = (o.width - 0.088) / panes;
      for (let i = 0; i < panes; i++) {
        const x = -o.width / 2 + 0.044 + pw * (i + 0.5);
        const inner = h - 0.088;
        for (const s of [-1, 1]) put(f, x + s * (pw / 2 - 0.021), mid, back, 0.04, inner, 0.045);
        for (const s of [-1, 1]) put(f, x, mid + s * (inner / 2 - 0.021), back, pw - 0.08, 0.04, 0.045);
        if (inner > 0.9) put(f, x, mid + inner * 0.2, back, pw - 0.08, 0.02, 0.03);
        this.kit.add('glass', new THREE.PlaneGeometry(pw - 0.08, inner - 0.08), g.clone().multiply(new THREE.Matrix4().makeTranslation(x, mid, back)), { layer });
        put('metal', x + (i % 2 ? -1 : 1) * (pw / 2 - 0.021), mid - 0.04, back + 0.03, 0.014, 0.1, 0.016, 0.004);
      }
      put(isNew ? 'new' : 'slab', 0, o.sill - 0.012, 0, o.width + 0.1, 0.045, t + 0.07, 0.006);
    }
    // Steps outside each outside door.
    if (o.kind === 'door' && w.floor === 0) {
      const sides = [w.a, w.b].map((id) => !!id && this.here(id));
      if (sides[0] === sides[1]) return;
      const out = sides[0] ? 1 : -1;
      for (const [deep2, high] of [[0.62, 0.1], [0.34, 0.2]]) {
        const from = out > 0 ? w.line + 0.14 : w.line - 0.14 - deep2;
        w.dir === 'h' ? this.box('slab', c - o.width / 2 - 0.2, from, GROUND, o.width + 0.4, deep2, high, { size: 0.25, layer, skip: ['bottom'] }) : this.box('slab', from, c - o.width / 2 - 0.2, GROUND, deep2, o.width + 0.4, high, { size: 0.25, layer, skip: ['bottom'] });
      }
    }
  }

  // ---------------------------------------------------------------- slab, stairs and roof

  private slab() {
    const { b, p } = this;
    const isNew = this.isNew(SLAB_ID);
    const layer = this.layer(SLAB_ID);
    const k: Look = isNew ? 'newDark' : 'slab';
    const t = WALL.outer / 2 + 0.05;
    const box = boundsOf(b.slab);
    const edge = (r: Rect) => ({ l: Math.abs(r.x - box.x) < 0.02 ? t : 0, r: Math.abs(r.x + r.w - box.x - box.w) < 0.02 ? t : 0, u: Math.abs(r.y - box.y) < 0.02 ? t : 0, d: Math.abs(r.y + r.d - box.y - box.d) < 0.02 ? t : 0 });
    for (const r of b.slab) {
      const e = edge(r);
      this.box({ top: k, front: k, back: k, left: k, right: k, bottom: 'ceiling' }, r.x - e.l, r.y - e.u, WALL.height, r.w + e.l + e.r, r.d + e.u + e.d, WALL.slab, { size: 0.16, layer });
    }
    // Under the walls of upstairs rooms only a narrow edge of the slab shows. It takes its light from the open air, not from below the wall.
    for (const r of this.rooms.filter((q) => q.floor === 1)) {
      const e = edge(r);
      const [x0, x1, z0, z1] = [this.X(r.x - e.l), this.X(r.x + r.w + e.r), this.Z(r.y - e.u), this.Z(r.y + r.d + e.d)];
      const strip = (ax: number, az: number, bx: number, bz: number) => this.kit.quad(k, [[ax, FLOOR_1 + 0.003, bz], [bx, FLOOR_1 + 0.003, bz], [bx, FLOOR_1 + 0.003, az], [ax, FLOOR_1 + 0.003, az]], { size: 0, zone: 'out', layer });
      if (e.l) strip(x0, z0, x0 + 0.06, z1);
      if (e.r) strip(x1 - 0.06, z0, x1, z1);
      if (e.u) strip(x0, z0, x1, z0 + 0.06);
      if (e.d) strip(x0, z1 - 0.06, x1, z1);
    }
    const s = b.stairs;
    /** One straight metal bar between two points, in plan metres and height. */
    const bar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, thick = 0.045, round = false) => {
      const [from, to] = [new THREE.Vector3(this.X(x0), z0, this.Z(y0)), new THREE.Vector3(this.X(x1), z1, this.Z(y1))];
      const len = from.distanceTo(to);
      if (len < 0.01) return;
      const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      this.kit.add('iron', round ? cylinder(thick / 2, thick / 2, len + 0.02, 12) : new THREE.BoxGeometry(thick, len, thick), new THREE.Matrix4().compose(from.add(to).multiplyScalar(0.5), turn, new THREE.Vector3(1, 1, 1)), { zone: 'out', layer });
    };
    /** A safety rail with upright bars close enough that a child cannot slip through. Heights are for the floor at each end. */
    const fence = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 0.05) return;
      const at = (q: number) => [x0 + (x1 - x0) * q, y0 + (y1 - y0) * q, z0 + (z1 - z0) * q] as const;
      bar(x0, y0, z0 + 0.98, x1, y1, z1 + 0.98, 0.05, true);
      bar(x0, y0, z0 + 0.88, x1, y1, z1 + 0.88, 0.022);
      bar(x0, y0, z0 + 0.1, x1, y1, z1 + 0.1, 0.03);
      const posts = Math.max(1, Math.ceil(len / 1.3));
      const n = posts * Math.max(1, Math.ceil(len / posts / 0.12));
      for (let i = 0; i <= n; i++) {
        const [x, y, z] = at(i / n);
        const post = i % (n / posts) === 0;
        bar(x, y, post ? z : z + 0.1, x, y, z + (post ? 0.98 : 0.88), post ? 0.045 : 0.014);
      }
    };
    if (s) {
      const step = (s.d - 1) / (s.steps - 1);
      const rise = (FLOOR_1 - GROUND) / s.steps;
      const low = s.up === 'rear' ? s.y + s.d : s.y;
      const dir = s.up === 'rear' ? -1 : 1;
      const line = (y: number) => GROUND + (Math.abs(y - low) / step) * rise;
      const [y0, y1] = s.up === 'rear' ? [s.landing.y + s.landing.d, low] : [low, s.landing.y];
      // A sloping slab carries the steps, open underneath.
      const Y = (z: number) => z + p.plot.d / 2;
      this.kit.prism(k, this.X(s.x), this.X(s.x + s.w), this.Z(y0), this.Z(y1), (_, z) => Math.max(GROUND - 0.1, line(Y(z)) - 0.26), (_, z) => line(Y(z)), { size: 0.2, layer, skip: ['top'] });
      for (let i = 0; i < s.steps - 1; i++) this.box(k, s.x, Math.min(low + dir * i * step, low + dir * (i + 1) * step), GROUND + rise * i - 0.02, s.w, step, rise + 0.02, { size: 0.2, layer, skip: ['bottom', dir < 0 ? 'back' : 'front'] });
      this.box(k, s.landing.x, s.landing.y, FLOOR_1 - 0.2, s.landing.w, s.landing.d, 0.2, { size: 0.2, layer });
      const left = s.x < box.x;
      const [outer, inner] = left ? [s.x + 0.05, s.x + s.w - 0.05] : [s.x + s.w - 0.05, s.x + 0.05];
      for (const y of [s.landing.y + 0.1, s.landing.y + s.landing.d - 0.1]) this.box(k, outer - 0.1, y - 0.1, GROUND, 0.2, 0.2, FLOOR_1 - 0.2 - GROUND, { size: 0.25, layer, skip: ['bottom', 'top'] });
      const foot = low + dir * step * 0.5;
      const head = s.up === 'rear' ? s.landing.y + s.landing.d : s.landing.y;
      const end = s.up === 'rear' ? s.landing.y : s.landing.y + s.landing.d;
      const lift = (y: number) => line(y) + rise * 0.5;
      fence(outer, foot, lift(foot), outer, head, FLOOR_1);
      fence(outer, head, FLOOR_1, outer, end, FLOOR_1);
      fence(outer, end - dir * 0.05, FLOOR_1, inner, end - dir * 0.05, FLOOR_1);
      // The side beside the house needs a rail only where there is no wall to lean on.
      const beside = (y: number) => this.rooms.some((r) => !r.floor && y > r.y - 0.05 && y < r.y + r.d + 0.05 && Math.abs((left ? r.x : r.x + r.w) - (left ? s.x + s.w : s.x)) < 0.3);
      let from: number | null = null;
      const cuts = Array.from({ length: 41 }, (_, i) => foot + ((head - foot) * i) / 40);
      cuts.forEach((y, i) => {
        const bare = i < 40 && !beside(y);
        if (bare && from === null) from = y;
        if (!bare && from !== null) {
          fence(inner, from, lift(from), inner, y, i === 40 ? FLOOR_1 : lift(y));
          from = null;
        }
      });
    }
    // Railing wherever the terrace meets the open air, with a gap at the stairs.
    const upper = this.rooms.filter((r) => r.floor === 1);
    const inSlab = (x: number, y: number) => b.slab.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.d);
    const bars = (x0: number, y0: number, x1: number, y1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 0.05) return;
      fence(x0, y0, FLOOR_1, x1, y1, FLOOR_1);
      this.solids.push(Math.abs(x1 - x0) > Math.abs(y1 - y0) ? { x: Math.min(x0, x1), y: y0 - 0.05, w: len, d: 0.1, z0: FLOOR_1, z1: FLOOR_1 + 1 } : { x: x0 - 0.05, y: Math.min(y0, y1), w: 0.1, d: len, z0: FLOOR_1, z1: FLOOR_1 + 1 });
    };
    const covered = (x: number, y: number) => upper.some((r) => x > r.x - 0.05 && x < r.x + r.w + 0.05 && y > r.y - 0.05 && y < r.y + r.d + 0.05);
    const cell = 0.1;
    for (const dir of ['h', 'v'] as const) {
      const lines = new Set(b.slab.flatMap((r) => (dir === 'h' ? [r.y, r.y + r.d] : [r.x, r.x + r.w])).map((v) => Math.round(v * 10) / 10));
      for (const line of lines) {
        let start: number | null = null;
        const [lo, hi] = dir === 'h' ? [box.x, box.x + box.w] : [box.y, box.y + box.d];
        for (let q = lo; q <= hi + cell; q += cell) {
          const m = q + cell / 2;
          const [ax, ay, bx, by] = dir === 'h' ? [m, line - 0.05, m, line + 0.05] : [line - 0.05, m, line + 0.05, m];
          const [sa, sb] = [inSlab(ax, ay), inSlab(bx, by)];
          let need = q < hi - 0.01 && sa !== sb && !(sa ? covered(ax, ay) : covered(bx, by));
          if (need && s && dir === 'v' && Math.min(Math.abs(line - s.x - s.w), Math.abs(line - s.x)) < 0.2 && m > s.landing.y && m < s.landing.y + s.landing.d) need = false;
          if (need && start === null) start = q;
          if (!need && start !== null) {
            dir === 'h' ? bars(start, line, q, line) : bars(line, start, line, q);
            start = null;
          }
        }
      }
    }
  }

  private roofs() {
    const { b, p, rooms, slabHere } = this;
    const over = 0.45;
    for (const r of rooms) {
      if (r.floor === 0 && slabHere && underSlab(p, r.id)) continue;
      const layer = this.layer(r.id);
      const peers = rooms.filter((q) => q !== r && q.floor === r.floor);
      // Overhang only where the roof meets open air, not where it meets the slab or an upstairs wall.
      const side = (x: number, y: number) => {
        if (r.floor === 0 && slabHere && b.slab.some((q) => x > q.x - 0.2 && x < q.x + q.w + 0.2 && y > q.y - 0.2 && y < q.y + q.d + 0.2)) return 0;
        return peers.some((q) => x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.d && !(slabHere && underSlab(p, q.id) && r.floor === 0)) ? 0 : over;
      };
      const x0 = r.x - Math.min(side(r.x - 0.3, r.y + 0.3), side(r.x - 0.3, r.y + r.d - 0.3));
      const x1 = r.x + r.w + Math.min(side(r.x + r.w + 0.3, r.y + 0.3), side(r.x + r.w + 0.3, r.y + r.d - 0.3));
      const y0 = r.y - Math.min(side(r.x + 0.3, r.y - 0.3), side(r.x + r.w - 0.3, r.y - 0.3));
      const y1 = r.y + r.d + Math.min(side(r.x + 0.3, r.y + r.d + 0.3), side(r.x + r.w - 0.3, r.y + r.d + 0.3));
      const clay = r.floor === 1;
      const h = (y: number) => roofHeight(b, r.floor, y);
      const mid = ridgeOf(b, r.floor);
      const Y = (z: number) => z + p.plot.d / 2;
      const cuts = [y0, ...(mid > y0 + 0.02 && mid < y1 - 0.02 ? [mid] : []), y1];
      const look: Partial<Record<Face, Look>> = clay ? { top: 'clay', bottom: 'timber', left: 'white', right: 'white', front: 'clay', back: 'clay' } : { top: 'zinc', bottom: 'zincBack', left: 'zinc', right: 'zinc', front: 'zinc', back: 'zinc' };
      for (let i = 0; i + 1 < cuts.length; i++) this.kit.prism(look, this.X(x0), this.X(x1), this.Z(cuts[i]), this.Z(cuts[i + 1]), (_, z) => h(Y(z)) - 0.006, (_, z) => h(Y(z)) + 0.07, { size: 0.3, layer });
      const o = { zone: 'out', layer };
      if (cuts.length === 3) {
        const len = x1 - x0;
        if (clay) for (let q = 0; q < Math.ceil(len / 0.36); q++) this.kit.add('clay', new THREE.CylinderGeometry(0.115, 0.1, 0.38, 18, 1, true, 0, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2).translate(this.X(x0) + 0.19 + q * 0.36 * (len / 0.36 / Math.ceil(len / 0.36)), h(mid) + 0.035, this.Z(mid)), undefined, o);
        else this.kit.add('zinc', new THREE.CylinderGeometry(0.09, 0.09, len, 18, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2).translate(this.X((x0 + x1) / 2), h(mid) + 0.03, this.Z(mid)), undefined, o);
      }
      // A board and a gutter along the low edges, where they meet open air.
      for (const [y, open] of [[y0, y0 < r.y - 0.1], [y1, y1 > r.y + r.d + 0.1]] as [number, boolean][]) {
        if (!open || Math.abs(y - mid) < 0.5) continue;
        const out = y > mid ? 1 : -1;
        this.kit.add('white', rounded(x1 - x0, 0.17, 0.022, 0.004, 2).translate(this.X((x0 + x1) / 2), h(y) - 0.03, this.Z(y) + out * 0.006), undefined, o);
        this.kit.add('white', new THREE.CylinderGeometry(0.055, 0.055, x1 - x0, 14, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).translate(this.X((x0 + x1) / 2), h(y) + 0.005, this.Z(y) + out * 0.07), undefined, o);
      }
      // Rafters under the overhang, and everywhere that has no ceiling.
      const open = this.p.finish === 'basic' || isOpen(r.kind);
      const n = Math.max(1, Math.round((x1 - x0) / 0.9));
      for (let i = 0; i <= n; i++) {
        const x = x0 + 0.05 + ((x1 - x0 - 0.1) * i) / n;
        for (const [a, c] of open ? cuts.slice(0, -1).map((v, q) => [v, cuts[q + 1]]) : ([[y0, Math.min(r.y, y1)], [Math.max(r.y + r.d, y0), y1]] as [number, number][])) {
          if (c - a < 0.05) continue;
          this.kit.prism('timber', this.X(x) - 0.025, this.X(x) + 0.025, this.Z(a), this.Z(c), (_, z) => h(Y(z)) - 0.106, (_, z) => h(Y(z)) - 0.008, { size: 0, layer, zone: open && !isOpen(r.kind) ? r.id : 'out', skip: ['top'] });
        }
      }
    }
  }

  /** What a person sees when looking up in a room, and how high it is. */
  private topOf(r: Room) {
    const covered = !r.floor && this.slabHere && underSlab(this.p, r.id);
    const base = r.floor ? FLOOR_1 : 0;
    const panel = !covered && !isOpen(r.kind) && this.p.finish === 'standard';
    const low = Math.min(...[r.y, r.y + r.d].map((y) => roofHeight(this.b, r.floor, y)));
    const top = covered ? WALL.height : panel ? Math.max(base + 2.38, Math.min(base + 2.6, low - 0.012)) : roofHeight(this.b, r.floor, r.y + r.d / 2) - 0.11;
    return { covered, panel, top };
  }

  /** A flat panel ceiling under a sheet or tiled roof, and the lights and fans. */
  private ceiling(r: Room) {
    const { covered, panel, top } = this.topOf(r);
    const layer = this.layer(r.id);
    if (panel) {
      const [x0, x1, y0, y1] = [this.X(r.x), this.X(r.x + r.w), this.Z(r.y), this.Z(r.y + r.d)];
      this.kit.quad('panel', [[x0, top, y0], [x1, top, y0], [x1, top, y1], [x0, top, y1]], { size: 0.16, layer });
      // The thin metal grid that holds 600 mm panels.
      const o = { size: 0, layer, zone: r.id, skip: ['top'] as Face[] };
      const nx = Math.round(r.w / 0.6);
      const ny = Math.round(r.d / 0.6);
      for (let i = 1; i < nx; i++) this.kit.box('white', x0 + (r.w * i) / nx - 0.011, top - 0.006, y0, 0.022, 0.006, r.d, o);
      for (let i = 1; i < ny; i++) this.kit.box('white', x0, top - 0.0055, y0 + (r.d * i) / ny - 0.011, r.w, 0.0055, 0.022, o);
    }
    if (!this.s.walk && covered) return;
    const [cx, cz] = [this.X(r.x + r.w / 2), this.Z(r.y + r.d / 2)];
    const zone = r.id;
    const spin = r.kind === 'living' || (r.kind === 'bedroom' && r.w * r.d > 8);
    const warm: V3 = [1, 0.76, 0.5];
    const lamp = (x: number, y: number, z: number, power: number, rad: number) => this.lamps.push({ p: [x, y, z], color: warm.map((v) => v * power) as V3, r: rad });
    if (spin) {
      const y = top - 0.34;
      this.kit.add('white', cylinder(0.011, 0.011, top - y, 12).translate(cx, (top + y) / 2, cz), undefined, { zone, layer });
      this.kit.add('white', new THREE.LatheGeometry([[0.05, 0], [0.05, -0.015], [0.018, -0.07]].map(([a, c]) => new THREE.Vector2(a, c)).reverse(), 24).translate(cx, top, cz), undefined, { zone, layer });
      this.kit.add('white', new THREE.LatheGeometry(fan().body.map(([a, c]) => new THREE.Vector2(a, c)).reverse(), 28).translate(cx, y - 0.02, cz), undefined, { zone, layer });
      this.fans.push({ x: cx, y, z: cz, layer, zone });
      // Two wall lights carry the evening light, so the blades throw no flickering shadow.
      for (const s of [-1, 1]) {
        const [lx, lz] = r.w >= r.d ? [cx + s * r.w * 0.3, cz] : [cx, cz + s * r.d * 0.3];
        this.kit.add('lamp', cylinder(0.085, 0.085, 0.012, 28).translate(lx, top - 0.006, lz), undefined, { zone, layer });
        this.kit.add('white', new THREE.TorusGeometry(0.09, 0.008, 10, 32).rotateX(Math.PI / 2).translate(lx, top - 0.004, lz), undefined, { zone, layer });
        lamp(lx, top - 0.09, lz, 0.8, 0.07);
      }
    } else {
      this.kit.add('lamp', cylinder(0.12, 0.13, 0.035, 32).translate(cx, top - 0.018, cz), undefined, { zone, layer });
      lamp(cx, top - 0.12, cz, r.w * r.d > 8 ? 1.2 : 0.75, 0.09);
    }
  }

  private furnish(r: Room) {
    if (isOpen(r.kind) && r.kind !== 'veranda') return;
    const items = furnish(r, this.b);
    const z = r.floor ? FLOOR_1 + 0.02 : 0;
    const layer = this.layer(r.id);
    const want = (n: ModelName, m: THREE.Matrix4, zone: string, l: string) => this.placed.push({ n, m, zone, layer: l });
    const pen = (x: number, y: number, up: number, turn: number) => new Pen(this.kit, new THREE.Matrix4().makeRotationY((-turn * Math.PI) / 2).setPosition(this.X(x), z + up, this.Z(y)), r.id, layer, want);
    items.forEach((f: Furniture, i) => {
      drawFurniture(pen(f.x, f.y, 0, f.turn), f, i + 1);
      if (f.item === 'shower') return;
      const [fw, fd] = f.turn % 2 ? [f.d, f.w] : [f.w, f.d];
      this.solids.push({ x: f.x - fw / 2, y: f.y - fd / 2, w: fw, d: fd, z0: z, z1: z + 1 });
    });
    const top = this.topOf(r).top - z;
    const { solid } = dress(r, this.b, items, this.here, pen, this.kit, z, top, layer, (x, y) => [this.X(x), this.Z(y)]);
    for (const q of solid) this.solids.push({ ...q, z0: z, z1: z + 1 });
  }

  private future() {
    const { p, b } = this;
    const boxes: { r: Rect; z: number; h: number }[] = p.rooms.filter((r) => !this.here(r.id)).map((r) => ({ r, z: r.floor ? FLOOR_1 : GROUND + 0.02, h: r.floor ? 3 : 2.9 }));
    if (p.slab && !this.slabHere && !p.rooms.some((r) => r.floor === 1)) boxes.push(...b.slab.map((r) => ({ r, z: WALL.height, h: WALL.slab })));
    for (const { r, z, h } of boxes) {
      const g = new THREE.BoxGeometry(r.w - 0.04, h, r.d - 0.04);
      const fill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: COLOR.later, transparent: true, opacity: 0.1, depthWrite: false }));
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineDashedMaterial({ color: COLOR.later, dashSize: 0.22, gapSize: 0.14 }));
      lines.computeLineDistances();
      for (const o of [fill, lines]) {
        o.position.set(this.X(r.x + r.w / 2), z + h / 2, this.Z(r.y + r.d / 2));
        this.later.add(o);
      }
    }
  }
}
