import * as THREE from 'three';
import { footprint, type Furniture, limitsOf } from '../house/furnish';
import type { Building, Rect, Wall } from '../house/geometry';
import type { Room } from '../house/types';
import { cylinder, folds, type Kit, lathe, rounded } from './kit';
import { albedoOf } from './materials';
import type { Pen } from './furniture';

type Side = { w: Wall; into: 1 | -1 };
const hit = (a: Rect, c: Rect, m = 0) => a.x < c.x + c.w + m && c.x < a.x + a.w + m && a.y < c.y + c.d + m && c.y < a.y + a.d + m;

export interface Dressing {
  /** Extra things a person cannot walk through. */
  solid: Rect[];
}

/**
 * The small things that make a room feel lived in: curtains, pictures, a rug, plants, bedside tables and lights.
 * They only use space that the furniture rules leave over, so the plan stays the same.
 */
export function dress(r: Room, b: Building, items: Furniture[], here: (id: string) => boolean, pen: (x: number, y: number, z: number, turn: number) => Pen, kit: Kit, base: number, top: number, layer: string, at: (x: number, y: number) => [number, number]): Dressing {
  const q = limitsOf(r, b);
  const { free } = q;
  const taken = items.map(footprint);
  const solid: Rect[] = [];
  const zone = r.id;
  const sides: Side[] = b.walls.filter((w) => w.floor === r.floor && (w.a === r.id || w.b === r.id)).map((w) => ({ w, into: w.b === r.id ? 1 : -1 }));
  /** A place on a wall in the room: along the wall, away from it, and the turn that faces the room. */
  const onWall = ({ w, into }: Side, along: number, off: number): [number, number, number] =>
    w.dir === 'h' ? [along, w.line + into * off, into > 0 ? 0 : 2] : [w.line + into * off, along, into > 0 ? 3 : 1];
  const face = 0.115;

  // Curtains on a rod, drawn open so the daylight still comes in.
  if (['living', 'bedroom', 'dining'].includes(r.kind))
    for (const s of sides)
      for (const o of s.w.openings) {
        if (o.kind !== 'window' || !here(o.room) || o.sill > 1.2) continue;
        const c = s.w.from + o.at;
        const [lo, hi] = s.w.dir === 'h' ? [free.x, free.x + free.w] : [free.y, free.y + free.d];
        const rod = [Math.max(lo + 0.02, c - o.width / 2 - 0.24), Math.min(hi - 0.02, c + o.width / 2 + 0.24)];
        const [x, y, turn] = onWall(s, (rod[0] + rod[1]) / 2, face + 0.075);
        const p = pen(x, y, 0, turn);
        const long = rod[1] - rod[0];
        const high = o.head + 0.16;
        p.add('brass', cylinder(0.011, 0.011, long, 12), [0, high, 0], [0, 0, Math.PI / 2]);
        for (const e of [-1, 1]) {
          p.add('brass', new THREE.SphereGeometry(0.02, 14, 10), [(e * long) / 2, high, 0]);
          const wide = Math.min(0.34, o.width * 0.24);
          const along = c + (e * (o.width / 2 + 0.03));
          const spot = Math.max(rod[0] + wide / 2, Math.min(rod[1] - wide / 2, along));
          const [wx, wy] = onWall(s, spot, face + 0.12);
          const near = { x: wx - 0.2, y: wy - 0.2, w: 0.4, d: 0.4 };
          const low = taken.some((t) => hit(near, t)) ? o.sill - 0.14 : 0.03;
          // The pen's x runs along the wall. On two of the four walls it runs the other way.
          const dir = turn === 0 || turn === 1 ? 1 : -1;
          const local = (spot - (rod[0] + rod[1]) / 2) * dir;
          p.add('curtain', folds(wide, high - low - 0.01, 4, 0.034, along), [local, (high + low) / 2, 0]);
        }
      }

  const sofa = items.find((f) => f.item === 'sofa');
  const bed = items.find((f) => f.item === 'bed');
  const coffee = items.find((f) => f.item === 'coffee');

  // Pictures: above the sofa or the bed, or on the longest empty wall.
  if (['living', 'bedroom', 'dining'].includes(r.kind)) {
    const bare = (s: Side, along: number, w: number) => along - w / 2 > s.w.from + 0.25 && along + w / 2 < s.w.to - 0.25 && s.w.openings.every((o) => Math.abs(s.w.from + o.at - along) > o.width / 2 + w / 2 + 0.12);
    const hang = (s: Side, along: number, high: number, wide: boolean) => {
      const [x, y, turn] = onWall(s, along, s.w.a && s.w.b && here(s.w.a) && here(s.w.b) ? 0.068 : face);
      const p = pen(x, y, 0, turn);
      const [w, h] = wide ? [1, 0.7] : [0.46, 0.62];
      for (const e of [-1, 1]) {
        p.box('oak', (e * (w - 0.022)) / 2, high - h / 2, 0.014, 0.022, h, 0.028, 0.003);
        p.box('oak', 0, high + (e * (h - 0.022)) / 2 - 0.011, 0.014, w, 0.022, 0.028, 0.003);
      }
      p.box('white', 0, high - h / 2 + 0.01, 0.006, w - 0.03, h - 0.02, 0.008, 0);
      p.add((['artA', 'artB', 'artC'] as const)[art++ % 3], new THREE.PlaneGeometry(w - 0.2, h - 0.18), [0, high, 0.0115], undefined, undefined, false);
    };
    let art = (r.id.charCodeAt(r.id.length - 1) + r.id.length) % 3;
    let done = false;
    for (const f of [sofa, bed]) {
      if (!f || done) continue;
      const s = sides.find(({ w, into }) => (w.dir === 'h') === (f.turn % 2 === 0) && Math.abs((w.dir === 'h' ? f.y : f.x) - into * (f.d / 2) - w.line) < 0.4 && (f.turn === 0 || f.turn === 3 ? into > 0 : into < 0));
      const along = f.turn % 2 ? f.y : f.x;
      if (!s || !bare(s, along, 0.8)) continue;
      if (f === sofa) hang(s, along, 1.62, true);
      else for (const e of [-0.27, 0.27]) hang(s, along + e, 1.62, false);
      done = true;
    }
    const spare = sides.filter((s) => s.w.to - s.w.from > 1.6).map((s) => ({ s, along: (s.w.from + s.w.to) / 2 })).filter(({ s, along }) => {
      const [x, y] = onWall(s, along, 0.3);
      return bare(s, along, 0.8) && !items.some((f) => ['wardrobe', 'tv', 'sofa', 'bed', 'shelf'].includes(f.item) && hit({ x: x - 0.5, y: y - 0.5, w: 1, d: 1 }, footprint(f)));
    });
    if (spare[0]) hang(spare[0].s, spare[0].along, 1.58, r.kind !== 'bedroom');
  }

  if (coffee && sofa) {
    const [w, d] = coffee.turn % 2 ? [1.6, 2.2] : [2.2, 1.6];
    const x0 = Math.max(free.x + 0.05, coffee.x - w / 2);
    const x1 = Math.min(free.x + free.w - 0.05, coffee.x + w / 2);
    const y0 = Math.max(free.y + 0.05, coffee.y - d / 2);
    const y1 = Math.min(free.y + free.d - 0.05, coffee.y + d / 2);
    const [a, c] = at((x0 + x1) / 2, (y0 + y1) / 2);
    const m = new THREE.Matrix4().makeTranslation(a, base, c);
    kit.add('rugEdge', rounded(x1 - x0, 0.012, y1 - y0, 0.005, 2).translate(0, 0.006, 0), m, { zone, layer });
    kit.add('rug', rounded(x1 - x0 - 0.07, 0.016, y1 - y0 - 0.07, 0.006, 2).translate(0, 0.008, 0), m, { zone, layer });
    kit.block(albedoOf('rug'), a - (x1 - x0) / 2, base, c - (y1 - y0) / 2, x1 - x0, 0.016, y1 - y0);
  }

  // A bedside table with a lamp where the corner beside the bed is free.
  if (bed)
    for (const e of [-1, 1]) {
      const along: [number, number] = bed.turn % 2 ? [0, 1] : [1, 0];
      const back: Record<number, [number, number]> = { 0: [0, -1], 1: [1, 0], 2: [0, 1], 3: [-1, 0] };
      const [bx, by] = back[bed.turn];
      const x = bed.x + along[0] * e * (bed.w / 2 + 0.24) + bx * (bed.d / 2 - 0.2);
      const y = bed.y + along[1] * e * (bed.w / 2 + 0.24) + by * (bed.d / 2 - 0.2);
      const me = { x: x - 0.21, y: y - 0.2, w: 0.42, d: 0.4 };
      if (me.x < free.x - 0.02 || me.y < free.y - 0.02 || me.x + me.w > free.x + free.w + 0.02 || me.y + me.d > free.y + free.d + 0.02) continue;
      if (taken.some((t) => hit(me, t, -0.01)) || q.doors.some((t) => hit(me, t)) || q.arrivals.some((t) => hit(me, t))) continue;
      const p = pen(x, y, 0, bed.turn);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add('walnut', cylinder(0.014, 0.01, 0.16, 12), [sx * 0.15, 0.08, sz * 0.14]);
      p.box('walnut', 0, 0.15, 0, 0.42, 0.34, 0.37, 0.008);
      p.box('oak', 0, 0.325, 0.18, 0.4, 0.145, 0.014, 0.004);
      p.box('oak', 0, 0.168, 0.18, 0.4, 0.145, 0.014, 0.004);
      for (const h of [0.395, 0.24]) p.add('brass', new THREE.SphereGeometry(0.011, 12, 10), [0, h, 0.195]);
      p.turned('ceramic', [[0, 0], [0.05, 0], [0.065, 0.05], [0.055, 0.12], [0.015, 0.155], [0.012, 0.2], [0, 0.2]], 0.02, 0.49, -0.05);
      p.add('lamp', lathe([[0.075, 0.17], [0.11, 0]], 32), [0.02, 0.68, -0.05]);
      p.add('lamp', lathe([[0.108, 0], [0.073, 0.17]], 32), [0.02, 0.68, -0.05]);
      p.shade('walnut', 0, 0.12, 0, 0.42, 0.37, 0.37);
      taken.push(me);
      solid.push(me);
    }

  // A tall plant in a free corner near daylight.
  if (['living', 'dining', 'veranda'].includes(r.kind)) {
    const i = 0.32;
    const corners = [[free.x + i, free.y + i], [free.x + free.w - i, free.y + i], [free.x + i, free.y + free.d - i], [free.x + free.w - i, free.y + free.d - i]]
      .filter(([x, y]) => {
        const me = { x: x - 0.26, y: y - 0.26, w: 0.52, d: 0.52 };
        return !taken.some((t) => hit(me, t, 0.04)) && !q.doors.some((t) => hit(me, t)) && !q.arrivals.some((t) => hit(me, t));
      })
      .map(([x, y]) => ({ x, y, d: Math.min(9, ...q.windows.map((w) => Math.hypot(w.rect.x + w.rect.w / 2 - x, w.rect.y + w.rect.d / 2 - y))) }))
      .sort((a, c) => a.d - c.d);
    if (corners[0]) {
      const { x, y } = corners[0];
      const p = pen(x, y, 0, 0);
      p.model('plant-floor-tall', 0, 0, 0, x * 3 + y, r.kind === 'veranda' ? 0.85 : 1);
      p.shade('terrazzo', 0, 0, 0, 0.3, 0.3, 0.3);
      solid.push({ x: x - 0.18, y: y - 0.18, w: 0.36, d: 0.36 });
    }
  }

  const table = items.find((f) => f.item === 'dining');
  if (table) {
    const p = pen(table.x, table.y, 0, table.turn);
    const h = Math.min(top - 0.5, 1.72);
    p.add('black', cylinder(0.004, 0.004, top - h - 0.18, 8), [0, (top + h + 0.18) / 2, 0]);
    p.turned('black', [[0, 0.02], [0.05, 0.02], [0.05, 0], [0, 0]], 0, top - 0.021, 0);
    p.turned('brass', [[0, 0.2], [0.03, 0.2], [0.05, 0.17], [0.14, 0.1], [0.19, 0], [0.186, 0], [0.135, 0.095], [0.045, 0.16], [0, 0.17]], 0, h, 0, undefined, 40);
    p.add('lamp', new THREE.SphereGeometry(0.045, 20, 16), [0, h + 0.08, 0]);
  }
  return { solid };
}

/** Heights and places of the ceiling lights, which the light calculation uses in the evening. */
export function fan(): { blades: THREE.BufferGeometry; body: [number, number][] } {
  const list: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.PlaneGeometry(1, 1, 10, 2);
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const t = p.getX(j) + 0.5;
      const s = p.getY(j) * 2;
      const half = 0.044 + 0.024 * Math.sin(Math.PI * Math.min(1, t * 1.05));
      p.setXYZ(j, 0.1 + t * 0.56, s * half * 0.22, s * half);
    }
    g.computeVertexNormals();
    list.push(g.rotateY((i * Math.PI * 2) / 3));
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const g of list) {
    const at = pos.length / 3;
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
    uv.push(...(g.attributes.uv.array as Float32Array));
    for (const k of g.index!.array) idx.push(at + k);
    g.dispose();
  }
  const blades = new THREE.BufferGeometry();
  blades.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  blades.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  blades.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  blades.setIndex(idx);
  return { blades, body: [[0, 0.075], [0.075, 0.07], [0.105, 0.035], [0.105, 0.01], [0.085, -0.01], [0, -0.01]] };
}
