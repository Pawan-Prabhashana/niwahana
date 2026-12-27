import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { type Building, existsAt, FLOOR_1 } from '../house/geometry';
import { tourPath, type TourPoint } from '../house/furnish';
import { type Project, SLAB_ID } from '../house/types';
import { sunAt, sunVector } from '../house/sun';
import { fan } from './dress';
import { grove, lawn, neighbourhood } from './garden';
import { BODY, GROUND, Walker, type Solid } from '../house/walk';
import { HouseMaker, type Placed } from './house';
import { Kit } from './kit';
import { type Daylight, shine, SIDES } from './light/bake';
import type { Answer, Ask } from './light/bake.worker';
import { Materials } from './materials';
import { Models } from './models';
import { Post } from './post';
import { daylight, openSky, Sky } from './sky';
import { Traffic } from './traffic';

export interface SceneState {
  project: Project;
  building: Building;
  /** -1 shows the house as it stands today. */
  stage: number;
  stageOf: Record<string, number>;
  early: string[];
  /** Colour new work yellow. */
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
export type Quality = 'auto' | 'high' | 'medium' | 'low';
export interface Place {
  x: number;
  y: number;
  /** Direction of view on the plan, in radians. 0 looks to the rear and it grows anticlockwise. */
  yaw: number;
  floor: 0 | 1;
}

interface Tier {
  /** Most pixels to draw per frame. */
  pixels: number;
  ratio: number;
  shadow: number;
  post: boolean;
  samples: number;
  shade: number;
  mirror: boolean;
  grass: number;
  fine: number;
  rays: number;
}
const TIERS: Record<Exclude<Quality, 'auto'>, Tier> = {
  high: { pixels: 3.8e6, ratio: 2, shadow: 4096, post: true, samples: 4, shade: 14, mirror: true, grass: 16000, fine: 0.95, rays: 112 },
  medium: { pixels: 2e6, ratio: 1.5, shadow: 2048, post: true, samples: 4, shade: 9, mirror: false, grass: 6000, fine: 1.25, rays: 64 },
  low: { pixels: 1.1e6, ratio: 1, shadow: 2048, post: false, samples: 4, shade: 0, mirror: false, grass: 0, fine: 1.7, rays: 40 },
};

/** How bright a finished picture is. */
const KEY = 5.8;
const EYE = 1.55;
const ORBIT_FOV = 30;
const WALK_FOV = 66;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Draws the house and lets people walk in it. It knows nothing about React. */
export class HouseScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(ORBIT_FOV, 1, 0.06, 420);
  private orbit: OrbitControls;
  private mats: Materials;
  private models: Models;
  private sky: Sky;
  private post!: Post;
  private tier: Tier = TIERS.medium;
  private level: Exclude<Quality, 'auto'> = 'medium';
  private wish: Quality = 'auto';
  private scale = 1;
  /** Drawn by the processor, without a graphics card. */
  private soft = false;

  private house = new THREE.Group();
  private fresh = new THREE.Group();
  private later = new THREE.Group();
  private lane = new THREE.Group();
  private laneKit: Kit | null = null;
  private laneKey = '';
  /** Houses along the lane, and the poles with their wires. */
  private lots = new Map<string, THREE.Group>();
  private traffic: Traffic | null = null;
  private laneTrees: THREE.Group | null = null;
  private lanePlants: ReturnType<typeof neighbourhood> = [];
  private grass: THREE.InstancedMesh | null = null;
  private fans: THREE.InstancedMesh[] = [];
  private floorShade: THREE.Mesh;
  private ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private sun = new THREE.DirectionalLight('#ffffff', 1);

  private kit: Kit | null = null;
  private placed: Placed[] = [];
  private solids: Solid[] = [];
  private day: Daylight;
  /** The moment that was asked for last. The picture shows `day` until its light is ready. */
  private coming: Daylight;
  private far = openSky(daylight({ height: 50, bearing: 0 }, [0, 1, 0]));
  private light: { sh: Float32Array; bad: Uint8Array } | null = null;
  private worker: Worker | null = null;
  private asked = 0;
  private answered = 0;
  private question: Omit<Extract<Ask, { type: 'house' }>, 'id' | 'day'> | null = null;
  private keyNow = '';
  private inWorker = '';
  private saved = new Map<string, Answer & { w: number; h: number }>();
  private pictures: THREE.DataTexture | null = null;
  private waiters: (() => void)[] = [];

  private state: SceneState | null = null;
  private houseKey = '';
  private mode: ViewMode = 'orbit';
  private me = { x: 0, y: 0, z: GROUND, yaw: 0, pitch: -0.05 };
  private speed = { f: 0, r: 0 };
  private look = { yaw: 0, pitch: 0 };
  private keys = new Set<string>();
  private stick = { x: 0, y: 0 };
  private drag: { id: number; x: number; y: number; far: number; t: number } | null = null;
  private tour: { path: TourPoint[]; i: number; hold: number } = { path: [], i: 0, hold: 0 };
  private route: { x: number; y: number }[] = [];
  private fly: { p: THREE.Vector3; q: THREE.Quaternion; fov: number; t: number; long: number } | null = null;
  private rise = 1;
  private exposure = 0.3;
  private frame = 0;
  private dirty = 3;
  private last = 0;
  private slow = { n: 0, ms: 0 };
  private mirror: { target: THREE.WebGLRenderTarget; camera: THREE.PerspectiveCamera } | null = null;
  private observer: ResizeObserver;
  private stops: (() => void)[] = [];
  private gone = false;
  private calm: boolean;
  /** Set while the house is scrolled out of sight. */
  paused = false;
  private spin = 0;
  private told = { x: 0, y: 0, yaw: 9 };
  private roomNow: string | null = null;
  onRoom?: (id: string | null) => void;
  onMode?: (m: ViewMode) => void;
  /** Tells where the person stands, for the small map. */
  onPlace?: (p: Place | null) => void;
  /** Called after each drawn frame, so labels can follow the house. */
  onFrame?: () => void;
  onQuality?: (q: Exclude<Quality, 'auto'>) => void;
  onReady?: () => void;
  /** The daylight is being worked out again. */
  onBusy?: (busy: boolean) => void;
  private busy = false;

