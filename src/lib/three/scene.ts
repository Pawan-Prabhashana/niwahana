import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { area, boundsOf, type Building, existsAt, FLOOR_1, isOpen, type Opening, type Rect, type Wall, WALL, ridgeOf, roofHeight, underSlab } from '../house/geometry';
import { type Furniture, furnish, tourPath, type TourPoint } from '../house/furnish';
import { type Project, type Room, SLAB_ID } from '../house/types';
import { sunAt, sunVector } from '../house/sun';
import { neighbours, skyDome } from './neighbours';
import { textures } from './textures';

export interface SceneState {
  project: Project;
  building: Building;
  /** -1 shows the house as it stands today. */
  stage: number;
  stageOf: Record<string, number>;
  early: string[];
  /** Colour new work yellow and removed work red. */
  highlight: boolean;
  /** Dashed boxes for rooms that come later. */
  future: boolean;
  roof: boolean;
  hour: number;
  month: number;
  /** Show the lane, neighbours and sky around the land. */
  around?: boolean;
}

export type ViewMode = 'orbit' | 'walk' | 'tour';

const GROUND = -0.3;
const EYE = 1.55;
const COLOR = { wall: '#f7f0e0', inner: '#faf6ec', base: '#9a9c96', door: '#74452a', frame: '#fbfaf6', glass: '#33474f', new: '#f2b33d', later: '#1f5fae', slab: '#cfd2cb', rail: '#4a5452', gone: '#c8452f' };

interface Solid extends Rect {
  z0: number;
  z1: number;
}

