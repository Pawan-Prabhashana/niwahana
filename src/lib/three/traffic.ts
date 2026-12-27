import * as THREE from 'three';
import { dice, laneOf } from './garden';
import { cylinder, Kit, rounded } from './kit';
import type { Daylight } from './light/bake';
import type { Look, Materials } from './materials';

/**
 * Life on the lane: three-wheelers and cars that drive past on the left, with turning wheels, a shadow that follows
 * the sun and headlights in the evening, and a few birds in the day. It is only for atmosphere.
 */

type P2 = [number, number];
interface Vehicle {
  body: THREE.Group;
  wheels: { o: THREE.Object3D; r: number }[];
  /** Length, width and height, for the shadow and for keeping a distance. */
  size: [number, number, number];
  kit: Kit[];
  shadow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  pool: THREE.Mesh;
  dir: 1 | -1;
  x: number;
  speed: number;
  wish: number;
  bob: number;
}

const END = 82;

/** A flat outline made solid across the vehicle, narrower towards the top as real cabins are. */
function slab(p: P2[], wide: number, soft: number, lean = 0, from = 0) {
  const s = new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: wide - 2 * soft, bevelEnabled: true, bevelSize: soft, bevelThickness: soft, bevelOffset: -soft, bevelSegments: 4, curveSegments: 14 }).translate(0, 0, -wide / 2 + soft);
  if (lean) {
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) q.setZ(i, q.getZ(i) * (1 - Math.max(0, q.getY(i) - from) * lean));
    g.computeVertexNormals();
  }
  return g;
}
/** An outline along the bottom of a car, going around its wheels. */
const arch = (x: number, r: number, y: number, n = 10): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * (1 - i / n); return [x + Math.cos(a) * r, y + Math.sin(a) * r * 0.98] as P2; });

function wheel(kit: Kit, r: number, wide: number) {
  const o = { zone: 'out' };
  kit.add('black', new THREE.LatheGeometry([[r * 0.62, -wide / 2], [r * 0.93, -wide / 2], [r, -wide * 0.32], [r, wide * 0.32], [r * 0.93, wide / 2], [r * 0.62, wide / 2]].map(([a, b]) => new THREE.Vector2(a, b)), 36).rotateX(Math.PI / 2), undefined, o);
  kit.add('metal', cylinder(r * 0.64, r * 0.64, wide * 0.7, 30).rotateX(Math.PI / 2), undefined, o);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) kit.add('black', rounded(r * 0.16, r * 0.36, 0.012, 0.004, 2).translate(0, r * 0.38, (s * wide * 0.72) / 2).rotateZ((i * Math.PI * 2) / 5), undefined, o);
}

/** Someone at the handlebar or the steering wheel, seen from outside. */
function driver(kit: Kit, x: number, y: number, z: number, shirt: string, reach: number) {
  const o = { zone: 'out' };
  const body = new THREE.Matrix4().makeTranslation(x, y, z);
  kit.add('paint', new THREE.CapsuleGeometry(0.17, 0.3, 8, 18).scale(0.8, 1, 1.15).translate(0, 0.27, 0), body, { ...o, tint: shirt });
  kit.add('skin', new THREE.SphereGeometry(0.105, 22, 18).scale(1, 1.18, 0.92).translate(0.03, 0.74, 0), body, o);
  kit.add('black', new THREE.SphereGeometry(0.113, 22, 14, 0, 6.3, 0, 1.45).scale(1.02, 1.15, 0.97).translate(0.012, 0.765, 0), body, o);
  kit.add('skin', cylinder(0.05, 0.055, 0.12, 14).translate(0.01, 0.6, 0), body, o);
  for (const s of [-1, 1]) {
    const arm = (a: number[], b: number[], r: number, k: Look) => {
      const [p, q] = [new THREE.Vector3(...(a as [number, number, number])), new THREE.Vector3(...(b as [number, number, number]))];
      const g = new THREE.CapsuleGeometry(r, p.distanceTo(q), 6, 12).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
      kit.add(k, g, body, k === 'paint' ? { ...o, tint: shirt } : o);
    };
    arm([0, 0.47, s * 0.2], [reach * 0.45, 0.25, s * 0.26], 0.05, 'paint');
    arm([reach * 0.45, 0.25, s * 0.26], [reach, 0.3, s * 0.2], 0.036, 'skin');
    arm([0.02, 0.02, s * 0.1], [reach * 0.85, -0.02, s * 0.13], 0.075, 'black');
  }
}