  /** `turning` slowly circles the house, for the front page. `shift` moves it aside, as a part of the width. */
  constructor(private host: HTMLElement, private o: { turning?: boolean; quality?: Quality; shift?: number } = {}) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const el = this.renderer.domElement;
    el.style.cssText = `display:block;width:100%;height:100%;touch-action:${o.turning ? 'pan-y' : 'none'};outline:none`;
    if (!o.turning) el.tabIndex = 0;
    host.append(el);
    this.mats = new Materials(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()), () => (this.dirty = Math.max(this.dirty, 2)));
    this.mats.onReady = () => this.check();
    this.models = new Models(this.mats, () => this.plant());
    this.sky = new Sky(this.renderer);
    this.day = this.coming = daylight({ height: 50, bearing: 0 }, [0, 1, 0]);

    this.floorShade = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.16, color: '#2c3a45' }));
    this.floorShade.position.y = GROUND - 0.56;
    this.floorShade.receiveShadow = true;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.2, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }));
    this.ring.visible = false;
    this.house.add(this.fresh);
    this.scene.add(this.sky.mesh, this.sun, this.sun.target, this.house, this.later, this.lane, this.floorShade, this.ring);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.00015;
    this.sun.shadow.normalBias = 0.018;

    this.orbit = new OrbitControls(this.camera, el);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.07;
    this.orbit.maxPolarAngle = 1.5;
    this.orbit.minDistance = 6;
    this.orbit.maxDistance = 75;
    this.orbit.autoRotate = !!o.turning && !this.calm;
    this.orbit.autoRotateSpeed = 0.35;
    if (o.turning) this.orbit.enableZoom = this.orbit.enablePan = false;
    this.orbit.addEventListener('change', () => (this.dirty = Math.max(this.dirty, 1)));
    this.orbit.addEventListener('start', () => (this.fly = null));

    this.listen(el);
    this.setQuality(o.quality ?? 'auto');
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    try {
      this.worker = new Worker(new URL('./light/bake.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<Answer>) => this.heard(e.data);
      this.worker.onerror = () => this.plain();
    } catch {
      this.worker = null;
    }
    this.tick(0);
  }

  private listen(el: HTMLCanvasElement) {
    const on = <K extends keyof WindowEventMap>(t: Window | HTMLElement, k: K, f: (e: WindowEventMap[K]) => void) => {
      t.addEventListener(k, f as EventListener);
      this.stops.push(() => t.removeEventListener(k, f as EventListener));
    };
    on(window, 'keydown', (e) => {
      if (this.mode === 'orbit' || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]')) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') return document.fullscreenElement ? undefined : this.setMode('orbit');
      if (!['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) return;
      if (this.mode === 'tour') this.setMode('walk', true);
      this.route = [];
      this.keys.add(k);
      e.preventDefault();
    });
    on(window, 'keyup', (e) => void this.keys.delete(e.key.toLowerCase()));
    on(window, 'blur', () => this.keys.clear());
    on(el, 'pointerdown', (e) => {
      if (this.mode === 'orbit') return;
      if (this.mode === 'tour') this.setMode('walk', true);
      if (this.drag) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, t: performance.now() };
      try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    });
    on(el, 'pointermove', (e) => {
      if (this.mode === 'orbit') return;
      if (!this.drag) return void (e.pointerType === 'mouse' && this.point(e.clientX, e.clientY));
      if (this.drag.id !== e.pointerId) return;
      const [dx, dy] = [e.clientX - this.drag.x, e.clientY - this.drag.y];
      this.drag.far += Math.hypot(dx, dy);
      if (this.drag.far > 5) this.ring.visible = false;
      this.look.yaw += dx * 0.0042;
      this.look.pitch += dy * 0.0036;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
    });
    on(el, 'pointerup', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      if (d.far < 7 && performance.now() - d.t < 500 && this.mode === 'walk') this.walkTo(e.clientX, e.clientY);
    });
    on(el, 'pointercancel', () => (this.drag = null));
    on(el, 'pointerleave', () => !this.route.length && (this.ring.visible = false));
    const lost = (e: Event) => e.preventDefault();
    el.addEventListener('webglcontextlost', lost);
    this.stops.push(() => el.removeEventListener('webglcontextlost', lost));
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.stops.forEach((f) => f());
    this.worker?.terminate();
    this.orbit.dispose();
    this.clear(this.house);
    this.clear(this.later, true);
    this.traffic?.dispose();
    this.clear(this.lane);
    this.grass?.geometry.dispose();
    (this.grass?.material as THREE.Material | undefined)?.dispose();
    this.floorShade.geometry.dispose();
    (this.floorShade.material as THREE.Material).dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    this.pictures?.dispose();
    this.models.dispose();
    this.mats.dispose();
    this.sky.dispose();
    this.post?.dispose();
    this.mirror?.target.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.waiters.forEach((f) => f());
  }

  // ---------------------------------------------------------------- quality

  /** True on devices without a real graphics card, where a still picture serves people better. */
  get weak() {
    return this.soft;
  }

  /** Auto starts from what the device seems able to do, then adjusts to how fast it really draws. */
  setQuality(q: Quality) {
    this.wish = q;
    this.scale = 1;
    this.apply(q === 'auto' ? this.guess() : q);
  }
  private guess(): Exclude<Quality, 'auto'> {
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    this.soft = /swiftshader|llvmpipe|software|basic render/i.test(name);
    if (this.soft) return 'low';
    const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
    if (memory <= 3 || (navigator.hardwareConcurrency ?? 8) <= 3) return 'low';
    return matchMedia('(pointer: coarse)').matches ? 'medium' : 'high';
  }
  private apply(q: Exclude<Quality, 'auto'>) {
    const old = this.tier;
    this.level = q;
    this.proven = false;
    this.tier = TIERS[q];
    this.post?.dispose();
    this.post = new Post(this.renderer, this.tier.post, this.soft ? 0 : this.tier.samples, this.tier.shade);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.sun.shadow.mapSize.set(this.tier.shadow, this.tier.shadow);
    if (this.tier.mirror && !this.mirror) {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      this.mirror = { target, camera: new THREE.PerspectiveCamera() };
      this.mats.shared.uMirror.value = target.texture;
    } else if (!this.tier.mirror && this.mirror) {
      this.mirror.target.dispose();
      this.mirror = null;
      this.mats.shared.uMirrorOn.value = 0;
    }
    this.resize();
    if (this.state && (old.fine !== this.tier.fine || old.grass !== this.tier.grass)) {
      this.houseKey = '';
      this.rebuild(false);
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.onQuality?.(q);
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    // Full screen on a sharp display has very many pixels, so the detail is capped to keep walking smooth.
    const ratio = Math.min(this.tier.ratio, window.devicePixelRatio || 1, Math.sqrt(this.tier.pixels / (w * h))) * this.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.post?.size(w * ratio, h * ratio);
    this.mirror?.target.setSize(Math.max(4, Math.round((w * ratio) / 2)), Math.max(4, Math.round((h * ratio) / 2)));
    this.camera.aspect = w / h;
    if (this.o.shift) this.camera.setViewOffset(w, h, -w * this.o.shift, 0, w, h);
    this.camera.updateProjectionMatrix();
    if (this.state && this.mode === 'orbit' && !this.fly) this.frameHouse(false);
    this.dirty = 3;
  }

  // ---------------------------------------------------------------- state

  /** Plan metres to scene units. */
  private X = (x: number) => x - this.state!.project.plot.w / 2;
  private Z = (y: number) => y - this.state!.project.plot.d / 2;
  private here = (id: string, stage = this.state!.stage) => existsAt(this.state!.project, id, stage, this.state!.stageOf);

  update(s: SceneState) {
    const old = this.state;
    const plotChanged = !!old && (old.project.plot.w !== s.project.plot.w || old.project.plot.d !== s.project.plot.d);
    const grew = !!old && old.project === s.project && s.stage === old.stage + 1;
    this.state = s;
    const turned = !old || old.hour !== s.hour || old.month !== s.month || old.project.plot.road !== s.project.plot.road;
    if (turned) this.coming = this.dayNow();
    // With calculated light on screen, the sun and the sky wait for the light that belongs to them.
    if (!this.light) this.shineSun(this.coming);
    else if (old?.around !== s.around || plotChanged) this.shineSun(this.day);
    this.rebuild(grew);
    if (!old || plotChanged) this.frameHouse(true);
    if (this.mode === 'tour' && old?.stage !== s.stage) this.startTour();
    else if (this.mode === 'walk' && this.solidAt()) this.enter();
    this.dirty = 3;
  }

  /** The camera angle used in the proposal. */
  frameHouse(reset: boolean) {
    if (!this.state) return;
    const { w, d } = this.state.project.plot;
    const size = Math.max(w, d);
    const far = (size * (this.o.turning ? 1.62 : 2.2)) / Math.min(1, this.camera.aspect * 0.8);
    this.orbit.target.set(0, this.o.turning ? 0.9 : 0.7, 0);
    const dir = reset ? new THREE.Vector3(0.78, this.o.turning ? 0.42 : 0.62, 1) : this.camera.position.clone().sub(this.orbit.target);
    if (reset || this.mode === 'orbit') this.camera.position.copy(this.orbit.target).add(dir.normalize().multiplyScalar(Math.min(72, far)));
    this.camera.lookAt(this.orbit.target);
    this.orbit.update();
    this.dirty = 3;
  }

  setMode(m: ViewMode, keepPlace = false) {
    const was = this.mode;
    if (was === m && keepPlace) return;
    const jump = (was === 'orbit') !== (m === 'orbit');
    if (jump && !this.calm && this.state) this.fly = { p: this.camera.position.clone(), q: this.camera.quaternion.clone(), fov: this.camera.fov, t: 0, long: 1.5 };
    this.mode = m;
    this.route = [];
    this.keys.clear();
    this.ring.visible = false;
    this.speed = { f: 0, r: 0 };
    this.look = { yaw: 0, pitch: 0 };
    this.orbit.enabled = m === 'orbit';
    this.camera.fov = m === 'orbit' ? ORBIT_FOV : WALK_FOV;
    this.camera.updateProjectionMatrix();
    if (this.state && jump) this.rebuild(false);
    if (m === 'orbit') this.frameHouse(true);
    else if (!keepPlace) m === 'tour' ? this.startTour() : this.enter();
    if (m !== 'orbit') this.renderer.domElement.focus({ preventScroll: true });
    if (was !== m) this.onMode?.(m);
    if (m === 'orbit') this.onPlace?.(null);
    this.setRoom(null);
    this.dirty = 3;
  }

  private enter() {
    const path = this.path();
    const p = path[0] ?? { x: this.state!.project.plot.w / 2, y: this.state!.project.plot.d - 0.5 };
    const q = path[1] ?? { x: p.x, y: p.y - 1 };
    const y = Math.min(this.state!.project.plot.d - 0.3, p.y);
    this.me = { x: p.x, y, z: GROUND, yaw: Math.atan2(-(q.x - p.x), -(q.y - y)), pitch: 0.02 };
    this.route = [];
  }

  /** Jump into one room, looking across it. */
  goTo(id: string) {
    const r = this.state?.project.rooms.find((q) => q.id === id);
    if (!r || !this.here(id)) return;
    if (this.mode !== 'walk') this.setMode('walk');
    this.route = [];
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
    const [cx, cy] = [r.x + r.w / 2, r.y + r.d / 2];
    this.me = { x: best.x, y: best.y, z: r.floor ? FLOOR_1 : 0, yaw: Math.atan2(-(cx - best.x), -(cy - best.y)), pitch: -0.12 };
    this.dirty = 3;
  }

  setStick(x: number, y: number) {
    this.stick = { x, y };
    if (x || y) {
      this.route = [];
      if (this.mode === 'tour') this.setMode('walk', true);
    }
  }

  /** Where a point of the plan is on the screen, in parts of its width and height. Null when it is behind the camera. */
  project(x: number, y: number, z: number): { x: number; y: number } | null {
    if (!this.state) return null;
    const v = new THREE.Vector3(this.X(x), z, this.Z(y)).project(this.camera);
    return v.z > 1 ? null : { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  /** Waits until pictures, models and light are complete. */
  settled(): Promise<void> {
    return new Promise((done) => {
      this.waiters.push(done);
      this.check();
    });
  }
  private check() {
    if (this.gone || !this.state || this.mats.loading || this.models.loading || this.answered < this.asked) return;
    this.onReady?.();
    this.onReady = undefined;
    const list = this.waiters;
    this.waiters = [];
    list.forEach((f) => f());
  }

  picture(): string {
    this.rise = 1;
    this.fresh.scale.y = 1;
    this.fresh.position.y = 0;
    this.mats.shared.uLit.value = 1;
    this.renderer.shadowMap.needsUpdate = true;
    this.adapt(1);
    this.draw();
    return this.renderer.domElement.toDataURL('image/jpeg', 0.93);
  }

  /** The house as a standard 3D file that other programs can open. */
  async exportModel(): Promise<Blob> {
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const copy = new THREE.Group();
    const plain = new Map<THREE.Material, THREE.Material>();
    this.house.updateMatrixWorld(true);
    this.house.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (o as THREE.InstancedMesh).isInstancedMesh) return;
      const from = m.material as THREE.MeshStandardMaterial;
      if (!plain.has(from)) plain.set(from, new THREE.MeshStandardMaterial({ name: from.name, color: from.color, map: from.map, normalMap: from.normalMap, normalScale: from.normalScale, roughness: from.roughness, metalness: from.metalness, transparent: from.transparent, opacity: from.opacity, side: from.side, alphaTest: from.alphaTest }));
      const g = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv']) if (m.geometry.attributes[k]) g.setAttribute(k, m.geometry.attributes[k]);
      g.setIndex(m.geometry.index);
      const c = new THREE.Mesh(g, plain.get(from));
      c.name = from.name;
      c.applyMatrix4(m.matrixWorld);
      copy.add(c);
    });
    const out = await new GLTFExporter().parseAsync(copy, { binary: true, maxTextureSize: 512 });
    plain.forEach((m) => m.dispose());
    return new Blob([out as ArrayBuffer], { type: 'model/gltf-binary' });
  }

  // ---------------------------------------------------------------- building

  private clear(g: THREE.Object3D, withMaterial = false) {
    const list: THREE.Mesh[] = [];
    g.traverse((o) => (o as THREE.Mesh).geometry && list.push(o as THREE.Mesh));
    for (const m of list) {
      m.geometry.dispose();
      if (withMaterial) (m.material as THREE.Material).dispose();
      (m as THREE.InstancedMesh).isInstancedMesh && (m as THREE.InstancedMesh).dispose();
      m.removeFromParent();
    }
  }

  private rebuild(grew: boolean) {
    const s = this.state!;
    const walk = this.mode !== 'orbit';
    const roof = s.roof || walk;
    const { rooms, slab, plot, finish, style } = s.project;
    this.mats.setStyle(style);
    const key = JSON.stringify([rooms.map((r) => [r.id, r.kind, r.x, r.y, r.w, r.d, r.floor, this.here(r.id), this.here(r.id, s.stage - 1)]), slab && [slab.over, slab.stairs, this.here(SLAB_ID), this.here(SLAB_ID, s.stage - 1)], plot.w, plot.d, finish, style, s.early, s.highlight, s.future, roof, walk, s.stage > 0, this.level]);
    this.drawAround();
    if (key === this.houseKey) return this.askDay();
    this.houseKey = key;
    this.clear(this.house);
    this.clear(this.later, true);
    this.house.add(this.fresh);
    this.fans = [];
    const front = this.path()[0];
    const kit = new Kit(this.mats, this.tier.fine);
    const maker = new HouseMaker(kit, { ...s, roof, walk });
    maker.make(front);
    this.kit = kit;
    this.solids = maker.solids;
    this.legs = null;
    this.placed = maker.placed;
    this.mats.shared.uRooms.value.forEach((v, i) => {
      const r = rooms.filter((q) => this.here(q.id))[i];
      const m = 0.17;
      this.mats.shared.uFloors.value[i] = r?.floor ? FLOOR_1 : 0;
      r ? v.set(this.X(r.x) - m, this.Z(r.y) - m, this.X(r.x + r.w) + m, this.Z(r.y + r.d) + m) : v.set(9999, 9999, -9999, -9999);
    });
    if (s.future && maker.later.children.length) this.later.add(...maker.later.children);
    const plan = kit.plan(1024, 2048);
    this.question = { type: 'house', ...plan, lamps: maker.lamps, rays: this.tier.rays };
    const layer = (l: string) => (l === 'fresh' ? this.fresh : this.house);
    kit.meshes(this.house, layer);
    this.placeModels();
    for (const f of maker.fans) {
      const mesh = new THREE.InstancedMesh(fan().blades, this.mats.get('blade'), 1);
      mesh.userData = { place: f, zone: f.zone };
      mesh.geometry.setAttribute('gi', new THREE.BufferAttribute(new Float32Array(mesh.geometry.attributes.position.count * 3).fill(0.5), 3));
      mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(f.x, f.y, f.z));
      layer(f.layer).add(mesh);
      this.fans.push(mesh);
    }
    this.growGrass(maker.grassy(front));
    this.keyNow = key;
    this.rise = grew && !this.calm ? 0 : 1;
    this.fresh.scale.y = Math.max(0.001, this.rise);
    this.renderer.shadowMap.needsUpdate = true;
    this.askDay();
    this.dirty = 3;
  }

  private growGrass(ok: (x: number, z: number) => boolean) {
    if (this.grass) {
      this.grass.removeFromParent();
      this.grass.geometry.dispose();
      (this.grass.material as THREE.Material).dispose();
      this.grass.dispose();
      this.grass = null;
    }
    if (!this.tier.grass) return;
    const { w, d } = this.state!.project.plot;
    this.grass = lawn(this.mats, ok, w, d, GROUND, Math.round((this.tier.grass * w * d) / 250));
    this.scene.add(this.grass);
  }

  private placeModels() {
    const left: Placed[] = [];
    for (const q of this.placed) {
      const src = this.models.get(q.n);
      if (src) this.kit!.model(src, q.m, q.zone, q.layer === 'fresh' ? this.fresh : this.house);
      else left.push(q);
    }
    this.placed = left;
  }
  /** Models have arrived. */
  private plant() {
    if (this.gone) return;
    if (this.kit) {
      this.placeModels();
      this.spread();
    }
    this.plantLane();
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = 3;
    this.check();
  }

  private plantLane() {
    if (this.laneTrees || !this.lanePlants.length) return;
    if (!this.models.get('tree-a') || !this.models.get('bush')) return;
    this.laneTrees = grove(this.models, this.lanePlants, (n) => new THREE.BufferAttribute(new Float32Array(n.count * 3), 3));
    this.lane.add(this.laneTrees);
    this.lightLane();
  }

  private drawAround() {
    const on = !!this.state!.around;
    if (on) {
      const { plot } = this.state!.project;
      const gate = this.path()[0]?.x ?? plot.w / 2;
      const key = [plot.w, plot.d, gate].join();
      if (key !== this.laneKey) {
        this.traffic?.dispose();
        this.traffic = null;
        this.clear(this.lane);
        this.lane.clear();
        this.laneTrees = null;
        this.laneKey = key;
        this.laneKit = new Kit(this.mats, 1);
        this.laneKit.zone('out', [-1, 0, -1], [1, 2, 1], 2);
        this.lanePlants = neighbourhood(this.laneKit, plot, this.X(gate), GROUND);
        this.lots.clear();
        this.laneKit.meshes(this.lane, (l) => {
          if (!l) return this.lane;
          let g = this.lots.get(l);
          if (!g) {
            this.lots.set(l, (g = new THREE.Group()));
            this.lane.add(g);
          }
          return g;
        });
        this.traffic = new Traffic(this.mats, plot, GROUND);
        this.lane.add(this.traffic.group);
        this.lightLane();
        this.plantLane();
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    if (this.lane.visible !== on) this.renderer.shadowMap.needsUpdate = true;
    this.lane.visible = on;
    this.floorShade.visible = !on;
  }

  // ---------------------------------------------------------------- light

  private dayNow(): Daylight {
    const s = this.state!;
    const sun = sunAt(s.month, s.hour);
    const [x, y, z] = sunVector(sun, s.project.plot.road);
    return daylight(sun, [x, z, y]);
  }
  /** Sets the sun, the sky and the reflections. The calculated light of the same moment must always change together with them. */
  private shineSun(day: Daylight) {
    const s = this.state!;
    this.day = day;
    const { dir, sun: c } = this.day;
    this.sun.position.set(dir[0] * 60, Math.max(0.03, dir[1]) * 60, dir[2] * 60);
    this.sun.color.setRGB(c[0], c[1], c[2]);
    this.sun.visible = c[0] > 0.02;
    const size = Math.hypot(s.project.plot.w, s.project.plot.d) / 2 + (s.around ? 3.5 : 0.5);
    Object.assign(this.sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 5, far: 130 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
    this.far = openSky(this.day);
    this.mats.shared.uOpenSky.value = this.far.open;
    this.mats.glow(this.day.lamps);
    const total = this.outside();
    this.scene.environment = this.sky.set(this.day, s.around ? 0 : 0.55 * total);
    const h = this.day.horizon.map((v, i) => v * 0.7 + this.day.zenith[i] * 0.2);
    this.scene.fog = s.around ? new THREE.Fog(new THREE.Color().setRGB(h[0], h[1], h[2]), 45, 270) : null;
    this.lightLane();
    this.dirty = 3;
  }
  /** How bright a level surface in the open is. */
  private outside() {
    const { sun, dir } = this.day;
    return Math.max(0.03, this.far.open * 1.1 + (sun[0] * 0.3 + sun[1] * 0.6 + sun[2] * 0.1) * Math.max(0.25, dir[1]) * 0.9);
  }

  private lightLane() {
    this.laneKit?.shine(this.far.sh, this.far.bad);
    this.traffic?.light(this.day, this.far.sh, this.far.bad, Math.max(0, 1 - (this.far.open * 1.1) / this.outside()) * 0.92);
    this.laneTrees?.children.forEach((o) => {
      const m = o as THREE.InstancedMesh;
      const n = m.geometry.attributes.normal;
      const gi = m.geometry.attributes.gi as THREE.BufferAttribute;
      const inside = m.userData.light as (i: number) => number;
      const c = [0, 0, 0];
      for (let i = 0; i < n.count; i++) {
        shine(this.far.sh, 0, n.getX(i), n.getY(i), n.getZ(i), c);
        const f = inside(i);
        gi.setXYZ(i, Math.max(0, c[0] * f), Math.max(0, c[1] * f), Math.max(0, c[2] * f));
      }
      gi.needsUpdate = true;
    });
  }

  private askDay() {
    const s = this.state!;
    this.asked++;
    if (!this.worker || !this.question) return this.plain();
    const key = `${this.keyNow}|${s.hour}|${s.month}|${s.project.plot.road}`;
    const known = this.saved.get(key);
    this.tellBusy(!known);
    if (known) {
      this.saved.delete(key);
      this.saved.set(key, known);
      this.answered = this.shown = this.asked;
      this.shineSun(this.coming);
      return this.use(known, known.w, known.h);
    }
    this.waiting.set(this.asked, { key, house: this.keyNow, day: this.coming });
    if (this.inWorker === this.keyNow) this.worker.postMessage({ type: 'day', id: this.asked, day: this.coming } satisfies Ask);
    else {
      this.inWorker = this.keyNow;
      // The old light belongs to the old walls.
      this.light = null;
      this.mats.shared.uLit.value = 0;
      this.shineSun(this.coming);
      this.worker.postMessage({ ...this.question, id: this.asked, day: this.coming } satisfies Ask);
    }
  }
  private tellBusy(b: boolean) {
    if (b !== this.busy) this.onBusy?.((this.busy = b));
  }
  /** Open questions to the light calculation, with the moment of the day each one is about. */
  private waiting = new Map<number, { key: string; house: string; day: Daylight }>();
  private shown = 0;

  private heard(a: Answer) {
    const q = this.waiting.get(a.id);
    // An answer about an earlier position of the sun is still welcome while the slider moves, but never one about other walls.
    if (this.gone || !q || a.id < this.shown || q.house !== this.keyNow || !this.kit?.packed) return;
    const { width, height } = this.kit.packed;
    this.shown = a.id;
    if (q.day !== this.day) this.shineSun(q.day);
    this.use(a, width, height);
    const latest = a.id === this.asked;
    if (latest) this.tellBusy(false);
    if (!a.done) return;
    this.saved.set(q.key, { ...a, w: width, h: height });
    if (this.saved.size > 8) this.saved.delete(this.saved.keys().next().value!);
    for (const id of [...this.waiting.keys()]) if (id <= a.id) this.waiting.delete(id);
    if (!latest) return;
    this.answered = a.id;
    this.check();
  }

  private use(a: Answer, w: number, h: number) {
    const t = new THREE.DataTexture(a.picture, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    this.pictures?.dispose();
    this.pictures = t;
    this.mats.setLight(t);
    this.light = { sh: a.sh, bad: a.bad };
    this.spread();
    this.dirty = 3;
  }

  /** Gives furniture, trees and grass the light of the place where they stand. */
  private spread() {
    if (!this.light || !this.kit) return;
    const { sh, bad } = this.light;
    this.kit.shine(sh, bad);
    if (this.grass) {
      const gi = this.grass.geometry.attributes.gi as THREE.InstancedBufferAttribute;
      const c = [0, 0, 0];
      (this.grass.userData.places as THREE.Matrix4[]).forEach((m, i) => {
        this.kit!.around('out', sh, bad, m.elements[12], m.elements[13] + 0.2, m.elements[14], 0, 1, 0, c);
        gi.setXYZ(i, c[0], c[1], c[2]);
      });
      gi.needsUpdate = true;
    }
    for (const f of this.fans) {
      const { x, y, z } = f.userData.place;
      const gi = f.geometry.attributes.gi as THREE.BufferAttribute;
      const n = f.geometry.attributes.normal;
      const c = [0, 0, 0];
      for (let i = 0; i < gi.count; i++) {
        this.kit.around(f.userData.zone, sh, bad, x, y, z, n.getX(i), -Math.abs(n.getY(i)), n.getZ(i), c);
        gi.setXYZ(i, c[0], c[1], c[2]);
      }
      gi.needsUpdate = true;
    }
  }

  /** Without the calculation the house still shows, in even light. */
  private plain() {
    this.worker = null;
    this.tellBusy(false);
    this.shineSun(this.coming);
    this.light = { sh: this.evenly(), bad: new Uint8Array((this.question?.probes.length ?? 0) / 3) };
    this.spread();
    this.answered = this.asked;
    this.mats.shared.uLit.value = 1;
    this.dirty = 3;
    this.check();
  }
  private evenly() {
    const n = (this.question?.probes.length ?? 0) / 3;
    const out = new Float32Array(n * SIDES);
    for (let i = 0; i < n; i++) out.set(this.far.sh.subarray(0, SIDES).map((v) => v * 0.6), i * SIDES);
    return out;
  }

  // ---------------------------------------------------------------- walking

  private path(): TourPoint[] {
    const { project: p, building: b } = this.state!;
    return tourPath(p.rooms.filter((r) => this.here(r.id)), b);
  }

  private startTour() {
    const path = this.path();
    this.enter();
    if (path.length < 2) return;
    this.tour = { path, i: 1, hold: 0.6 };
  }

  private legs: Walker | null = null;
  private walker(): Walker {
    return (this.legs ??= new Walker(this.state!.project, this.state!.building, this.here, this.solids));
  }
  private floorAt = (x: number, y: number, z: number) => this.walker().floorAt(x, y, z);
  private blocked = (x: number, y: number, z: number, rad = BODY) => this.walker().blocked(x, y, z, rad);
  private solidAt = () => this.blocked(this.me.x, this.me.y, this.me.z, 0.02);

  private setRoom(id: string | null) {
    if (id === this.roomNow) return;
    this.roomNow = id;
    this.onRoom?.(id);
  }

  /** The spot on the floor under a point of the screen, stopping in front of walls. */
  private floorUnder(cx: number, cy: number): { x: number; y: number; z: number } | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Vector3(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    if (ray.y > -0.02) return null;
    const me = this.me;
    const { plot } = this.state!.project;
    // March over the floor, so stairs and the step at the door are found too.
    let last: { x: number; y: number; z: number } | null = null;
    let z = me.z;
    const eye = this.camera.position;
    for (let far = 0.4; far < 24; far += 0.08) {
      const x = eye.x + ray.x * far + plot.w / 2;
      const y = eye.z + ray.z * far + plot.d / 2;
      const h = eye.y + ray.y * far;
      if (x < 0 || y < 0 || x > plot.w || y > plot.d) break;
      if (this.solids.some((q) => h > q.z0 && h < q.z1 && x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.d)) break;
      const f = this.floorAt(x, y, z);
      if (Math.abs(f - z) < 0.75) z = f;
      last = { x, y, z };
      if (h <= z + 0.02) return last;
    }
    return last && last.z < eye.y ? last : null;
  }

  private point(cx: number, cy: number) {
    if (this.mode !== 'walk' || this.route.length) return;
    const p = this.floorUnder(cx, cy);
    this.ring.visible = !!p && !this.blocked(p.x, p.y, p.z);
    if (p) this.ring.position.set(this.X(p.x), p.z + 0.025, this.Z(p.y));
  }

  private walkTo(cx: number, cy: number) {
    const p = this.floorUnder(cx, cy);
    if (!p) return;
    this.route = this.walker().find(this.me, p);
    const end = this.route[this.route.length - 1];
    this.ring.visible = !!end;
    if (end) this.ring.position.set(this.X(end.x), this.floorAt(end.x, end.y, p.z) + 0.025, this.Z(end.y));
  }

  private walk(dt: number) {
    const me = this.me;
    const k = (...a: string[]) => a.some((q) => this.keys.has(q));
    const turn = Number(k('arrowleft', 'q')) - Number(k('arrowright', 'e'));
    this.look.yaw += turn * dt * 1.7;
    let f = Number(k('w', 'arrowup')) - Number(k('s', 'arrowdown')) - this.stick.y;
    let r = Number(k('d')) - Number(k('a')) + this.stick.x;
    const len = Math.hypot(f, r);
    if (len > 1) (f /= len), (r /= len);
    // Turning and walking start and stop softly.
    const soft = 1 - Math.exp(-dt * 16);
    const [dy, dp] = [this.look.yaw * soft, this.look.pitch * soft];
    me.yaw += dy;
    this.look.yaw -= dy;
    me.pitch = Math.max(-1.25, Math.min(1.25, me.pitch + dp));
    this.look.pitch -= dp;
    const go = this.route[0];
    if (go) {
      const [x, y] = [go.x - me.x, go.y - me.y];
      const dist = Math.hypot(x, y);
      if (dist < 0.08) {
        this.route.shift();
        if (!this.route.length) this.ring.visible = false;
      } else {
        const left = this.route.reduce((s, q, i) => s + (i ? Math.hypot(q.x - this.route[i - 1].x, q.y - this.route[i - 1].y) : dist), 0);
        const v = Math.min(dist, dt * Math.min(2.4, 0.5 + left * 2.2));
        me.x += (x / dist) * v;
        me.y += (y / dist) * v;
        // Look where the way leads, unless the person is looking around.
        if (!this.drag && dist > 0.25) me.yaw += turnTo(me.yaw, Math.atan2(-x, -y)) * Math.min(1, dt * 2.6);
      }
    }
    const grip = 1 - Math.exp(-dt * 11);
    this.speed.f += (f - this.speed.f) * grip;
    this.speed.r += (r - this.speed.r) * grip;
    if (!go && Math.hypot(this.speed.f, this.speed.r) > 0.02) {
      const v = 2.4 * dt;
      const dx = (-Math.sin(me.yaw) * this.speed.f + Math.cos(me.yaw) * this.speed.r) * v;
      const dz = (-Math.cos(me.yaw) * this.speed.f - Math.sin(me.yaw) * this.speed.r) * v;
      const stuck = this.blocked(me.x, me.y, me.z);
      if (stuck || !this.blocked(me.x + dx, me.y, me.z)) me.x += dx;
      if (stuck || !this.blocked(me.x, me.y + dz, me.z)) me.y += dz;
      const { plot } = this.state!.project;
      me.x = Math.max(0.2, Math.min(plot.w - 0.2, me.x));
      me.y = Math.max(0.2, Math.min(plot.d - 0.2, me.y));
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
      const turn = turnTo(me.yaw, Math.atan2(-dx, -dy));
      me.yaw += turn * Math.min(1, dt * 3.2);
      const v = Math.min(dist, 1.45 * dt * Math.max(0.12, Math.cos(turn)));
      me.x += (dx / dist) * v;
      me.y += (dy / dist) * v;
    }
    me.pitch += (-0.06 - me.pitch) * Math.min(1, dt * 2);
    me.z += (this.floorAt(me.x, me.y, me.z) - me.z) * Math.min(1, dt * 7);
  }

  // ---------------------------------------------------------------- drawing

  /** The eye gets used to the light around it, but not completely, as a good camera would show it. */
  private adapt(speed: number): boolean {
    const total = this.outside();
    let around = total * 0.42;
    if (this.mode !== 'orbit' && this.light && this.kit) {
      const p = this.camera.position;
      const inside = this.kit.at(this.light.sh, this.light.bad, p.x, p.y, p.z);
      around = Math.max(0.004, inside.id === 'out' ? total * 0.42 : inside.light);
    } else if (this.mode !== 'orbit' && this.roomNow) around = this.far.open * 0.35;
    // An evening should still look like an evening.
    const open = (KEY / total) * (1 - 0.45 * this.day.lamps);
    const gain = Math.min(45, (total * 0.42) / around);
    const want = open * (gain < 1 ? gain : Math.pow(gain, 0.92)) * (1 + 0.4 * Math.max(0, Math.min(1, (gain - 1) / 3)));
    const change = (want - this.exposure) * Math.min(1, speed);
    this.exposure += change;
    const dim = this.mode === 'orbit' ? 1 : Math.min(1, 2.1 / (this.exposure / open));
    this.mats.shared.uDim.value = this.sky.mesh.material.uniforms.uDim.value = dim;
    // Seen from outside, a lit room is brought closer to the evening around it.
    this.mats.shared.uIndoors.value = this.mode !== 'orbit' && this.roomNow ? 1 : 1 - 0.62 * this.day.lamps;
    const f = 1 / this.exposure;
    this.ring.material.color.setRGB(f, f, f * 0.96);
    for (const o of this.later.children) ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setRGB(0.05 * f, 0.22 * f, 0.75 * f);
    return Math.abs(change) > this.exposure * 0.002;
  }

  /** Polished floors show a soft picture of the room. */
  private reflect() {
    const u = this.mats.shared;
    u.uMirrorOn.value = 0;
    if (!this.mirror || this.mode === 'orbit' || !this.roomNow) return;
    const level = this.me.z > 1.5 ? FLOOR_1 + 0.02 : 0;
    const c = this.mirror.camera;
    const from = this.camera;
    c.projectionMatrix.copy(from.projectionMatrix);
    c.position.set(from.position.x, 2 * level - from.position.y, from.position.z);
    const e = new THREE.Euler().setFromQuaternion(from.quaternion, 'YXZ');
    c.rotation.set(-e.x, e.y, 0, 'YXZ');
    c.updateMatrixWorld();
    // Cut away everything below the floor.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -level - 0.004).applyMatrix4(c.matrixWorldInverse);
    const cut = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const m = c.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(cut.x) + m[8]) / m[0], (Math.sign(cut.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]);
    cut.multiplyScalar(2 / cut.dot(q));
    [m[2], m[6], m[10], m[14]] = [cut.x, cut.y, cut.z + 1, cut.w];
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    u.uMirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const old = this.renderer.getRenderTarget();
    if (this.grass) this.grass.visible = false;
    u.uMirror.value = null;
    this.renderer.setRenderTarget(this.mirror.target);
    this.renderer.clear();
    this.renderer.render(this.scene, c);
    u.uMirror.value = this.mirror.target.texture;
    this.renderer.setRenderTarget(old);
    if (this.grass) this.grass.visible = true;
    u.uMirrorOn.value = 1;
    u.uMirrorY.value = level;
  }

  /** From above, nothing may stand between the viewer and the family's house. */
  private clearView() {
    const walk = this.mode !== 'orbit';
    const c = this.camera.position;
    const far = Math.hypot(c.x, c.z);
    this.lots.forEach((g, name) => {
      if (name === 'wires') return void (g.visible = walk);
      const [x, z] = name.split(':').slice(1).map(Number);
      const along = (x * c.x + z * c.z) / far;
      const aside = Math.abs(x * c.z - z * c.x) / far;
      g.visible = walk || along < 6 || aside > 8.5 + along * 0.12 || c.y > 3.4 * Math.max(1, (far - along) * 0.4 + 6);
    });
  }

  private draw() {
    this.clearView();
    this.reflect();
    this.post.render(this.scene, this.camera, this.exposure, this.mode === 'orbit' ? 0.9 : 0.42, this.state?.around || this.mode !== 'orbit' ? 0.05 + 0.06 * this.day.lamps : 0);
    if (!this.proven) this.prove();
    this.onFrame?.();
  }
  /** The first frame of each quality is checked. If the graphics chip refuses it, a simpler quality takes over. */
  private proven = false;
  private prove() {
    this.proven = true;
    const gl = this.renderer.getContext();
    let wrong = false;
    for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++) wrong = true;
    if (!wrong || gl.isContextLost() || this.level === 'low') return;
    this.apply(this.level === 'high' ? 'medium' : 'low');
  }

  private tick = (now: number) => {
    if (this.gone) return;
    this.frame = requestAnimationFrame(this.tick);
    const real = Math.max(0, (now - this.last) / 1000 || 0);
    const dt = Math.min(0.05, real);
    this.last = now;
    const s = this.state;
    if (!s || document.hidden || this.paused) return;
    const u = this.mats.shared;
    if (this.light && u.uLit.value < 1) {
      u.uLit.value = this.calm ? 1 : Math.min(1, u.uLit.value + Math.min(0.2, real) * 2.2);
      this.dirty = Math.max(1, this.dirty);
    }
    if (this.rise < 1) {
      this.rise = Math.min(1, this.rise + Math.min(0.2, real) / 1.3);
      const t = 1 - (1 - this.rise) ** 3;
      this.fresh.scale.y = Math.max(0.001, t);
      this.fresh.position.y = GROUND * (1 - t);
      this.renderer.shadowMap.needsUpdate = true;
      this.dirty = Math.max(1, this.dirty);
    }
    const moving = this.mode !== 'orbit';
    // Life on the lane goes on while people look at the house, unless they asked for less movement or the device has no graphics chip.
    if (this.traffic && s.around && !this.calm && !this.soft) {
      this.traffic.move(Math.min(0.1, real));
      this.dirty = Math.max(1, this.dirty);
    }
    if (moving) {
      // On a slow device one frame covers a longer time, taken in short steps so nobody slips through a wall.
      if (!this.fly || this.fly.t > 0.75) for (let left = Math.min(0.3, real); left > 0.001 && this.mode !== 'orbit'; left -= 0.04) {
        const step = Math.min(0.04, left);
        this.mode === 'tour' ? this.follow(step) : this.walk(step);
      }
      if ((this.mode as ViewMode) === 'orbit') return;
      const me = this.me;
      this.camera.position.set(this.X(me.x), me.z + EYE, this.Z(me.y));
      this.camera.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
      const r = s.project.rooms.find((q) => this.here(q.id) && (q.floor ? me.z > 2 : me.z < 1.5) && me.x > q.x && me.x < q.x + q.w && me.y > q.y && me.y < q.y + q.d);
      this.setRoom(r?.id ?? null);
      if (Math.abs(me.x - this.told.x) + Math.abs(me.y - this.told.y) > 0.02 || Math.abs(me.yaw - this.told.yaw) > 0.02) {
        this.told = { x: me.x, y: me.y, yaw: me.yaw };
        this.onPlace?.({ x: me.x, y: me.y, yaw: me.yaw, floor: me.z > 1.5 ? 1 : 0 });
      }
      u.uTime.value += dt;
      this.sky.mesh.material.uniforms.uTime.value += dt;
      if (!this.calm) this.spin += dt * 2.6;
      for (const f of this.fans) {
        const { x, y, z } = f.userData.place;
        f.setMatrixAt(0, new THREE.Matrix4().makeRotationY(this.spin).setPosition(x, y, z));
        f.instanceMatrix.needsUpdate = true;
      }
      this.dirty = Math.max(1, this.dirty);
    } else if (!this.fly) this.orbit.update(dt);
    if (this.fly) {
      const f = this.fly;
      f.t = Math.min(1, f.t + Math.min(0.2, real) / f.long);
      const t = ease(f.t);
      const [p, q] = [this.camera.position.clone(), this.camera.quaternion.clone()];
      const goal = moving ? WALK_FOV : ORBIT_FOV;
      this.camera.position.lerpVectors(f.p, p, t);
      this.camera.quaternion.slerpQuaternions(f.q, q, t);
      this.camera.fov = f.fov + (goal - f.fov) * t;
      this.camera.updateProjectionMatrix();
      this.dirty = Math.max(1, this.dirty);
      this.adapt(dt * 3);
      this.draw();
      if (!moving) (this.camera.position.copy(p), this.camera.quaternion.copy(q));
      if (f.t >= 1) {
        this.fly = null;
        this.camera.fov = goal;
        this.camera.updateProjectionMatrix();
        this.dirty = 2;
      }
      return;
    }
    if (this.adapt(moving ? dt * 3.5 : 1)) this.dirty = Math.max(1, this.dirty);
    if (!this.dirty) return void (this.slow = { n: 0, ms: 0 });
    this.dirty--;
    this.draw();
    this.pace(real);
  };

  /** Keeps movement smooth on weak devices by drawing fewer pixels first and fewer effects after that. */
  private pace(real: number) {
    if (this.wish !== 'auto' || real > 0.4 || real <= 0) return;
    this.slow.n++;
    this.slow.ms += real * 1000;
    if (this.slow.n < 45) return;
    const mean = this.slow.ms / this.slow.n;
    this.slow = { n: 0, ms: 0 };
    if (mean < 30) return;
    if (this.scale > 0.75) {
      this.scale *= 0.84;
      this.resize();
    } else if (this.level !== 'low') {
      this.scale = 1;
      this.apply(this.level === 'high' ? 'medium' : 'low');
    }
  }
}