/** Draws the house and lets people walk in it. It knows nothing about React. */
export class HouseScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.05, 300);
  private orbit: OrbitControls;
  private house = new THREE.Group();
  private land = new THREE.Group();
  private lane: THREE.Group | null = null;
  private laneKey = '';
  private dome: THREE.Group | null = null;
  private sun = new THREE.DirectionalLight('#fff3dc', 2.6);
  private sky = new THREE.HemisphereLight('#eaf3f7', '#b9b08e', 1.5);
  private state: SceneState | null = null;
  private solids: Solid[] = [];
  private mats = new Map<string, THREE.Material>();
  private mode: ViewMode = 'orbit';
  private me = { x: 0, y: 0, z: GROUND, yaw: 0, pitch: -0.05 };
  private keys = new Set<string>();
  private stick = { x: 0, y: 0 };
  private drag: { id: number; x: number; y: number } | null = null;
  private tour: { path: TourPoint[]; i: number; hold: number } = { path: [], i: 0, hold: 0 };
  private frame = 0;
  private dirty = true;
  private last = 0;
  private landKey = '';
  private observer: ResizeObserver;
  private stops: (() => void)[] = [];
  onRoom?: (id: string | null) => void;
  onMode?: (m: ViewMode) => void;
  private roomNow: string | null = null;

  constructor(private host: HTMLElement, private clear3d = false) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: clear3d, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    const el = this.renderer.domElement;
    el.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
    el.tabIndex = 0;
    host.append(el);
    this.scene.add(this.sky, this.sun, this.sun.target, this.land, this.house);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.orbit = new OrbitControls(this.camera, el);
    this.orbit.enableDamping = true;
    this.orbit.maxPolarAngle = 1.45;
    this.orbit.minDistance = 8;
    this.orbit.maxDistance = 70;
    this.orbit.addEventListener('change', () => (this.dirty = true));
    const on = <K extends keyof WindowEventMap>(t: Window | HTMLElement, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o);
      this.stops.push(() => t.removeEventListener(k, f as EventListener));
    };
    on(window, 'keydown', (e) => {
      if (this.mode === 'orbit' || (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]')) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') return this.setMode('orbit');
      if (!['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) return;
      if (this.mode === 'tour') this.setMode('walk', true);
      this.keys.add(k);
      e.preventDefault();
    });
    on(window, 'keyup', (e) => void this.keys.delete(e.key.toLowerCase()));
    on(window, 'blur', () => this.keys.clear());
    on(el, 'pointerdown', (e) => {
      if (this.mode === 'orbit') return;
      if (this.mode === 'tour') this.setMode('walk', true);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    });
    on(el, 'pointermove', (e) => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      this.me.yaw -= (e.clientX - this.drag.x) * 0.005;
      this.me.pitch = Math.max(-1.2, Math.min(1.2, this.me.pitch - (e.clientY - this.drag.y) * 0.004));
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
    });
    on(el, 'pointerup', () => (this.drag = null));
    on(el, 'pointercancel', () => (this.drag = null));
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.tick(0);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.stops.forEach((f) => f());
    this.orbit.dispose();
    this.clear(this.house);
    this.clear(this.land);
    for (const g of [this.lane, this.dome]) if (g) this.drop(g);
    this.mats.forEach((m) => m.dispose());
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    // Full screen on a sharp display has very many pixels, so the detail is capped to keep walking smooth.
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1, Math.max(1, Math.sqrt(5e6 / (w * h)))));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.state && this.mode === 'orbit') this.frameHouse(false);
    this.dirty = true;
  }

  /** Plan metres to scene units. */
  private X = (x: number) => x - this.state!.project.plot.w / 2;
  private Z = (y: number) => y - this.state!.project.plot.d / 2;

  update(s: SceneState) {
    const first = !this.state;
    const plotChanged = !!this.state && (this.state.project.plot.w !== s.project.plot.w || this.state.project.plot.d !== s.project.plot.d);
    this.state = s;
    this.rebuild();
    if (first || plotChanged) this.frameHouse(true);
    if (this.mode === 'tour') this.startTour();
    this.dirty = true;
  }

  /** The camera angle used in the proposal. */
  frameHouse(reset: boolean) {
    const { w, d } = this.state!.project.plot;
    const size = Math.max(w, d);
    const far = (size * 2.12) / Math.min(1, this.camera.aspect * 0.8);
    this.orbit.target.set(0, 1.1, 0);
    const dir = reset ? new THREE.Vector3(0.78, 0.66, 1) : this.camera.position.clone().sub(this.orbit.target);
    if (reset || this.mode === 'orbit') this.camera.position.copy(this.orbit.target).add(dir.normalize().multiplyScalar(Math.min(68, far)));
    this.orbit.update();
    this.dirty = true;
  }

  setMode(m: ViewMode, keepPlace = false) {
    const was = this.mode;
    this.mode = m;
    this.orbit.enabled = m === 'orbit';
    this.camera.fov = m === 'orbit' ? 32 : 68;
    this.camera.updateProjectionMatrix();
    if (this.state && (was === 'orbit') !== (m === 'orbit')) this.rebuild();
    if (m === 'orbit') this.frameHouse(true);
    else if (!keepPlace) m === 'tour' ? this.startTour() : this.enter();
    if (m !== 'orbit') this.renderer.domElement.focus({ preventScroll: true });
    if (was !== m) this.onMode?.(m);
    this.setRoom(null);
    this.dirty = true;
  }

  private enter() {
    const path = this.path();
    const p = path[0] ?? { x: this.state!.project.plot.w / 2, y: this.state!.project.plot.d - 0.5 };
    const q = path[1] ?? { x: p.x, y: p.y - 1 };
    this.me = { x: p.x, y: p.y, z: GROUND, yaw: Math.atan2(-(q.x - p.x), -(q.y - p.y)), pitch: -0.02 };
  }

  /** Jump into one room, looking along its longest side. */
  goTo(id: string) {
    const r = this.state?.project.rooms.find((q) => q.id === id);
    if (!r) return;
    if (this.mode !== 'walk') this.setMode('walk');
    // Stand where there is the most free floor, looking across the room.
    let best = { x: r.x + r.w / 2, y: r.y + r.d / 2, s: -9 };
    for (let i = 1; i < 6; i++)
      for (let j = 1; j < 6; j++) {
        const x = r.x + (r.w * i) / 6;
        const y = r.y + (r.d * j) / 6;
        if (this.blocked(x, y, r.floor ? FLOOR_1 : 0, 0.3)) continue;
        const nearDoor = this.state!.building.walls.some((w) => (w.a === r.id || w.b === r.id) && w.openings.some((o) => o.kind === 'door' && Math.hypot(x - (w.dir === 'h' ? w.from + o.at : w.line), y - (w.dir === 'h' ? w.line : w.from + o.at)) < 1));
        const s = Math.hypot(x - (r.x + r.w / 2), y - (r.y + r.d / 2)) - (nearDoor ? 5 : 0);
        if (s > best.s) best = { x, y, s };
      }
    const cx = r.x + r.w / 2;
    const cy = r.y + r.d / 2;
    this.me = { x: best.x, y: best.y, z: r.floor ? FLOOR_1 : 0, yaw: Math.atan2(-(cx - best.x), -(cy - best.y)), pitch: -0.12 };
    this.dirty = true;
  }

  setStick(x: number, y: number) {
    this.stick = { x, y };
    if (this.mode === 'tour' && (x || y)) this.setMode('walk', true);
  }

  picture(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  /** The house as a standard 3D file that other programs can open. */
  async exportModel(): Promise<Blob> {
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const out = await new GLTFExporter().parseAsync(this.house, { binary: true });
    return new Blob([out as ArrayBuffer], { type: 'model/gltf-binary' });
  }

  // ---------------------------------------------------------------- building

  private clear(g: THREE.Group) {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
    });
    g.clear();
  }

  /** Removes a group together with its own materials. */
  private drop(g: THREE.Group) {
    g.children.forEach((o) => ((o as THREE.Mesh).material as THREE.Material).dispose());
    this.clear(g);
    this.scene.remove(g);
  }

  private mat(key: string, make: () => THREE.Material): THREE.Material {
    let m = this.mats.get(key);
    if (!m) this.mats.set(key, (m = make()));
    return m;
  }
  private paint = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
    this.mat(`c${color}${JSON.stringify(extra)}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.92, ...extra }));
  private tex = (name: keyof typeof textures, tint = '#ffffff') => this.mat(`t${name}${tint}`, () => new THREE.MeshStandardMaterial({ map: textures[name](), color: tint, roughness: 0.9 }));

  private box(x: number, y: number, z: number, w: number, d: number, h: number, m: THREE.Material, to: THREE.Object3D = this.house, shadow = true) {
    if (w <= 0 || d <= 0 || h <= 0) return;
    const g = new THREE.BoxGeometry(w, h, d);
    worldUv(g, this.X(x + w / 2), z + h / 2, this.Z(y + d / 2));
    const b = new THREE.Mesh(g, m);
    b.position.set(this.X(x + w / 2), z + h / 2, this.Z(y + d / 2));
    b.castShadow = b.receiveShadow = shadow;
    to.add(b);
    return b;
  }

  /** A solid with a sloping top, made from its four bottom corners and a height for each corner. */
  private prism(x0: number, x1: number, y0: number, y1: number, bottom: (x: number, y: number) => number, top: (x: number, y: number) => number, m: THREE.Material) {
    const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const lo = c.map(([x, y]) => new THREE.Vector3(this.X(x), bottom(x, y), this.Z(y)));
    const hi = c.map(([x, y]) => new THREE.Vector3(this.X(x), top(x, y), this.Z(y)));
    const pos: number[] = [];
    const uv: number[] = [];
    const quad = (a: THREE.Vector3, b: THREE.Vector3, e: THREE.Vector3, f: THREE.Vector3, flat: boolean) => {
      for (const v of [a, b, e, a, e, f]) {
        pos.push(v.x, v.y, v.z);
        uv.push(...(flat ? [v.x, v.z] : [Math.abs(a.x - b.x) > Math.abs(a.z - b.z) ? v.x : v.z, v.y]));
      }
    };
    quad(hi[3], hi[2], hi[1], hi[0], true);
    quad(lo[0], lo[1], lo[2], lo[3], true);
    quad(lo[1], lo[0], hi[0], hi[1], false);
    quad(lo[2], lo[1], hi[1], hi[2], false);
    quad(lo[3], lo[2], hi[2], hi[3], false);
    quad(lo[0], lo[3], hi[3], hi[0], false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    this.house.add(mesh);
  }

  private here = (id: string, stage = this.state!.stage) => existsAt(this.state!.project, id, stage, this.state!.stageOf);
  private isNew = (id: string) => this.state!.stage > 0 && this.state!.highlight && this.mode === 'orbit' && this.here(id) && !this.here(id, this.state!.stage - 1);

  private rebuild() {
    this.clear(this.house);
    this.solids = [];
    const { project: p, building: b } = this.state!;
    this.drawLand();
    const rooms = p.rooms.filter((r) => this.here(r.id));
    const slabHere = !!p.slab && this.here(SLAB_ID);
    for (const r of rooms) this.drawFloor(r);
    for (const w of b.walls) this.drawWall(w, slabHere);
    if (slabHere) this.drawSlab();
    if (this.state!.roof || this.mode !== 'orbit') this.drawRoofs(rooms, slabHere);
    for (const r of rooms) if (!isOpen(r.kind) || r.kind === 'veranda') for (const f of furnish(r, b)) this.drawItem(f, r);
    if (this.state!.future && this.mode === 'orbit') this.drawFuture(slabHere);
    this.drawAround();
    this.light();
    this.dirty = true;
  }

  private drawAround() {
    const on = !!this.state!.around;
    if (on) {
      const { plot } = this.state!.project;
      const gate = this.path()[0]?.x ?? plot.w / 2;
      const key = [plot.w, plot.d, gate].join();
      if (key !== this.laneKey) {
        if (this.lane) this.drop(this.lane);
        this.lane = neighbours(plot, this.X(gate), GROUND);
        this.laneKey = key;
        this.scene.add(this.lane);
      }
      if (!this.dome) this.scene.add((this.dome = skyDome()));
    }
    if (this.lane) this.lane.visible = on;
    if (this.dome) this.dome.visible = on;
  }

  private light() {
    const s = this.state!;
    const sun = sunAt(s.month, s.hour);
    const [x, y, z] = sunVector({ ...sun, height: Math.max(3, sun.height) }, s.project.plot.road);
    const day = Math.max(0, Math.min(1, (sun.height + 4) / 24));
    this.sun.position.set(x * 45, z * 45, y * 45);
    this.sun.intensity = sun.height <= 0 ? 0 : (1 + 1.5 * day) * (this.mode === 'orbit' ? 1 : 0.45);
    this.sun.color.set('#ffb36b').lerp(new THREE.Color('#fff6e6'), day);
    this.sky.intensity = (this.mode === 'orbit' ? 1.75 : 2.75) * (0.4 + 0.6 * day);
    this.sky.groundColor.set(this.mode === 'orbit' ? '#c9c2a4' : '#e9dfcc');
    const size = Math.max(s.project.plot.w, s.project.plot.d) * 0.8;
    Object.assign(this.sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: 100 });
    this.sun.shadow.camera.updateProjectionMatrix();
    const night = new THREE.Color('#5c7089');
    const back = this.mode === 'orbit' ? '#eef1ed' : '#cfe4ee';
    const tone = night.lerp(new THREE.Color(s.around ? '#dcebef' : back), 0.25 + 0.75 * day);
    this.scene.background = this.clear3d ? null : tone;
    // Distance fades into the sky, so the lane has no visible end.
    this.scene.fog = s.around ? new THREE.Fog(tone, this.mode === 'orbit' ? 70 : 38, this.mode === 'orbit' ? 230 : 185) : null;
    if (this.dome) {
      const tint = new THREE.Color('#8b93b8').lerp(new THREE.Color(sun.height < 14 && sun.height > 0 ? '#ffe2c8' : '#ffffff'), 0.2 + 0.8 * day);
      this.dome.children.forEach((o) => ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).color.copy(tint));
    }
  }

  private drawLand() {
    const { project: p, building: b } = this.state!;
    const front = this.path()[0];
    const key = [p.plot.w, p.plot.d, front?.x, front?.y, b.bounds.x, b.bounds.y, b.bounds.w, b.bounds.d, b.stairs?.x].join();
    if (key === this.landKey) return;
    this.landKey = key;
    this.clear(this.land);
    const { w, d } = p.plot;
    this.box(0, 0, GROUND - 0.5, w, d, 0.5, this.tex('grass'), this.land);
    this.box(0, 0, GROUND - 1, w, d, 0.5, this.paint('#d8cab0'), this.land);
    if (front) {
      const x = Math.max(0.6, Math.min(w - 0.6, front.x));
      const y = b.bounds.y + b.bounds.d;
      this.box(x - 0.6, y, GROUND, 1.2, Math.max(0, d - y), 0.02, this.paint('#e7dfcf'), this.land, false);
    }
    const free = (x: number, y: number, m: number) => x > m && y > m && x < w - m && y < d - m && !p.rooms.some((r) => x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.d + m) && !(b.stairs && x > b.stairs.x - m && x < b.stairs.x + b.stairs.w + m && y > b.stairs.y - m && y < b.stairs.y + b.stairs.d + m);
    const spots = [[0.08, 0.93], [0.7, 0.93], [0.8, 0.95], [0.93, 0.72], [0.06, 0.4], [0.55, 0.06]];
    for (const [fx, fy] of spots) {
      const [x, y] = [fx * w, fy * d];
      if (!free(x, y, 0.45) || (front && Math.abs(x - front.x) < 1.2)) continue;
      for (const [dx, dy, s] of [[0, 0, 0.42], [0.35, 0.12, 0.34], [-0.25, 0.18, 0.3]]) {
        const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), this.paint('#5f8f52', { flatShading: true }));
        bush.position.set(this.X(x + dx), GROUND + s * 0.8, this.Z(y + dy));
        bush.castShadow = true;
        this.land.add(bush);
      }
    }
    for (const [x, y] of [[1.1, 1.3], [w - 1.2, 1.2], [w - 1.1, d - 1.4]]) {
      if (!free(x, y, 0.5)) continue;
      const tree = new THREE.Group();
      for (let i = 0; i < 9; i++) {
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.62, 7), this.paint('#a08c6c'));
        seg.position.set(0.02 * i * i * 0.3, 0.3 + i * 0.58, 0);
        seg.castShadow = true;
        tree.add(seg);
      }
      for (let i = 0; i < 9; i++) {
        const leaf = new THREE.BufferGeometry();
        const pts: number[] = [];
        const at = (t: number, s: number) => [t * 1.9, 0.55 * t - 1.25 * t * t, s * 0.34 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1))];
        for (let q = 0; q < 6; q++) for (const s of [-1, 1]) {
          const [a, c] = [q / 6, (q + 1) / 6];
          const drop = (v: number[]) => [v[0], v[1] - Math.abs(v[2]) * 0.5, v[2]];
          const tri = s > 0 ? [at(a, 0), drop(at(a, s)), drop(at(c, s)), at(a, 0), drop(at(c, s)), at(c, 0)] : [at(a, 0), drop(at(c, s)), drop(at(a, s)), at(a, 0), at(c, 0), drop(at(c, s))];
          pts.push(...tri.flat());
        }
        leaf.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        leaf.computeVertexNormals();
        const m = new THREE.Mesh(leaf, this.paint(i % 2 ? '#5d9155' : '#4e8250', { side: THREE.DoubleSide }));
        m.position.set(0.44, 5.15, 0);
        m.rotation.y = (i * Math.PI * 2) / 9;
        m.castShadow = true;
        tree.add(m);
      }
      tree.position.set(this.X(x), GROUND, this.Z(y));
      this.land.add(tree);
      break;
    }
  }

  private drawFloor(r: Room) {
    const t = WALL.outer / 2;
    const m = r.kind === 'bathroom' ? this.tex('wet') : isOpen(r.kind) || this.state!.project.finish === 'basic' ? this.tex('cement') : this.tex('tile');
    if (r.floor === 1) {
      this.box(r.x, r.y, FLOOR_1, r.w, r.d, 0.02, m);
      return;
    }
    const ready = this.state!.early.includes('foundation') && underSlab(this.state!.project, r.id);
    const first = ready && this.state!.highlight && this.mode === 'orbit' && !(this.state!.project.slab && this.here(SLAB_ID));
    this.box(r.x - t - 0.04, r.y - t - 0.04, GROUND - 0.02, r.w + 2 * t + 0.08, r.d + 2 * t + 0.08, 0.28, this.paint(first ? COLOR.new : COLOR.base));
    this.box(r.x, r.y, -0.05, r.w, r.d, 0.05, m);
    if (isOpen(r.kind)) {
      for (const [x, y] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.d], [r.x + r.w, r.y + r.d]]) {
        const other = this.state!.project.rooms.some((q) => q !== r && !isOpen(q.kind) && this.here(q.id) && x >= q.x - 0.05 && x <= q.x + q.w + 0.05 && y >= q.y - 0.05 && y <= q.y + q.d + 0.05);
        if (other) continue;
        const [cx, cy] = [Math.max(r.x + 0.09, Math.min(r.x + r.w - 0.09, x)), Math.max(r.y + 0.09, Math.min(r.y + r.d - 0.09, y))];
        this.box(cx - 0.09, cy - 0.09, 0, 0.18, 0.18, Math.max(2.1, roofHeight(this.state!.building, 0, cy)), this.paint(COLOR.wall));
        this.solids.push({ x: cx - 0.09, y: cy - 0.09, w: 0.18, d: 0.18, z0: 0, z1: 3 });
      }
    }
  }

  private roomOf = (id?: string) => (id ? this.state!.project.rooms.find((r) => r.id === id) : undefined);

  private drawWall(w: Wall, slabHere: boolean) {
    const { building: b, project: p } = this.state!;
    const near = [w.a, w.b].map(this.roomOf).filter((r): r is Room => !!r && !isOpen(r.kind) && this.here(r.id));
    if (!near.length) return;
    const outside = near.length === 1;
    const t = outside ? WALL.outer : WALL.inner;
    const z0 = w.floor ? FLOOR_1 : 0;
    // A wall under the finished slab stops at the slab. Any other wall runs up to the roof.
    const capped = !w.floor && slabHere && near.every((r) => underSlab(p, r.id));
    // Between a room under the slab and one under a sheet roof, it must reach whichever is higher.
    const meets = !w.floor && slabHere && !capped && near.some((r) => underSlab(p, r.id));
    const top = (y: number) => (capped ? WALL.height : Math.max(meets ? WALL.height : 0, roofHeight(b, w.floor, y)));
    const bends = [ridgeOf(b, w.floor), ...(meets ? [b.ridge.ground - b.ridge.half + 1, b.ridge.ground + b.ridge.half - 1] : [])];
    const fresh = near.some((r) => this.isNew(r.id)) && near.every((r) => this.isNew(r.id) || !outside);
    const mat = fresh && near.every((r) => this.isNew(r.id)) ? this.paint(COLOR.new) : this.tex('plaster', outside ? '#ffffff' : '#fffdf8');
    const piece = (s: number, e: number, lo: number, hi?: number) => {
      if (e - s < 0.01) return;
      const [x0, x1, y0, y1] = w.dir === 'h' ? [s, e, w.line - t / 2, w.line + t / 2] : [w.line - t / 2, w.line + t / 2, s, e];
      const cuts = w.dir === 'v' && hi === undefined && !capped ? [y0, ...bends.filter((q) => q > y0 + 0.01 && q < y1 - 0.01).sort((a, c) => a - c), y1] : [y0, y1];
      for (let i = 0; i + 1 < cuts.length; i++)
        this.prism(x0, x1, cuts[i], cuts[i + 1], () => z0 + (lo || -0.05), (_, y) => (hi !== undefined ? z0 + hi : w.dir === 'h' ? top(w.line) : top(y)), mat);
      if (lo < 1 && (hi === undefined || hi > 0.5)) this.solids.push({ x: x0, y: y0, w: x1 - x0, d: y1 - y0, z0, z1: z0 + 2.4 });
    };
    // Walls run slightly past their ends so corners close.
    const ends = t / 2 - 0.005;
    const list = w.openings.filter((o) => this.here(o.room)).sort((a, c) => a.at - c.at);
    let pos = w.from - ends;
    for (const o of list) {
      const s = w.from + o.at - o.width / 2;
      const e = s + o.width;
      piece(pos, s, 0);
      if (o.sill > 0) piece(s, e, 0, o.sill);
      piece(s, e, o.head);
      this.drawOpening(w, o, t, z0);
      pos = e;
    }
    piece(pos, w.to + ends, 0);
    // A doorway made ready for a later room: the lintel is in and the opening is filled.
    for (const o of w.openings) {
      if (o.kind !== 'door' || o.role !== 'inside' || this.here(o.room) || !this.state!.early.includes(`wall:${o.room}`)) continue;
      const s = w.from + o.at - o.width / 2;
      const m = this.paint(this.mode === 'orbit' && this.state!.highlight ? COLOR.new : '#ddd0b6');
      const out = t / 2 + 0.012;
      const strip = (a: number, c: number, lo: number, hi: number) => (w.dir === 'h' ? this.box(a, w.line - out, z0 + lo, c - a, 2 * out, hi - lo, m) : this.box(w.line - out, a, z0 + lo, 2 * out, c - a, hi - lo, m));
      strip(s - 0.1, s + o.width + 0.1, o.head, o.head + 0.16);
      strip(s - 0.05, s, 0, o.head);
      strip(s + o.width, s + o.width + 0.05, 0, o.head);
    }
  }

  private drawOpening(w: Wall, o: Opening, t: number, z0: number) {
    const c = w.from + o.at;
    const g = new THREE.Group();
    const put = (x: number, z: number, y: number, lw: number, h: number, th: number, m: THREE.Material, to: THREE.Object3D = g) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(lw, h, th), m);
      b.position.set(x, z, y);
      b.castShadow = true;
      b.receiveShadow = true;
      to.add(b);
      return b;
    };
    const h = o.head - o.sill;
    const mid = z0 + o.sill + h / 2;
    const inside = this.mode !== 'orbit';
    if (o.kind === 'door') {
      const frame = this.paint(inside || o.role === 'inside' ? '#8a5a3b' : COLOR.frame);
      put(-o.width / 2 + 0.025, mid, 0, 0.05, h, t + 0.03, frame);
      put(o.width / 2 - 0.025, mid, 0, 0.05, h, t + 0.03, frame);
      put(0, z0 + o.head - 0.025, 0, o.width, 0.05, t + 0.03, frame);
      const leaf = new THREE.Group();
      const lw = o.width - 0.1;
      const s = o.hinge === 'end' ? -1 : 1;
      put((s * lw) / 2, mid - 0.02, 0, lw, h - 0.05, 0.04, this.tex('wood'), leaf);
      put(s * (lw - 0.1), z0 + 1, 0.04, 0.12, 0.03, 0.05, this.paint('#c9b27a', { metalness: 0.5, roughness: 0.4 }), leaf);
      leaf.position.x = s * (-o.width / 2 + 0.05);
      // In a walk every door stands open, swinging into the room it belongs to.
      const into = w.b === o.room ? 1 : -1;
      if (inside) leaf.rotation.y = -s * into * (w.dir === 'h' ? 1 : -1) * 1.5;
      g.add(leaf);
    } else {
      const f = this.paint(COLOR.frame);
      const glass = inside
        ? this.mat('glassIn', () => new THREE.MeshStandardMaterial({ color: '#bfe0ec', transparent: true, opacity: 0.22, roughness: 0.1 }))
        : this.paint(COLOR.glass, { roughness: 0.25 });
      put(0, mid, 0, o.width, h, 0.02, glass).castShadow = false;
      const panes = Math.max(1, Math.round(o.width / 0.85));
      for (let i = 0; i <= panes; i++) put(-o.width / 2 + 0.03 + ((o.width - 0.06) * i) / panes, mid, 0, 0.06, h, t + 0.04, f);
      for (const z of [z0 + o.sill + 0.03, z0 + o.head - 0.03]) put(0, z, 0, o.width, 0.06, t + 0.04, f);
      put(0, z0 + o.sill - 0.03, 0, o.width + 0.16, 0.06, t + 0.14, f);
    }
    if (w.dir === 'v') g.rotation.y = -Math.PI / 2;
    g.position.set(this.X(w.dir === 'h' ? c : w.line), 0, this.Z(w.dir === 'h' ? w.line : c));
    this.house.add(g);
    // One step outside each outside door.
    if (o.kind === 'door' && w.floor === 0) {
      const sides = [w.a, w.b].map((id) => !!id && this.here(id));
      if (sides[0] !== sides[1]) {
        const out = sides[0] ? 1 : -1;
        const depth = 0.4;
        const from = out > 0 ? w.line + 0.11 : w.line - 0.11 - depth;
        const m = this.paint('#b9bab3');
        w.dir === 'h' ? this.box(c - o.width / 2 - 0.15, from, GROUND, o.width + 0.3, depth, 0.15, m) : this.box(from, c - o.width / 2 - 0.15, GROUND, depth, o.width + 0.3, 0.15, m);
      }
    }
  }

  private drawSlab() {
    const { building: b, project: p } = this.state!;
    const fresh = this.isNew(SLAB_ID);
    const m = fresh ? this.paint(COLOR.new) : this.tex('cement', '#eef0ea');
    const t = WALL.outer / 2 + 0.05;
    const box = boundsOf(b.slab);
    const edge = (r: Rect) => ({ l: Math.abs(r.x - box.x) < 0.02 ? t : 0, r: Math.abs(r.x + r.w - box.x - box.w) < 0.02 ? t : 0, u: Math.abs(r.y - box.y) < 0.02 ? t : 0, d: Math.abs(r.y + r.d - box.y - box.d) < 0.02 ? t : 0 });
    for (const r of b.slab) {
      const e = edge(r);
      this.box(r.x - e.l, r.y - e.u, WALL.height, r.w + e.l + e.r, r.d + e.u + e.d, WALL.slab, m);
    }
    const s = b.stairs;
    const metal: THREE.BufferGeometry[] = [];
    /** One straight metal bar between two points, in plan metres and height. */
    const bar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t = 0.045) => {
      const [from, to] = [new THREE.Vector3(this.X(x0), z0, this.Z(y0)), new THREE.Vector3(this.X(x1), z1, this.Z(y1))];
      const len = from.distanceTo(to);
      if (len < 0.01) return;
      const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      metal.push(new THREE.BoxGeometry(t, len, t).applyMatrix4(new THREE.Matrix4().compose(from.add(to).multiplyScalar(0.5), turn, new THREE.Vector3(1, 1, 1))));
    };
    /** A safety rail with upright bars close enough that a child cannot slip through. Heights are for the floor at each end. */
    const fence = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 0.05) return;
      const at = (t: number) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t] as const;
      bar(x0, y0, z0 + 0.98, x1, y1, z1 + 0.98, 0.06);
      bar(x0, y0, z0 + 0.1, x1, y1, z1 + 0.1, 0.035);
      const posts = Math.max(1, Math.ceil(len / 1.3));
      const n = posts * Math.max(1, Math.ceil(len / posts / 0.12));
      for (let i = 0; i <= n; i++) {
        const [x, y, z] = at(i / n);
        const post = i % (n / posts) === 0;
        bar(x, y, post ? z : z + 0.1, x, y, z + 0.98, post ? 0.05 : 0.018);
      }
    };
    if (s) {
      const step = (s.d - 1) / (s.steps - 1);
      const rise = (FLOOR_1 - GROUND) / s.steps;
      const sm = fresh ? this.paint(COLOR.new) : this.tex('cement', '#eef0ea');
      const low = s.up === 'rear' ? s.y + s.d : s.y;
      const dir = s.up === 'rear' ? -1 : 1;
      const line = (y: number) => GROUND + (Math.abs(y - low) / step) * rise;
      const [y0, y1] = s.up === 'rear' ? [s.landing.y + s.landing.d, low] : [low, s.landing.y];
      // A sloping slab carries the steps, open underneath.
      this.prism(s.x, s.x + s.w, y0, y1, (_, y) => Math.max(GROUND - 0.1, line(y) - 0.26), (_, y) => line(y), sm);
      for (let i = 0; i < s.steps - 1; i++) this.box(s.x, Math.min(low + dir * i * step, low + dir * (i + 1) * step), GROUND + rise * i - 0.02, s.w, step, rise + 0.02, sm);
      this.box(s.landing.x, s.landing.y, FLOOR_1 - 0.2, s.landing.w, s.landing.d, 0.2, sm);
      const left = s.x < box.x;
      const [outer, inner] = left ? [s.x + 0.05, s.x + s.w - 0.05] : [s.x + s.w - 0.05, s.x + 0.05];
      for (const y of [s.landing.y + 0.1, s.landing.y + s.landing.d - 0.1]) this.box(outer - 0.1, y - 0.1, GROUND, 0.2, 0.2, FLOOR_1 - 0.2 - GROUND, sm);
      const foot = low + dir * step * 0.5;
      const head = s.up === 'rear' ? s.landing.y + s.landing.d : s.landing.y;
      const end = s.up === 'rear' ? s.landing.y : s.landing.y + s.landing.d;
      const lift = (y: number) => line(y) + rise * 0.5;
      fence(outer, foot, lift(foot), outer, head, FLOOR_1);
      fence(outer, head, FLOOR_1, outer, end, FLOOR_1);
      fence(outer, end - dir * 0.05, FLOOR_1, inner, end - dir * 0.05, FLOOR_1);
      // The side beside the house needs a rail only where there is no wall to lean on.
      const beside = (y: number) => p.rooms.some((r) => !r.floor && this.here(r.id) && y > r.y - 0.05 && y < r.y + r.d + 0.05 && Math.abs((left ? r.x : r.x + r.w) - (left ? s.x + s.w : s.x)) < 0.3);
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
    const upper = p.rooms.filter((r) => r.floor === 1 && this.here(r.id));
    const inSlab = (x: number, y: number) => b.slab.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.d);
    const bars = (x0: number, y0: number, x1: number, y1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 0.05) return;
      const horizontal = Math.abs(x1 - x0) > Math.abs(y1 - y0);
      fence(x0, y0, FLOOR_1, x1, y1, FLOOR_1);
      this.solids.push(horizontal ? { x: Math.min(x0, x1), y: y0 - 0.05, w: len, d: 0.1, z0: FLOOR_1, z1: FLOOR_1 + 1 } : { x: x0 - 0.05, y: Math.min(y0, y1), w: 0.1, d: len, z0: FLOOR_1, z1: FLOOR_1 + 1 });
    };
    const covered = (x: number, y: number) => upper.some((r) => x > r.x - 0.05 && x < r.x + r.w + 0.05 && y > r.y - 0.05 && y < r.y + r.d + 0.05);
    const cell = 0.1;
    const edges = (dir: 'h' | 'v') => {
      const lines = new Set(b.slab.flatMap((r) => (dir === 'h' ? [r.y, r.y + r.d] : [r.x, r.x + r.w])).map((v) => Math.round(v * 10) / 10));
      for (const line of lines) {
        let start: number | null = null;
        const [lo, hi] = dir === 'h' ? [box.x, box.x + box.w] : [box.y, box.y + box.d];
        for (let q = lo; q <= hi + cell; q += cell) {
          const m2 = q + cell / 2;
          const [ax, ay, bx, by] = dir === 'h' ? [m2, line - 0.05, m2, line + 0.05] : [line - 0.05, m2, line + 0.05, m2];
          const sa = inSlab(ax, ay);
          const sb = inSlab(bx, by);
          let need = q < hi - 0.01 && sa !== sb && !(sa ? covered(ax, ay) : covered(bx, by));
          if (need && s && dir === 'v' && Math.min(Math.abs(line - s.x - s.w), Math.abs(line - s.x)) < 0.2 && m2 > s.landing.y && m2 < s.landing.y + s.landing.d) need = false;
          if (need && start === null) start = q;
          if (!need && start !== null) {
            dir === 'h' ? bars(start, line, q, line) : bars(line, start, line, q);
            start = null;
          }
        }
      }
    };
    edges('h');
    edges('v');
    if (metal.length) {
      const m3 = new THREE.Mesh(mergeGeometries(metal)!, this.paint(COLOR.rail, { roughness: 0.5, metalness: 0.3 }));
      metal.forEach((g) => g.dispose());
      m3.castShadow = true;
      this.house.add(m3);
    }
  }

  private drawRoofs(rooms: Room[], slabHere: boolean) {
    const { building: b, project: p } = this.state!;
    const over = 0.45;
    for (const r of rooms) {
      if (r.floor === 0 && slabHere && underSlab(p, r.id)) continue;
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
      const m = this.tex(clay ? 'clay' : 'sheet');
      const h = (y: number) => roofHeight(b, r.floor, y);
      const mid = ridgeOf(b, r.floor);
      const cuts = [y0, ...(mid > y0 + 0.02 && mid < y1 - 0.02 ? [mid] : []), y1];
      for (let i = 0; i + 1 < cuts.length; i++) this.prism(x0, x1, cuts[i], cuts[i + 1], (_, y) => h(y) + 0.01, (_, y) => h(y) + 0.09, m);
      if (cuts.length === 3) this.box(x0, mid - 0.12, h(mid) + 0.05, x1 - x0, 0.24, 0.07, this.paint(clay ? '#a54827' : '#8599a1'));
    }
  }

  private drawFuture(slabHere: boolean) {
    const { project: p, building: b } = this.state!;
    const boxes: { r: Rect; z: number; h: number }[] = p.rooms.filter((r) => !this.here(r.id)).map((r) => ({ r, z: r.floor ? FLOOR_1 : GROUND + 0.02, h: r.floor ? 3 : 2.9 }));
    if (p.slab && !slabHere && !p.rooms.some((r) => r.floor === 1)) boxes.push(...b.slab.map((r) => ({ r, z: WALL.height, h: WALL.slab })));
    for (const { r, z, h } of boxes) {
      const g = new THREE.BoxGeometry(r.w - 0.04, h, r.d - 0.04);
      const fill = new THREE.Mesh(g, this.mat('later', () => new THREE.MeshBasicMaterial({ color: COLOR.later, transparent: true, opacity: 0.09, depthWrite: false })));
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(g), this.mat('dash', () => new THREE.LineDashedMaterial({ color: COLOR.later, dashSize: 0.22, gapSize: 0.14 })));
      lines.computeLineDistances();
      for (const o of [fill, lines]) {
        o.position.set(this.X(r.x + r.w / 2), z + h / 2, this.Z(r.y + r.d / 2));
        this.house.add(o);
      }
    }
  }

  private drawItem(f: Furniture, r: Room) {
    const g = new THREE.Group();
    const z = r.floor ? FLOOR_1 + 0.02 : 0;
    const add = (x: number, y: number, z0: number, w: number, d: number, h: number, c: string, extra?: THREE.MeshStandardMaterialParameters) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.paint(c, extra));
      m.position.set(x, z0 + h / 2, y);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    };
    const round = (x: number, y: number, z0: number, rad: number, h: number, c: string, flat = 1) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.9, h, 20), this.paint(c));
      m.position.set(x, z0 + h / 2, y);
      m.scale.z = flat;
      m.castShadow = true;
      g.add(m);
    };
    const { w, d } = f;
    const B = -d / 2;
    const legs = (h: number, c: string, i = 0.05) => { for (const sx of [-1, 1]) for (const sy of [-1, 1]) add(sx * (w / 2 - i), sy * (d / 2 - i), 0, 0.05, 0.05, h, c); };
    switch (f.item) {
      case 'bed':
        add(0, B + 0.04, 0, w, 0.08, 1, '#8a5a3b'); add(0, 0.03, 0.12, w, d - 0.08, 0.2, '#8a5a3b'); add(0, 0.04, 0.32, w - 0.06, d - 0.14, 0.18, '#f6f3ea');
        add(0, d * 0.16, 0.48, w, d * 0.64, 0.05, '#3f78b5'); for (const s of [-1, 1]) add(s * w * 0.23, B + 0.36, 0.5, w * 0.38, 0.36, 0.1, '#ffffff'); break;
      case 'wardrobe': add(0, 0, 0, w, d, 2, '#a9774f'); add(0, d / 2, 0.05, 0.015, 0.02, 1.9, '#7b5233'); for (const s of [-1, 1]) add(s * 0.06, d / 2 + 0.02, 0.95, 0.02, 0.03, 0.16, '#e0d2ab'); break;
      case 'desk': add(0, 0, 0.7, w, d, 0.04, '#b98a5e'); legs(0.7, '#6d6a62'); add(0, B + 0.12, 0.74, 0.5, 0.03, 0.32, '#39434a'); add(0, d / 2 + 0.2, 0, 0.42, 0.42, 0.44, '#6f8f86'); break;
      case 'sofa': add(0, 0.05, 0.1, w, d - 0.1, 0.32, '#5f8d86'); add(0, B + 0.1, 0.1, w, 0.2, 0.7, '#527c76'); for (const s of [-1, 1]) add(s * (w / 2 - 0.09), 0.02, 0.1, 0.18, d - 0.04, 0.5, '#527c76');
        for (const s of [-1, 1]) { add(s * w * 0.21, 0.09, 0.42, w * 0.4, d - 0.32, 0.1, '#6d9b93'); add(s * w * 0.3, B + 0.27, 0.5, 0.4, 0.13, 0.34, '#e2b65a'); } break;
      case 'coffee': add(0, 0, 0.34, w, d, 0.05, '#b98a5e'); legs(0.34, '#8a5a3b', 0.08); add(0.1, 0, 0.39, 0.26, 0.18, 0.03, '#6f8f86'); break;
      case 'tv': add(0, 0, 0, w, d, 0.45, '#b98a5e'); add(0, B + 0.12, 0.55, 1.15, 0.05, 0.65, '#20272b', { roughness: 0.3 }); add(0, B + 0.12, 0.45, 0.3, 0.12, 0.1, '#20272b'); break;
      case 'dining': add(0, 0, 0.7, w, 0.8, 0.05, '#b98a5e'); for (const sx of [-1, 1]) for (const sy of [-1, 1]) { add(sx * (w / 2 - 0.1), sy * 0.3, 0, 0.05, 0.05, 0.7, '#8a5a3b'); add(sx * w * 0.264, sy * (d / 2 - 0.21), 0, 0.38, 0.38, 0.44, '#c79f72'); } break;
      case 'counter': add(0, 0, 0, w, d, 0.84, '#e9e4d8'); add(0, 0, 0.84, w + 0.02, d + 0.02, 0.05, '#4d5557'); add(-w * 0.25, 0, 0.885, 0.5, 0.38, 0.012, '#c5cdd0', { metalness: 0.6, roughness: 0.3 }); add(-w * 0.25, B + 0.08, 0.88, 0.03, 0.03, 0.26, '#c5cdd0', { metalness: 0.7, roughness: 0.3 });
        for (const s of [0, 1]) round(w * 0.17 + s * 0.3, 0, 0.89, 0.1, 0.03, '#22282a'); for (let i = 1; i < 4; i++) add(-w / 2 + (w * i) / 4, d / 2 + 0.002, 0.06, 0.012, 0.01, 0.74, '#cfc8b8'); if (!f.underWindow) add(0, B + 0.17, 1.5, w * 0.6, 0.32, 0.6, '#e9e4d8'); break;
      case 'fridge': add(0, 0, 0, w, d, 1.65, '#dfe4e5', { roughness: 0.4 }); add(0, d / 2 + 0.003, 1.1, w, 0.01, 0.015, '#a9b1b3'); add(-w * 0.38, d / 2 + 0.03, 0.75, 0.03, 0.04, 0.3, '#9aa3a5'); break;
      case 'toilet': add(0, B + 0.09, 0.35, 0.4, 0.17, 0.4, '#ffffff', { roughness: 0.3 }); round(0, 0.08, 0, 0.19, 0.4, '#ffffff', 1.3); break;
      case 'basin': add(0, 0, 0.76, w, d, 0.12, '#ffffff', { roughness: 0.3 }); round(0, 0, 0, 0.08, 0.76, '#ffffff'); add(0, B + 0.05, 0.88, 0.03, 0.03, 0.12, '#c5cdd0', { metalness: 0.7, roughness: 0.3 }); add(0, B + 0.012, 1.2, 0.45, 0.02, 0.6, '#cfe3ea', { roughness: 0.1, metalness: 0.4 }); break;
      case 'shower': add(0, 0, 0, w, d, 0.04, '#dfe8ea'); add(0, B + 0.05, 0.04, 0.03, 0.03, 2, '#c5cdd0', { metalness: 0.7, roughness: 0.3 }); add(0, B + 0.17, 2.02, 0.2, 0.26, 0.03, '#c5cdd0', { metalness: 0.7, roughness: 0.3 }); break;
      case 'shelf': for (let i = 0; i < 5; i++) add(0, 0, 0.1 + i * 0.42, w, d, 0.03, '#b98a5e'); for (const s of [-1, 1]) add(s * (w / 2), 0, 0, 0.04, d, 1.85, '#8a5a3b'); for (let i = 0; i < 8; i++) add(-w * 0.38 + (i % 4) * w * 0.25, 0, 0.13 + Math.floor(i / 4) * 0.84, 0.22, d * 0.6, 0.24, ['#d98b4e', '#6f8f86', '#e2c36b', '#3f78b5'][i % 4]); break;
      case 'table': add(0, 0, 0, w, d, 0.9, '#c79f72'); add(0, 0, 0.9, w + 0.06, d + 0.06, 0.04, '#8a5a3b'); break;
      case 'bench': add(0, 0, 0.4, w, d, 0.05, '#8a5a3b'); legs(0.4, '#6d4a2f'); add(0, B + 0.03, 0.45, w, 0.04, 0.45, '#8a5a3b'); break;
    }
    g.position.set(this.X(f.x), z, this.Z(f.y));
    g.rotation.y = (-f.turn * Math.PI) / 2;
    this.house.add(g);
    if (f.item === 'shower') return;
    const [fw, fd] = f.turn % 2 ? [d, w] : [w, d];
    this.solids.push({ x: f.x - fw / 2, y: f.y - fd / 2, w: fw, d: fd, z0: z, z1: z + 1 });
  }

  // ---------------------------------------------------------------- walking

  private path(): TourPoint[] {
    const { project: p, building: b } = this.state!;
    return tourPath(p.rooms.filter((r) => this.here(r.id)), b);
  }

  private startTour() {
    const path = this.path();
    if (path.length < 2) return this.enter();
    this.enter();
    this.tour = { path, i: 1, hold: 0.6 };
  }

  /** Height of the stairs at a point, or null beside them. */
  private stairAt(x: number, y: number): number | null {
    const s = this.state!.building.stairs;
    if (!s || !this.state!.project.slab || !this.here(SLAB_ID) || x < s.x || x > s.x + s.w || y < s.y || y > s.y + s.d) return null;
    if (y > s.landing.y && y < s.landing.y + s.landing.d) return FLOOR_1;
    const run = s.d - 1;
    const t = s.up === 'rear' ? (s.y + s.d - y) / run : (y - s.y) / run;
    return GROUND + (FLOOR_1 - GROUND) * Math.max(0, Math.min(1, t + 0.05));
  }

  /** Height of the floor under a point, for someone who is at height z now. */
  private floorAt(x: number, y: number, z: number): number {
    const { building: b, project: p } = this.state!;
    if (p.slab && this.here(SLAB_ID)) {
      const h = this.stairAt(x, y);
      if (h !== null && Math.abs(h - z) < 0.7) return h;
      if (z > 1.8 && b.slab.some((r) => x > r.x - 0.15 && x < r.x + r.w + 0.15 && y > r.y - 0.15 && y < r.y + r.d + 0.15)) return FLOOR_1;
    }
    return p.rooms.some((r) => r.floor === 0 && this.here(r.id) && x > r.x - 0.15 && x < r.x + r.w + 0.15 && y > r.y - 0.15 && y < r.y + r.d + 0.15) ? 0 : GROUND;
  }

  private blocked(x: number, y: number, z: number, rad = 0.2): boolean {
    const { plot } = this.state!.project;
    if (x < rad || y < rad || x > plot.w - rad || y > plot.d - rad) return true;
    // Nobody walks under the stairs, up through them, or over an edge.
    for (const [dx, dy] of [[0, 0], [rad, 0], [-rad, 0], [0, rad], [0, -rad]]) {
      const h = this.stairAt(x + dx, y + dy);
      if (h !== null && h - z > 0.7) return true;
      if (z - this.floorAt(x + dx, y + dy, z) > 0.6) return true;
    }
    const f = this.floorAt(x, y, z);
    if (f - z > 0.5) return true;
    return this.solids.some((q) => z + 0.45 < q.z1 && z + 1.5 > q.z0 && x > q.x - rad && x < q.x + q.w + rad && y > q.y - rad && y < q.y + q.d + rad);
  }

  private setRoom(id: string | null) {
    if (id === this.roomNow) return;
    this.roomNow = id;
    this.onRoom?.(id);
  }

  private walk(dt: number) {
    const me = this.me;
    const k = (...a: string[]) => a.some((q) => this.keys.has(q));
    const turn = Number(k('arrowleft', 'q')) - Number(k('arrowright', 'e'));
    me.yaw += turn * dt * 1.9;
    let f = Number(k('w', 'arrowup')) - Number(k('s', 'arrowdown')) - this.stick.y;
    let r = Number(k('d')) - Number(k('a')) + this.stick.x;
    const len = Math.hypot(f, r);
    if (len > 1) { f /= len; r /= len; }
    if (len > 0.05) {
      const v = 2.3 * dt;
      const dx = (-Math.sin(me.yaw) * f + Math.cos(me.yaw) * r) * v;
      const dy = (-Math.cos(me.yaw) * f - Math.sin(me.yaw) * r) * v;
      const stuck = this.blocked(me.x, me.y, me.z);
      if (stuck || !this.blocked(me.x + dx, me.y, me.z)) me.x += dx;
      if (stuck || !this.blocked(me.x, me.y + dy, me.z)) me.y += dy;
    }
    me.z += (this.floorAt(me.x, me.y, me.z) - me.z) * Math.min(1, dt * 9);
  }

  private follow(dt: number) {
    const t = this.tour;
    const to = t.path[t.i];
    if (!to) return this.setMode('walk', true);
    const me = this.me;
    const dx = to.x - me.x;
    const dy = to.y - me.y;
    const dist = Math.hypot(dx, dy);
    if (t.hold > 0) {
      t.hold -= dt;
      if (to.room) me.yaw += dt * 0.55;
    } else if (dist < 0.12) {
      t.i++;
      t.hold = to.room ? 2.6 : 0;
      if (to.room) t.i--, (t.path[t.i] = { ...to, room: undefined });
    } else {
      const want = Math.atan2(-dx, -dy);
      let turn = want - me.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      me.yaw += turn * Math.min(1, dt * 3.2);
      const v = Math.min(dist, 1.45 * dt * Math.max(0.12, Math.cos(turn)));
      me.x += (dx / dist) * v;
      me.y += (dy / dist) * v;
    }
    me.pitch += (-0.06 - me.pitch) * Math.min(1, dt * 2);
    me.z += (this.floorAt(me.x, me.y, me.z) - me.z) * Math.min(1, dt * 7);
  }

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0);
    this.last = now;
    if (!this.state) return;
    if (this.mode === 'orbit') this.orbit.update();
    else {
      this.mode === 'tour' ? this.follow(dt) : this.walk(dt);
      const me = this.me;
      this.camera.position.set(this.X(me.x), me.z + EYE, this.Z(me.y));
      this.camera.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
      const r = this.state.project.rooms.find((q) => this.here(q.id) && (q.floor ? me.z > 2 : me.z < 1.5) && me.x > q.x && me.x < q.x + q.w && me.y > q.y && me.y < q.y + q.d);
      this.setRoom(r?.id ?? null);
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
  };
}

/** Texture coordinates in metres, so patterns keep the same size on every surface. */
function worldUv(g: THREE.BoxGeometry, cx: number, cy: number, cz: number) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i) + cx, p.getY(i) + cy, p.getZ(i) + cz];
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, x, z);
    else if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, z, y);
    else uv.setXY(i, x, y);
  }
}

export const roomArea = area;
