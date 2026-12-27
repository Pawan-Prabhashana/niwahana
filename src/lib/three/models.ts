import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Materials } from './materials';

/** Scanned and modelled objects from Poly Haven (CC0) and trees from ez-tree (MIT), stored in public/house/m. */
export type ModelName = 'chair-shell-stacking' | 'plant-floor-tall' | 'plant-table' | 'decor-vase-ceramic' | 'tree-a' | 'bush';

/** Loads each model once and shares it. */
export class Models {
  private known = new Map<ModelName, THREE.Object3D | null>();
  private asked = new Set<ModelName>();
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private gone = false;
  constructor(private mats: Materials, private onLoad: () => void) {}

  get(n: ModelName): THREE.Object3D | null {
    if (!this.asked.has(n)) {
      this.asked.add(n);
      this.loader.loadAsync(`/house/m/${n}.glb`).then((g) => this.ready(n, g.scene)).catch(() => this.ready(n, null));
    }
    return this.known.get(n) ?? null;
  }
  get loading() {
    return this.asked.size > this.known.size;
  }

  private ready(n: ModelName, o: THREE.Object3D | null) {
    if (this.gone) return;
    const leaves = n.startsWith('tree') || n === 'bush';
    o?.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      if (leaves) {
        const bark = (m.material as THREE.Material).name === 'b';
        m.material = this.mats.get(bark ? 'bark' : 'leafB');
        if (!bark) puff(m.geometry);
      }
      else this.mats.lightUp(m.material as THREE.MeshStandardMaterial, false);
    });
    this.known.set(n, o);
    // Everything appears together, so furniture does not pop up piece by piece.
    if (!this.loading) this.onLoad();
  }

  dispose() {
    this.gone = true;
    this.known.forEach((o) =>
      o?.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        const t = m.material as THREE.MeshStandardMaterial;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const) t[k]?.dispose();
        t.dispose();
      }),
    );
  }
}

/** Leaves are lit as one round crown instead of thousands of flat cards, which looks far more natural. */
function puff(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  const c = g.boundingBox!.getCenter(new THREE.Vector3());
  c.y -= (g.boundingBox!.max.y - g.boundingBox!.min.y) * 0.2;
  const p = g.attributes.position;
  const n = new Float32Array(p.count * 3);
  const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p as THREE.BufferAttribute, i).sub(c).normalize();
    b.fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, i);
    if (b.dot(a) < 0) b.negate();
    a.lerp(b, 0.25).normalize().toArray(n, i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
}