/** The three-wheeler everybody knows. It drives towards +x. */
function threeWheeler(kit: Kit, colour: string): { wheels: [number, number, number][]; r: number; wide: number; size: [number, number, number] } {
  const o = { zone: 'out' };
  const g = (p: P2[], w: number, soft = 0.03, k: Look = 'gloss', lean = 0, from = 0, z = 0) => kit.add(k, slab(p, w, soft, lean, from).translate(0, 0, z), undefined, k === 'gloss' || k === 'paint' ? { ...o, tint: colour } : o);
  // Tub with cut-outs for the legs, the back end and the nose.
  for (const s of [-1, 1]) {
    g([[-1.2, 0.36], [-1.24, 0.98], [-0.36, 1.0], [-0.24, 0.62], [0.3, 0.52], [0.34, 0.3], [-0.42, 0.28], ...arch(-0.72, 0.25, 0.24, 8).reverse(), [-1.1, 0.3]], 0.06, 0.02, 'gloss', 0, 0, s * 0.62);
    kit.add('metal', rounded(1.4, 0.025, 0.012, 0.004, 2).translate(-0.45, 0.44, s * 0.655), undefined, o);
  }
  g([[-1.25, 0.36], [-1.28, 0.95], [-1.0, 0.98], [-0.98, 0.34]], 1.24, 0.05);
  g([[-1.2, 0.27], [0.62, 0.27], [0.62, 0.33], [-1.2, 0.33]], 1.2, 0.02, 'black');
  g([[0.46, 0.34], [0.52, 0.92], [0.7, 1.02], [0.86, 0.95], [1.0, 0.62], [0.96, 0.36], [0.8, 0.32]], 0.98, 0.1, 'gloss', 0.25, 0.4);
  kit.add('black', rounded(0.05, 0.1, 0.9, 0.02, 2).translate(0.49, 0.98, 0), undefined, o);
  // Canopy: a soft roof on four posts, with a rear window.
  g([[-1.27, 0.95], [-1.2, 1.6], [-1.02, 1.74], [0.45, 1.77], [0.66, 1.7], [0.66, 1.65], [0.44, 1.71], [-1.0, 1.68], [-1.14, 1.57], [-1.21, 0.95]], 1.28, 0.025, 'black', 0.12, 1.3);
  for (const s of [-1, 1]) {
    kit.add('black', slab([[-1.22, 0.95], [-1.15, 1.6], [-0.98, 1.7], [-0.78, 1.7], [-0.9, 0.98]], 0.03, 0.01).translate(0, 0, s * 0.605), undefined, o);
    kit.add('black', cylinder(0.018, 0.018, 0.78, 10).rotateZ(0.2).translate(0.57, 1.33, s * 0.5), undefined, o);
    kit.add('metal', cylinder(0.012, 0.012, 0.2, 8).rotateX(s * 0.9).translate(0.6, 1.12, s * 0.62), undefined, o);
    kit.add('mirror', rounded(0.02, 0.1, 0.15, 0.008, 2).translate(0.6, 1.19, s * 0.7), undefined, o);
  }
  kit.add('screen', new THREE.PlaneGeometry(0.62, 0.3).rotateY(-Math.PI / 2).rotateZ(-0.1).translate(-1.262, 1.32, 0), undefined, o);
  kit.add('glass', new THREE.PlaneGeometry(1.02, 0.66).rotateY(Math.PI / 2).rotateZ(0.2).translate(0.585, 1.34, 0), undefined, o);
  // Seats, driver and lights.
  kit.add('black', rounded(0.5, 0.13, 1.06, 0.05, 3).translate(-0.72, 0.64, 0), undefined, o);
  kit.add('black', rounded(0.13, 0.5, 1.06, 0.05, 3).rotateZ(0.12).translate(-0.99, 0.9, 0), undefined, o);
  kit.add('black', rounded(0.32, 0.12, 0.62, 0.05, 3).translate(0.0, 0.64, 0), undefined, o);
  driver(kit, 0.0, 0.7, 0, '#d9d3c2', 0.46);
  kit.add('black', cylinder(0.014, 0.014, 0.6, 10).rotateX(Math.PI / 2).translate(0.47, 1.02, 0), undefined, o);
  kit.add('metal', new THREE.TorusGeometry(0.083, 0.012, 10, 28).rotateY(Math.PI / 2).translate(0.985, 0.72, 0), undefined, o);
  kit.add('beam', new THREE.SphereGeometry(0.08, 20, 14).scale(0.4, 1, 1).translate(0.975, 0.72, 0), undefined, o);
  for (const s of [-1, 1]) {
    kit.add('tail', rounded(0.02, 0.09, 0.14, 0.008, 2).translate(-1.275, 0.72, s * 0.48), undefined, o);
    kit.add('cushionB', rounded(0.03, 0.05, 0.07, 0.01, 2).translate(0.9, 0.72, s * 0.34), undefined, o);
  }
  kit.add('white', rounded(0.012, 0.12, 0.36, 0.004, 2).translate(-1.29, 0.5, 0), undefined, o);
  // Mudguard over the front wheel.
  kit.add('gloss', new THREE.CylinderGeometry(0.29, 0.29, 0.2, 26, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).translate(0.82, 0.24, 0), undefined, { ...o, tint: colour });
  return { wheels: [[0.82, 0.21, 0], [-0.72, 0.21, -0.56], [-0.72, 0.21, 0.56]], r: 0.21, wide: 0.1, size: [2.5, 1.3, 1.75] };
}

