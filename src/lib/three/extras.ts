import * as THREE from 'three';
import { type Building, isOpen, type Opening, overlap, type Rect, roofHeight, underSlab, type Wall, WALL } from '../house/geometry';
import type { Project, Room } from '../house/types';
import { GROUND, type Solid } from '../house/walk';
import { cylinder, folds, type Kit, lathe, rounded, tube } from './kit';
import type { Lamp } from './light/bake';
import type { Look } from './materials';
import type { ModelName } from './models';

type V3 = [number, number, number];

export interface Around {
  kit: Kit;
  p: Project;
  b: Building;
  /** Rooms that stand in this stage. */
  rooms: Room[];
  slabHere: boolean;
  front: { x: number; y: number } | undefined;
  here: (id: string) => boolean;
  layer: (id: string) => string;
  X: (x: number) => number;
  Z: (y: number) => number;
  place: (n: ModelName, x: number, y: number, z: number, turn: number, size: number, zone: string, layer?: string) => void;
  solids: Solid[];
  lamps: Lamp[];
  /** Ground that something already stands on. */
  taken: Rect[];
}

/** The things around a home that make it a home: shades, lamps by the doors, a water tank, pots, a washing line and a bicycle. */
export function extras(a: Around) {
  const { kit, p, b, X, Z } = a;
  const zone = 'out';
  const warm: V3 = [1, 0.74, 0.46];
  const stairs = b.stairs;

  /** Puts shapes on a wall. x runs along the wall, y is up and z points outwards. */
  const onWall = (w: Wall, o: Opening, out: 1 | -1) => {
    const c = w.from + o.at;
    const face = w.line + (out * WALL.outer) / 2;
    const turn = w.dir === 'h' ? (out > 0 ? 0 : Math.PI) : out > 0 ? Math.PI / 2 : -Math.PI / 2;
    return new THREE.Matrix4().makeRotationY(turn).setPosition(X(w.dir === 'h' ? c : face), 0, Z(w.dir === 'h' ? face : c));
  };

  for (const w of b.walls) {
    if (w.floor) continue;
    const near = [w.a, w.b].map((id) => a.rooms.find((r) => r.id === id));
    if (!!near[0] === !!near[1]) continue;
    const out = near[0] ? 1 : -1;
    const room = (near[0] ?? near[1])!;
    if (isOpen(room.kind)) continue;
    // A veranda that comes later will cover this wall.
    const later = p.rooms.some((r) => r.id === (near[0] ? w.b : w.a));
    for (const o of w.openings) {
      if (!a.here(o.room) || later) continue;
      const layer = a.layer(o.room);
      const m = onWall(w, o, out);
      const put = (k: Look, g: THREE.BufferGeometry, x: number, y: number, z: number, tint?: string) => kit.add(k, g, m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)), { zone, layer, tint });
      const door = o.kind === 'door';
      // A concrete shade keeps sun and rain off. Where a roof hangs over the wall, it already does that.
      const hangs = w.dir === 'h' && !(a.slabHere && underSlab(p, room.id));
      const beside = stairs && a.slabHere && Math.abs((w.dir === 'v' ? w.line : w.from + o.at) - stairs.x - stairs.w / 2) < 1.2;
      if ((door || o.sill < 1.2) && !beside && (!hangs || door)) {
        const [deep, wide, high] = [door ? 0.85 : 0.5, o.width + (door ? 0.7 : 0.4), o.head + 0.13];
        const c = w.from + o.at;
        const x0 = w.dir === 'h' ? c - wide / 2 : out > 0 ? w.line + WALL.outer / 2 : w.line - WALL.outer / 2 - deep;
        const y0 = w.dir === 'h' ? (out > 0 ? w.line + WALL.outer / 2 : w.line - WALL.outer / 2 - deep) : c - wide / 2;
        const [ww, dd] = w.dir === 'h' ? [wide, deep] : [deep, wide];
        kit.box('slab', X(x0), high, Z(y0), ww, 0.09, dd, { size: 0.16, layer });
      }
      if (!door) continue;
      // A lamp on both sides of the front door, one beside the others.
      const main = o.role === 'front';
      for (const s of main ? [-1, 1] : [1]) {
        const x = s * (o.width / 2 + 0.3);
        if (Math.abs(w.from + o.at + x * (w.dir === 'h' ? out : -out) - (w.from + w.to) / 2) > (w.to - w.from) / 2 - 0.05) continue;
        put('iron', rounded(0.1, 0.17, 0.02, 0.006, 2), x, 1.94, 0.01);
        put('iron', tube([[0, 0, 0.01], [0, 0.03, 0.07], [0, 0.0, 0.12]], 0.008, 8), x, 1.98, 0);
        put('iron', cylinder(0.035, 0.066, 0.035, 20), x, 1.985, 0.12);
        put('lamp', cylinder(0.047, 0.038, 0.13, 20), x, 1.9, 0.12);
        put('iron', cylinder(0.042, 0.042, 0.014, 20), x, 1.828, 0.12);
        const q = new THREE.Vector3(x, 1.86, 0.24).applyMatrix4(m);
        a.lamps.push({ p: [q.x, q.y, q.z], color: warm.map((v) => v * (main ? 0.1 : 0.12)) as V3, r: 0.05 });
      }
      // A mat on the step, and a plant in a clay pot on each side of the front door.
      put('rugEdge', rounded(Math.min(0.75, o.width - 0.15), 0.018, 0.3, 0.006, 2), 0, GROUND + 0.209, 0.2);
      if (main) for (const s of [-1, 1]) {
        const x = s * (o.width / 2 + 0.62);
        const at = new THREE.Vector3(x, 0, 0.42).applyMatrix4(m);
        const [px, py] = [at.x + p.plot.w / 2, at.z + p.plot.d / 2];
        if (p.rooms.some((r) => !r.floor && overlap({ x: px - 0.2, y: py - 0.2, w: 0.4, d: 0.4 }, r) > 0.001)) continue;
        put('pot', lathe([[0, 0], [0.115, 0], [0.135, 0.02], [0.185, 0.3], [0.2, 0.3], [0.2, 0.35], [0.175, 0.35], [0.165, 0.31], [0, 0.31]], 32), x, GROUND, 0.42);
        a.place('bush', px, py, GROUND + 0.27, s * 1.3, 0.4, zone, layer);
        a.solids.push({ x: px - 0.18, y: py - 0.18, w: 0.36, d: 0.36, z0: GROUND, z1: GROUND + 0.7 });
      }
    }
  }

  // Free ground around the house, where the bigger things stand. Later rooms keep their place.
  const { w: W, d: D } = p.plot;
  const blocked = (r: Rect, m: number) => {
    const q = { x: r.x - m, y: r.y - m, w: r.w + 2 * m, d: r.d + 2 * m };
    return r.x < 0.35 || r.y < 0.35 || r.x + r.w > W - 0.35 || r.y + r.d > D - 0.35 || p.rooms.some((o) => !o.floor && overlap(o, q) > 0) || (!!stairs && overlap(stairs, q) > 0) || a.taken.some((o) => overlap(o, q) > 0);
  };
  const doors = b.walls.filter((w) => !w.floor).flatMap((w) => w.openings.filter((o) => o.kind === 'door' && o.role !== 'inside').map((o) => (w.dir === 'h' ? { x: w.from + o.at, y: w.line } : { x: w.line, y: w.from + o.at })));
  const find = (w: number, d: number, m: number, score: (x: number, y: number) => number): { x: number; y: number } | null => {
    let best: { x: number; y: number; s: number } | null = null;
    for (let y = 0.4; y + d < D - 0.35; y += 0.25)
      for (let x = 0.4; x + w < W - 0.35; x += 0.25) {
        const r = { x, y, w, d };
        if (blocked(r, m) || doors.some((q) => Math.hypot(q.x - x - w / 2, q.y - y - d / 2) < 1.25 + Math.max(w, d) / 2)) continue;
        if (a.front && x < a.front.x + 0.9 && x + w > a.front.x - 0.9 && y + d > b.bounds.y + b.bounds.d) continue;
        const s = score(x + w / 2, y + d / 2);
        if (!best || s > best.s) best = { x, y, s };
      }
    if (best) a.taken.push({ x: best.x, y: best.y, w, d });
    return best;
  };
  const wet = a.rooms.filter((r) => !r.floor && (r.kind === 'bathroom' || r.kind === 'kitchen'));
  const near = wet[0] ?? a.rooms[0];
  if (!near) return;
  const solid = (r: Rect, high: number) => a.solids.push({ ...r, z0: GROUND, z1: GROUND + high });

  // The black water tank on its concrete stand, behind the house and close to the kitchen and bathroom.
  const tank = find(1.3, 1.3, 0.25, (x, y) => -Math.hypot(x - near.x - near.w / 2, y - near.y) - y * 0.25);
  if (tank) {
    const [cx, cy, high] = [tank.x + 0.65, tank.y + 0.65, 3.3];
    const put = (k: Look, g: THREE.BufferGeometry, x: number, y: number, z: number) => kit.add(k, g.translate(X(cx) + x, y, Z(cy) + z), undefined, { zone });
    for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) {
      kit.box('slab', X(cx + x) - 0.09, GROUND - 0.02, Z(cy + y) - 0.09, 0.18, high, 0.18, { size: 0.3, skip: ['bottom', 'top'] });
      solid({ x: cx + x - 0.1, y: cy + y - 0.1, w: 0.2, d: 0.2 }, 2);
    }
    kit.box('slab', X(cx) - 0.55, GROUND + 1.55, Z(cy) - 0.55, 1.1, 0.12, 0.1, { size: 0.3 });
    kit.box('slab', X(cx) - 0.55, GROUND + 1.55, Z(cy) + 0.45, 1.1, 0.12, 0.1, { size: 0.3 });
    kit.box('slab', X(cx) - 0.7, GROUND + high - 0.02, Z(cy) - 0.7, 1.4, 0.13, 1.4, { size: 0.25 });
    const top = GROUND + high + 0.11;
    const side: [number, number][] = [[0, 0], [0.5, 0], [0.545, 0.03]];
    for (let i = 0; i < 7; i++) side.push([0.55, 0.06 + i * 0.13], [0.55, 0.11 + i * 0.13], [0.53, 0.125 + i * 0.13], [0.53, 0.165 + i * 0.13]);
    side.push([0.54, 0.99], [0.44, 1.12], [0.24, 1.2], [0.24, 1.27], [0, 1.28]);
    put('tank', lathe(side, 44), 0, top, 0);
    put('white', cylinder(0.02, 0.02, high + 0.1, 10), 0.6, GROUND + (high + 0.1) / 2, 0.36);
    put('white', cylinder(0.02, 0.02, 0.14, 10).rotateZ(Math.PI / 2), 0.55, top + 0.06, 0.36);
  }

  // Rain pipes from the gutters to the ground.
  for (const r of a.rooms) {
    if (r.floor || isOpen(r.kind) || (a.slabHere && underSlab(p, r.id))) continue;
    for (const side of [-1, 1] as const) {
      const y = side < 0 ? r.y : r.y + r.d;
      const x = r.x + r.w - 0.16;
      const free = !p.rooms.some((o) => o.id !== r.id && !o.floor && overlap({ x: x - 0.1, y: side < 0 ? y - 0.7 : y, w: 0.2, d: 0.7 }, o) > 0.001);
      if (!free) continue;
      const wall = Z(y) + side * (WALL.outer / 2 + 0.045);
      const eave = roofHeight(b, 0, y + side * 0.55);
      // The roof hangs about half a metre over the wall.
      kit.add('white', tube([[X(x), eave - 0.03, Z(y) + side * 0.62], [X(x), eave - 0.16, Z(y) + side * 0.6], [X(x), eave - 0.42, wall], [X(x), eave - 0.6, wall], [X(x), GROUND + 0.2, wall]], 0.035, 12), undefined, { zone, layer: a.layer(r.id) });
      for (const v of [0.5, 1.7]) kit.add('white', rounded(0.1, 0.03, 0.05, 0.004, 2).translate(X(x), v, wall), undefined, { zone, layer: a.layer(r.id) });
    }
  }

  // Washing on a line behind the house.
  const line = find(3.2, 0.9, 0.3, (x, y) => -y * 1.2 - Math.abs(x - near.x) * 0.15);
  if (line) {
    const [x0, x1, y, z] = [line.x + 0.1, line.x + 3.1, line.y + 0.45, GROUND + 1.72];
    for (const x of [x0, x1]) {
      kit.add('metal', cylinder(0.022, 0.022, 1.78, 12).translate(X(x), GROUND + 0.87, Z(y)), undefined, { zone });
      kit.add('metal', cylinder(0.016, 0.016, 0.6, 10).rotateX(Math.PI / 2).translate(X(x), z, Z(y)), undefined, { zone });
      solid({ x: x - 0.05, y: y - 0.3, w: 0.1, d: 0.6 }, 1.8);
    }
    const sag = (t: number) => z - 0.1 * 4 * t * (1 - t);
    for (const dy of [-0.26, 0.26]) kit.add('white', tube([0, 0.25, 0.5, 0.75, 1].map((t) => [X(x0 + (x1 - x0) * t), sag(t), Z(y + dy)] as V3), 0.004, 6), undefined, { zone });
    const cloth: [Look, number, number, number, number][] = [['sheet', 0.27, 1.05, 1.15, -0.26], ['throw', 0.66, 0.5, 0.66, -0.26], ['cushionA', 0.86, 0.42, 0.6, -0.26], ['cushionB', 0.24, 0.48, 0.62, 0.26], ['sheet', 0.47, 0.62, 0.8, 0.26], ['sofa', 0.76, 0.7, 0.95, 0.26]];
    cloth.forEach(([k, t, w, h, dy], i) => {
      // Cloth is seen from both sides, so it is drawn twice.
      for (const s of [0, Math.PI]) kit.add(k, folds(w, h, Math.max(2, Math.round(w * 4)), 0.022, i).rotateY(s).translate(X(x0 + (x1 - x0) * t), sag(t) - h / 2 + 0.01, Z(y + dy) + (s ? -0.003 : 0.003)), undefined, { zone });
      for (const e of [-0.42, 0.42]) kit.add('oak', rounded(0.014, 0.07, 0.02, 0.003, 2).translate(X(x0 + (x1 - x0) * t) + w * e, sag(t) + 0.015, Z(y + dy)), undefined, { zone });
    });
  }

  // A bicycle leaning beside the house, towards the road.
  const bike = find(1.75, 0.55, 0.06, (x, y) => -Math.hypot(x - (a.front?.x ?? W / 2), (y - b.bounds.y - b.bounds.d) * 1.6));
  if (bike) {
    const m = new THREE.Matrix4().makeRotationZ(0).multiply(new THREE.Matrix4().makeTranslation(X(bike.x + 0.87), GROUND + 0.01, Z(bike.y + 0.28))).multiply(new THREE.Matrix4().makeRotationX(-0.1));
    const put = (k: Look, g: THREE.BufferGeometry) => kit.add(k, g, m, { zone });
    const R = 0.335;
    const [rear, crank, seat, head, fork]: V3[] = [[-0.52, R, 0], [-0.06, 0.29, 0], [-0.2, 0.78, 0], [0.33, 0.82, 0], [0.53, R, 0]];
    for (const c of [rear, fork]) {
      put('black', new THREE.TorusGeometry(R - 0.016, 0.017, 10, 44).translate(...c));
      put('metal', new THREE.TorusGeometry(R - 0.042, 0.008, 8, 44).translate(...c));
      put('metal', cylinder(0.018, 0.018, 0.09, 12).rotateX(Math.PI / 2).translate(...c));
      for (let i = 0; i < 14; i++) put('metal', cylinder(0.0014, 0.0014, R - 0.05, 4).translate(0, (R - 0.05) / 2, 0).rotateZ((i / 14) * Math.PI * 2).translate(...c));
    }
    const bar = (q: V3, r: V3, t = 0.015, k: Look = 'throw') => put(k, tube([q, [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2, (q[2] + r[2]) / 2], r], t, 10));
    bar(rear, crank, 0.011); bar(rear, seat, 0.01); bar(crank, seat); bar(crank, [0.35, 0.72, 0]); bar(seat, head); bar([0.31, 0.88, 0], [0.36, 0.7, 0], 0.018); bar([0.36, 0.7, 0], fork, 0.012);
    bar(seat, [-0.225, 0.9, 0], 0.012, 'metal');
    put('black', rounded(0.26, 0.05, 0.13, 0.022, 3).translate(-0.22, 0.925, 0));
    bar([0.31, 0.88, 0], [0.29, 0.97, 0], 0.012, 'metal');
    put('metal', tube([[0.2, 0.96, -0.27], [0.3, 0.99, -0.16], [0.3, 0.98, 0], [0.3, 0.99, 0.16], [0.2, 0.96, 0.27]], 0.011, 10));
    for (const s of [-1, 1]) put('black', cylinder(0.016, 0.016, 0.11, 12).rotateX(Math.PI / 2).translate(0.2, 0.96, s * 0.24));
    put('metal', cylinder(0.085, 0.085, 0.006, 28).rotateX(Math.PI / 2).translate(-0.06, 0.29, 0.045));
    put('black', tube([[-0.06, 0.375, 0.045], [-0.52, 0.375, 0.045]], 0.005, 6));
    put('black', tube([[-0.06, 0.205, 0.045], [-0.52, 0.297, 0.045]], 0.005, 6));
    for (const s of [-1, 1]) {
      bar([-0.06, 0.29, s * 0.05], [-0.06 + s * 0.12, 0.29 - s * 0.12, s * 0.06], 0.009, 'metal');
      put('black', rounded(0.09, 0.02, 0.07, 0.006, 2).translate(-0.06 + s * 0.12, 0.29 - s * 0.12, s * 0.1));
    }
    // A wire basket in front.
    for (let i = 0; i < 4; i++) put('metal', new THREE.TorusGeometry(0.115 + i * 0.008, 0.003, 6, 30).rotateX(Math.PI / 2).translate(0.52, 0.72 + i * 0.065, 0));
    for (let i = 0; i < 16; i++) { const q = (i / 16) * Math.PI * 2; put('metal', cylinder(0.002, 0.002, 0.2, 4).translate(0.52 + Math.cos(q) * 0.127, 0.82, Math.sin(q) * 0.127)); }
    solid({ x: bike.x, y: bike.y + 0.1, w: 1.75, d: 0.35 }, 1);
  }

  // Two low garden lamps show the way from the gate in the evening.
  if (a.front) for (const y of [Math.min(D - 0.5, b.bounds.y + b.bounds.d + 1.5), D - 0.7]) {
    const x = Math.min(W - 0.4, a.front.x + 0.85);
    if (y < b.bounds.y + b.bounds.d + 1.2 || blocked({ x: x - 0.06, y: Math.min(y, D - 0.5) - 0.06, w: 0.12, d: 0.12 }, 0.05)) continue;
    kit.add('iron', cylinder(0.035, 0.04, 0.42, 16).translate(X(x), GROUND + 0.21, Z(y)), undefined, { zone });
    kit.add('lamp', cylinder(0.05, 0.05, 0.08, 20).translate(X(x), GROUND + 0.46, Z(y)), undefined, { zone });
    kit.add('iron', cylinder(0.075, 0.08, 0.02, 24).translate(X(x), GROUND + 0.51, Z(y)), undefined, { zone });
    a.lamps.push({ p: [X(x), GROUND + 0.62, Z(y)], color: warm.map((v) => v * 0.05) as V3, r: 0.05 });
  }
}