/** A small family car. It drives towards +x. */
function car(kit: Kit, colour: string): { wheels: [number, number, number][]; r: number; wide: number; size: [number, number, number] } {
  const o = { zone: 'out' };
  const paint = { ...o, tint: colour };
  const [fx, bx, r] = [1.16, -1.18, 0.33];
  kit.add('gloss', slab([
    [-1.78, 0.4], [-1.84, 0.72], [-1.8, 0.98], [-1.55, 1.04], [0.62, 1.0], [1.3, 0.9], [1.68, 0.76], [1.82, 0.56], [1.8, 0.34],
    ...arch(fx, r, 0.27).reverse(), [0.7, 0.24], [-0.7, 0.24], ...arch(bx, r, 0.27).reverse(), [-1.7, 0.3],
  ], 1.62, 0.11, 0.1, 0.55), undefined, paint);
  const cabin: P2[] = [[-1.72, 0.95], [-1.52, 1.4], [-1.24, 1.5], [0.1, 1.52], [0.34, 1.46], [0.98, 0.93]];
  kit.add('gloss', slab(cabin, 1.46, 0.07, 0.3, 0.95), undefined, paint);
  // Windows lie just outside the painted cabin, so the pillars and the roof stay painted.
  for (const s of [-1, 1]) {
    for (const p of [[[-0.38, 1.02], [-0.38, 1.41], [0.2, 1.41], [0.72, 1.02]], [[-1.2, 1.02], [-1.1, 1.38], [-0.46, 1.41], [-0.46, 1.02]], [[-1.52, 1.04], [-1.42, 1.33], [-1.2, 1.36], [-1.28, 1.03]]] as P2[][]) {
      const g = slab(p, 0.012, 0.005);
      const q = g.attributes.position;
      for (let i = 0; i < q.count; i++) q.setZ(i, q.getZ(i) + s * 0.734 * (1 - Math.max(0, q.getY(i) - 0.95) * 0.3));
      g.computeVertexNormals();
      kit.add('screen', g, undefined, o);
    }
    for (const [x, w] of [[0.18, 0.16], [-0.86, 0.16]]) kit.add('metal', rounded(w, 0.022, 0.02, 0.008, 2).translate(x, 0.88, s * 0.793), undefined, o);
    kit.add('gloss', rounded(0.15, 0.12, 0.2, 0.05, 3).translate(0.66, 1.03, s * 0.86), undefined, paint);
    kit.add('beam', new THREE.SphereGeometry(0.14, 22, 14).scale(0.55, 0.62, 1).translate(1.68, 0.68, s * 0.55), undefined, o);
    kit.add('tail', rounded(0.07, 0.2, 0.2, 0.03, 3).translate(-1.79, 0.84, s * 0.58), undefined, o);
    kit.add('black', rounded(1.42, 0.09, 0.05, 0.02, 2).translate(0, 0.27, s * 0.77), undefined, o);
  }
  const pane = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, out: number) => {
    const g = new THREE.BufferGeometry();
    const p = [[x0, y0, -w0], [x0, y0, w0], [x1, y1, w1], [x0, y0, -w0], [x1, y1, w1], [x1, y1, -w1]].map(([x, y, z]) => [x + out, y + 0.012, z]);
    g.setAttribute('position', new THREE.Float32BufferAttribute((out > 0 ? [p[1], p[0], p[2], p[4], p[3], p[5]] : p).flat(), 3));
    g.computeVertexNormals();
    kit.add('screen', g, undefined, o);
  };
  pane(0.93, 0.975, 0.36, 1.44, 0.64, 0.56, 0.012);
  pane(-1.69, 1.02, -1.54, 1.35, 0.6, 0.54, -0.012);
  kit.add('black', rounded(0.08, 0.16, 1.2, 0.03, 3).translate(1.78, 0.42, 0), undefined, o);
  kit.add('black', rounded(0.08, 0.16, 1.24, 0.03, 3).translate(-1.79, 0.4, 0), undefined, o);
  kit.add('white', rounded(0.012, 0.11, 0.46, 0.004, 2).translate(1.83, 0.45, 0), undefined, o);
  kit.add('cushionB', rounded(0.012, 0.11, 0.46, 0.004, 2).translate(-1.835, 0.62, 0), undefined, o);
  return { wheels: [[fx, 0.28, 0.67], [fx, 0.28, -0.67], [bx, 0.28, 0.67], [bx, 0.28, -0.67]], r: 0.28, wide: 0.19, size: [3.65, 1.62, 1.5] };
}

/** A soft round or long spot of light or shade. */
function soft(w: number, h: number, f: (x: number, y: number) => number) {
  const d = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d.set([255, 255, 255, Math.round(255 * Math.max(0, Math.min(1, f((i + 0.5) / w, (j + 0.5) / h))))], (j * w + i) * 4);
  const t = new THREE.DataTexture(d, w, h);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class Traffic {
  readonly group = new THREE.Group();
  private list: Vehicle[] = [];
  private rnd = dice(23);
  private blob: THREE.Texture;
  private beam: THREE.Texture;
  private pool: THREE.MeshBasicMaterial;
  private under: THREE.MeshBasicMaterial;
  private birds: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private flock: { x: number; y: number; z: number; beat: number; off: number }[] = [];
  private t = 0;
  private day: Daylight | null = null;
  private road: number;
  private z: number;

  constructor(private mats: Materials, plot: { w: number; d: number }, ground: number) {
    const { kerb, wide } = laneOf(plot.d);
    this.road = ground - 0.006;
    this.z = kerb + wide / 2;
    this.blob = soft(48, 24, (x, y) => { const [a, b] = [Math.abs(x * 2 - 1), Math.abs(y * 2 - 1)]; return 0.75 * (1 - Math.max(0, a - 0.6) / 0.4) ** 2 * (1 - Math.max(0, b - 0.5) / 0.5) ** 2; });
    this.beam = soft(64, 32, (x, y) => { const s = (y * 2 - 1) / (0.28 + x * 0.72); return Math.max(0, 1 - s * s) ** 2 * (1 - x) ** 1.6 * Math.min(1, x * 7); });
    this.pool = new THREE.MeshBasicMaterial({ map: this.beam, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#000000' });
    this.under = new THREE.MeshBasicMaterial({ map: this.blob, transparent: true, depthWrite: false, color: '#000000', polygonOffset: true, polygonOffsetFactor: -1 });
    const kinds: [typeof car, string, 1 | -1, number, number][] = [[threeWheeler, '#b0221a', 1, -16, 6.4], [car, '#dfe3e4', -1, 34, 7.6], [threeWheeler, '#1d6b3f', -1, 74, 6], [car, '#27598c', 1, -66, 7.2]];
    for (const [make, colour, dir, x, wish] of kinds) this.list.push(this.build(make, colour, dir, x, wish));
    // Birds: two wings each, moved by hand every frame.
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 4 * 3), 3));
    this.birds = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: '#101418' }));
    this.birds.frustumCulled = false;
    for (let i = 0; i < 9; i++) this.flock.push({ x: -((i + 1) >> 1) * 1.5 - this.rnd(), y: this.rnd() * 1.4, z: (i % 2 ? 1 : -1) * ((i + 1) >> 1) * 1.3 + this.rnd(), beat: 7 + this.rnd() * 3, off: this.rnd() * 6 });
    this.group.add(this.birds);
    this.move(0);
  }

  private build(make: typeof car, colour: string, dir: 1 | -1, x: number, wish: number): Vehicle {
    const body = new THREE.Group();
    const kit = new Kit(this.mats, 1);
    kit.zone('out', [-1, 0, -1], [1, 2, 1], 2);
    const got = make(kit, colour);
    kit.meshes(body);
    const kits = [kit];
    const wheels: Vehicle['wheels'] = [];
    for (const [wx, wy, wz] of got.wheels) {
      const o = new THREE.Group();
      const k = new Kit(this.mats, 1);
      k.zone('out', [-1, 0, -1], [1, 2, 1], 2);
      wheel(k, got.r, got.wide);
      k.meshes(o);
      kits.push(k);
      o.position.set(wx, wy, wz);
      body.add(o);
      wheels.push({ o, r: got.r });
    }
    // The still picture of the sun's shadows cannot follow something that moves, so a vehicle brings its own.
    body.traverse((o) => { o.castShadow = false; });
    const [L, W] = got.size;
    const under = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.22, W * 1.5).rotateX(-Math.PI / 2).translate(0, 0.012, 0), this.under);
    under.renderOrder = 2;
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.4).rotateX(-Math.PI / 2).translate(L / 2 + 4.5, 0.02, 0), this.pool);
    pool.renderOrder = 3;
    body.add(under, pool);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    g.setIndex(Array.from({ length: 6 }, (_, i) => [0, i + 2, i + 1]).flat());
    const shadow = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }));
    shadow.frustumCulled = false;
    shadow.renderOrder = 1;
    body.rotation.y = dir > 0 ? 0 : Math.PI;
    // People drive on the left.
    body.position.set(x, this.road, this.z + dir * -1.28);
    this.group.add(body, shadow);
    return { body, wheels, size: got.size, kit: kits, shadow, pool, dir, x, speed: wish, wish, bob: this.rnd() * 6 };
  }

  /** The same light as the rest of the lane. `share` is how much of all light comes straight from the sun. */
  light(day: Daylight, sh: Float32Array, bad: Uint8Array, share: number) {
    this.day = day;
    for (const v of this.list) {
      v.kit.forEach((k) => k.shine(sh, bad));
      v.shadow.material.opacity = share;
      v.shadow.visible = share > 0.05 && day.dir[1] > 0.06;
      v.pool.visible = day.lamps > 0.05;
    }
    this.pool.color.setRGB(0.15 * day.lamps, 0.13 * day.lamps, 0.09 * day.lamps);
    this.birds.visible = day.dir[1] > 0.02;
    const c = 0.05 * (day.zenith[0] + day.zenith[1]);
    this.birds.material.color.setRGB(c, c, c * 1.2);
    this.cast();
  }

  /** Lays the shadow of each vehicle's outline on the road. */
  private cast() {
    if (!this.day) return;
    const [dx, dy, dz] = this.day.dir;
    if (dy <= 0.06) return;
    for (const v of this.list) {
      const [L, W, H] = v.size;
      const pts: P2[] = [];
      const c = v.body.position;
      for (const [h, l, w] of [[0.05, 0.5, 0.5], [H * 0.62, 0.48, 0.48], [H, 0.3, 0.4]]) for (const a of [-1, 1]) for (const b of [-1, 1]) {
        const far = Math.min(7, h / dy);
        pts.push([c.x + a * L * l - (h > H * 0.9 ? v.dir * 0.12 * L : 0) - dx * far, c.z + b * W * w - dz * far]);
      }
      const hull = around(pts).slice(0, 8);
      const p = v.shadow.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < 8; i++) {
        const q = hull[Math.min(i, hull.length - 1)];
        p.setXYZ(i, q[0], this.road + 0.008, q[1]);
      }
      p.needsUpdate = true;
    }
  }

  move(dt: number) {
    this.t += dt;
    for (const v of this.list) {
      // Nobody drives into the one in front.
      const next = this.list.filter((o) => o !== v && o.dir === v.dir && (o.x - v.x) * v.dir > 0).map((o) => (o.x - v.x) * v.dir - (o.size[0] + v.size[0]) / 2).sort((a, b) => a - b)[0] ?? 99;
      const want = Math.min(v.wish, Math.max(0, (next - 1.5) * 1.1));
      v.speed += (want - v.speed) * Math.min(1, dt * 1.6);
      v.x += v.dir * v.speed * dt;
      if (v.x * v.dir > END) {
        const last = Math.min(-END, ...this.list.filter((o) => o !== v && o.dir === v.dir).map((o) => o.x * v.dir - 9));
        v.x = v.dir * (last - this.rnd() * 22);
        v.wish = (v.size[0] > 3 ? 6.6 : 5.6) + this.rnd() * 2;
      }
      v.body.visible = v.shadow.visible = Math.abs(v.x) < END;
      if (this.day) v.shadow.visible &&= v.shadow.material.opacity > 0.05 && this.day.dir[1] > 0.06;
      v.body.position.x = v.x;
      v.body.position.y = this.road + 0.006 * Math.sin(this.t * 9 + v.bob) * Math.min(1, v.speed / 5);
      for (const w of v.wheels) w.o.rotation.z -= (v.speed * dt) / w.r;
    }
    this.cast();
    if (!this.birds.visible) return;
    const p = this.birds.geometry.attributes.position as THREE.BufferAttribute;
    // They cross the sky every minute or so, along a slow bend.
    const at = ((this.t + 12) % 58) * 5.2 - 130;
    this.flock.forEach((b, i) => {
      const [x, y, z] = [at + b.x, 25 + b.y + Math.sin(at * 0.03 + b.off) * 1.2, -36 + at * 0.24 + b.z];
      const up = Math.sin(this.t * b.beat + b.off) * (Math.sin(this.t * 0.7 + b.off) > -0.3 ? 0.34 : 0.05);
      const v = [[0.2, 0, 0], [-0.16, 0, 0], [-0.06, up, 0.52], [0.1, up * 0.6, 0.3]];
      const tri = [0, 1, 3, 1, 2, 3];
      for (const [s, o] of [[1, 0], [-1, 6]]) tri.forEach((k, j) => p.setXYZ(i * 12 + o + j, x + v[k][0], y + v[k][1], z + v[k][2] * s));
    });
    p.needsUpdate = true;
  }

  dispose() {
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.list.forEach((v) => v.shadow.material.dispose());
    this.blob.dispose();
    this.beam.dispose();
    this.pool.dispose();
    this.under.dispose();
    this.birds.material.dispose();
    this.group.removeFromParent();
  }
}

/** The outline around a set of points. */
function around(pts: P2[]): P2[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: P2[]) => {
    const h: P2[] = [];
    for (const q of list) {
      while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.reverse())];
}
