import * as THREE from 'three';

/** Scanned surfaces from Poly Haven (CC0) and a few of our own, stored in public/house/t. */
export type Look =
  | 'outer' | 'inner' | 'reveal' | 'ceiling' | 'panel' | 'plinth' | 'porcelain' | 'terrazzo' | 'cement' | 'glaze' | 'slab' | 'paving' | 'clay' | 'zinc' | 'zincBack' | 'timber' | 'door' | 'white' | 'cream'
  | 'glass' | 'mirror' | 'metal' | 'brass' | 'iron' | 'steel' | 'granite' | 'marble' | 'ceramic' | 'oak' | 'walnut' | 'sofa' | 'cushionA' | 'cushionB' | 'sheet' | 'duvet' | 'throw' | 'curtain' | 'rug' | 'rugEdge' | 'screen' | 'black' | 'lamp' | 'grass' | 'soil' | 'asphalt' | 'kerb' | 'paint' | 'roofFar' | 'bark' | 'palm' | 'leafA' | 'leafB' | 'frond' | 'fruit' | 'new' | 'newDark' | 'red' | 'leafC' | 'hill' | 'pane' | 'blade' | 'artA' | 'artB' | 'artC';

interface Recipe {
  /** Picture set in public/house/t. */
  set?: string;
  /** Metres that one picture covers. */
  size?: number;
  color?: string;
  /** Average light given back, for the bounced light. */
  albedo: [number, number, number];
  rough?: number;
  metal?: number;
  bump?: number;
  /** Use only the relief and shine of the picture, not its colour. */
  plain?: boolean;
  noRough?: boolean;
  extra?: THREE.MeshPhysicalMaterialParameters;
}

const RECIPES: Record<Look, Recipe> = {
  outer: { set: 'plaster', size: 2.6, color: '#f4e8d2', albedo: [0.76, 0.7, 0.58], rough: 0.95, bump: 0.7, noRough: true },
  inner: { set: 'plaster', size: 2.7, color: '#fbf8f1', albedo: [0.82, 0.8, 0.76], rough: 0.9, bump: 0.3, noRough: true },
  reveal: { set: 'plaster', size: 2.7, color: '#fbf8f1', albedo: [0.8, 0.78, 0.74], rough: 0.9, bump: 0.3, noRough: true },
  ceiling: { set: 'plaster', size: 2.2, color: '#fbf9f4', albedo: [0.85, 0.83, 0.79], rough: 0.95, bump: 0.2, noRough: true },
  panel: { color: '#f8f7f2', albedo: [0.82, 0.81, 0.77], rough: 0.95 },
  plinth: { set: 'concrete', size: 2, color: '#b9b8b4', albedo: [0.32, 0.31, 0.29], rough: 0.95, bump: 0.6 },
  porcelain: { set: 'porcelain', size: 1.2, albedo: [0.66, 0.64, 0.6], bump: 0.6 },
  terrazzo: { set: 'terrazzo', size: 1.2, albedo: [0.6, 0.56, 0.48], rough: 0.5, bump: 0.25 },
  cement: { set: 'concrete', size: 2, color: '#e9e4da', albedo: [0.36, 0.34, 0.31], rough: 0.75, bump: 0.35 },
  glaze: { set: 'glaze', size: 1.4, albedo: [0.78, 0.8, 0.79], bump: 0.7 },
  slab: { set: 'concrete', size: 2.4, color: '#f2efe8', albedo: [0.4, 0.38, 0.35], rough: 0.95, bump: 0.7 },
  paving: { set: 'paving', size: 1.6, albedo: [0.42, 0.4, 0.36], bump: 0.9 },
  clay: { set: 'clay', size: 1.15, albedo: [0.36, 0.12, 0.06], bump: 1.4 },
  zinc: { set: 'zinc', size: 1, albedo: [0.4, 0.42, 0.44], metal: 0.55, bump: 0.8 },
  zincBack: { set: 'zinc', size: 1, color: '#a9adb0', albedo: [0.28, 0.29, 0.3], metal: 0.3, bump: 0.8 },
  timber: { set: 'planks', size: 1.4, color: '#c9a37c', albedo: [0.24, 0.16, 0.1], rough: 0.8, bump: 0.7 },
  door: { set: 'walnut', size: 1.1, color: '#b0896a', albedo: [0.17, 0.09, 0.05], rough: 0.55, bump: 0.4 },
  white: { color: '#f6f5f1', albedo: [0.82, 0.81, 0.78], rough: 0.42 },
  cream: { color: '#e9e2d3', albedo: [0.72, 0.68, 0.58], rough: 0.5 },
  glass: { color: '#050a0b', albedo: [0, 0, 0], rough: 0.02, extra: { transparent: true, opacity: 0.13, envMapIntensity: 5, depthWrite: false, side: THREE.DoubleSide } },
  mirror: { color: '#dfe6e6', albedo: [0.6, 0.6, 0.6], rough: 0.04, metal: 1 },
  metal: { color: '#a4a9ad', albedo: [0.5, 0.5, 0.5], rough: 0.28, metal: 1 },
  brass: { color: '#c2a15f', albedo: [0.4, 0.3, 0.15], rough: 0.32, metal: 1 },
  iron: { color: '#2e3336', albedo: [0.05, 0.05, 0.05], rough: 0.5, metal: 0.6 },
  steel: { set: 'steel', size: 0.8, color: '#a9b0b5', albedo: [0.45, 0.45, 0.46], metal: 0.85, bump: 0.3 },
  granite: { set: 'granite', size: 0.9, albedo: [0.05, 0.05, 0.05] },
  marble: { set: 'stone', size: 1.4, color: '#ffffff', albedo: [0.7, 0.68, 0.64], rough: 0.4, bump: 0.2 },
  ceramic: { color: '#f8f8f6', albedo: [0.85, 0.85, 0.83], rough: 0.12, extra: { clearcoat: 0.6, clearcoatRoughness: 0.08 } },
  oak: { set: 'oak', size: 1.1, color: '#e8c79c', albedo: [0.42, 0.29, 0.17], rough: 0.6, bump: 0.4 },
  walnut: { set: 'walnut', size: 1, color: '#a8805f', albedo: [0.15, 0.08, 0.045], rough: 0.55, bump: 0.4 },
  sofa: { set: 'linen', size: 0.42, color: '#a9b0a6', albedo: [0.34, 0.37, 0.33], rough: 1, bump: 1.1 },
  cushionA: { set: 'boucle', size: 0.34, color: '#e8dcc6', albedo: [0.5, 0.44, 0.35], rough: 1, bump: 1 },
  cushionB: { set: 'velvet', size: 0.4, color: '#c98a35', albedo: [0.45, 0.22, 0.05], rough: 0.9, bump: 0.8 },
  sheet: { set: 'linen', size: 0.5, color: '#fbf9f4', albedo: [0.8, 0.78, 0.73], rough: 1, bump: 0.6 },
  duvet: { set: 'linen', size: 0.6, color: '#ece5d8', albedo: [0.68, 0.63, 0.54], rough: 1, bump: 0.8 },
  throw: { set: 'velvet', size: 0.5, color: '#4e6f78', albedo: [0.07, 0.15, 0.18], rough: 0.95, bump: 1 },
  curtain: { set: 'linen', size: 0.5, color: '#efe8da', albedo: [0.7, 0.66, 0.57], rough: 1, bump: 0.7, extra: { side: THREE.DoubleSide } },
  rug: { set: 'rug', size: 0.7, color: '#f6efe2', albedo: [0.42, 0.36, 0.27], rough: 1, bump: 1.4 },
  rugEdge: { set: 'linen', size: 0.3, color: '#7b6b55', albedo: [0.18, 0.13, 0.09], rough: 1 },
  screen: { color: '#07090b', albedo: [0.01, 0.01, 0.01], rough: 0.12, extra: { clearcoat: 1, clearcoatRoughness: 0.05 } },
  black: { color: '#1b1d1f', albedo: [0.02, 0.02, 0.02], rough: 0.45 },
  lamp: { color: '#fffaf0', albedo: [0.85, 0.83, 0.78], rough: 0.5, extra: { emissive: '#ffe2b4', emissiveIntensity: 0 } },
  grass: { set: 'grass', size: 2.6, albedo: [0.15, 0.165, 0.09], rough: 1, noRough: true },
  soil: { set: 'concrete', size: 1.6, color: '#8a6a4c', albedo: [0.2, 0.13, 0.08], rough: 1 },
  asphalt: { set: 'asphalt', size: 2.4, albedo: [0.13, 0.13, 0.12], bump: 0.7 },
  kerb: { set: 'concrete', size: 1.4, color: '#dcd9d0', albedo: [0.4, 0.39, 0.36], rough: 0.95 },
  paint: { set: 'plaster', size: 2.5, color: '#ffffff', albedo: [0.7, 0.66, 0.58], rough: 0.95, bump: 0.5, extra: { vertexColors: true } },
  roofFar: { set: 'clay', size: 1.15, color: '#ffffff', albedo: [0.3, 0.12, 0.07], bump: 1.2, extra: { vertexColors: true } },
  bark: { set: 'bark', size: 1, albedo: [0.2, 0.16, 0.12], rough: 1, noRough: true },
  palm: { set: 'palm', size: 1, albedo: [0.28, 0.24, 0.18], bump: 1 },
  leafA: { set: 'leafa', size: 0, albedo: [0.1, 0.18, 0.04], rough: 0.75, noRough: true, extra: { alphaTest: 0.45, side: THREE.DoubleSide } },
  leafB: { set: 'leafb', size: 0, color: '#fffbe0', albedo: [0.08, 0.17, 0.05], rough: 0.7, noRough: true, extra: { alphaTest: 0.45, side: THREE.DoubleSide } },
  frond: { set: 'frond', size: 0, albedo: [0.12, 0.2, 0.05], rough: 0.6, noRough: true, extra: { alphaTest: 0.35, side: THREE.DoubleSide } },
  fruit: { color: '#c9822e', albedo: [0.4, 0.2, 0.05], rough: 0.5 },
  new: { set: 'plaster', size: 1.6, color: '#f6b130', albedo: [0.8, 0.42, 0.05], rough: 0.9, bump: 0.7 },
  newDark: { set: 'concrete', size: 2, color: '#f0a524', albedo: [0.7, 0.36, 0.05], rough: 0.95, bump: 0.6 },
  leafC: { color: '#6f9a3c', albedo: [0.14, 0.24, 0.05], rough: 0.5, extra: { side: THREE.DoubleSide } },
  pane: { color: '#10171b', albedo: [0.02, 0.02, 0.02], rough: 0.06, extra: { emissive: '#ffbf73', emissiveIntensity: 0 } },
  artA: { set: 'arta', size: 0, albedo: [0.5, 0.42, 0.32], rough: 0.7, noRough: true },
  artB: { set: 'artb', size: 0, albedo: [0.45, 0.45, 0.38], rough: 0.7, noRough: true },
  artC: { set: 'artc', size: 0, albedo: [0.55, 0.5, 0.42], rough: 0.7, noRough: true },
  blade: { color: '#f3f1ea', albedo: [0.8, 0.79, 0.75], rough: 0.4, extra: { side: THREE.DoubleSide } },
  hill: { color: '#5d7f4d', albedo: [0.12, 0.2, 0.08], rough: 1 },
  red: { color: '#b3261e', albedo: [0.4, 0.05, 0.03], rough: 0.25, extra: { clearcoat: 0.8, clearcoatRoughness: 0.15 } },
};
export const albedoOf = (k: Look): [number, number, number] => RECIPES[k].albedo;
const WITH_NORMAL = new Set(['linen', 'boucle', 'velvet', 'leather', 'concrete', 'oak', 'walnut', 'planks', 'terrazzo', 'plaster', 'stone', 'rug', 'clay', 'zinc', 'asphalt', 'glaze', 'steel', 'palm', 'paving', 'porcelain', 'bark']);

/**
 * Light that reaches a surface indirectly comes from our own calculation, not from the sky picture.
 * Reflections of the sky fade indoors by the same measure, so a dark corner does not shine.
 */
const INDIRECT = /* glsl */ `
#if defined( RE_IndirectDiffuse )
  #ifdef USE_LIGHTMAP
    vec3 homeLight = texture2D( lightMap, vLightMapUv ).rgb * lightMapIntensity;
  #else
    vec3 homeLight = max( vHomeLight, vec3( 0.0 ) );
  #endif
  homeLight = mix( vec3( uOpenSky * 0.35 ), homeLight, uLit );
  irradiance += homeLight;
  float homeOpen = clamp( dot( homeLight, vec3( 0.3333 ) ) / uOpenSky, 0.0, 1.0 );
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  vec3 homeSky = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
  float homeGrey = dot( homeSky, vec3( 0.3333 ) );
  vec3 homeWarm = homeLight / max( 0.0001, dot( homeLight, vec3( 0.3333 ) ) );
  radiance += mix( homeWarm * mix( uOpenSky * 0.32, min( homeGrey, uOpenSky ), 0.2 ), homeSky, smoothstep( 0.25, 0.8, homeOpen ) ) * mix( homeOpen, 1.0, homeOpen ) * mix( 1.0, 0.6, metalnessFactor * ( 1.0 - homeOpen ) );
  #ifdef HOME_MIRROR
    if ( uMirrorOn > 0.5 && abs( vHomePlace.y - uMirrorY ) < 0.06 ) {
      vec4 mp = uMirrorMatrix * vec4( vHomePlace, 1.0 );
      vec2 mu = mp.xy / mp.w ;
      mu += ( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xy - geometryNormal.xy ) * - 0.12;
      radiance = textureLod( uMirror, clamp( mu, 0.002, 0.998 ), 1.0 + material.roughness * 5.5 ).rgb;
    }
  #endif
  #ifdef USE_CLEARCOAT
    clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness ) * homeOpen;
  #endif
#endif
`;

export class Materials {
  private mats = new Map<string, THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial>();
  private maps = new Map<string, THREE.Texture>();
  private loader = new THREE.TextureLoader();
  /** Shared by every surface: how bright an open place is, the time for the wind, and the calculated light picture. */
  readonly shared = {
    uOpenSky: { value: 1.6 },
    uTime: { value: 0 },
    /** Fades from even light to the calculated light. */
    uLit: { value: 0 },
    uMirror: { value: null as THREE.Texture | null },
    uMirrorOn: { value: 0 },
    uMirrorY: { value: 0 },
    uMirrorMatrix: { value: new THREE.Matrix4() },
    /** From inside a room, the bright world outside is dimmed a little, as a photographer would do. */
    uDim: { value: 1 },
    uRooms: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) },
  };
  private lightPicture: THREE.Texture | null = null;
  private waiting = 0;
  onReady?: () => void;

  constructor(private sharp: number, private onLoad: () => void) {}

  get loading() {
    return this.waiting > 0;
  }

  private map(set: string, kind: 'c' | 'n' | 'r', size: number): THREE.Texture {
    const key = `${set}-${kind}`;
    let t = this.maps.get(`${key}|${size}`);
    if (t) return t;
    const base = [...this.maps].find(([k]) => k.startsWith(`${key}|`))?.[1];
    if (base) {
      t = base.clone();
      this.maps.set(`${key}|${size}`, t);
      if (!base.image) {
        // The picture is still on its way.
        (t as { version: number }).version = 0;
        (base.userData.copies ??= []).push(t);
      }
    } else {
      this.waiting++;
      const done = () => {
        this.waiting--;
        for (const c of (t!.userData.copies ?? []) as THREE.Texture[]) c.needsUpdate = true;
        this.onLoad();
        if (!this.waiting) this.onReady?.();
      };
      t = this.loader.load(`/house/t/${key}.webp`, done, undefined, done);
      this.maps.set(`${key}|${size}`, t);
    }
    if (kind === 'c') t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = size ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    if (size) t.repeat.set(1 / size, 1 / size);
    t.anisotropy = this.sharp;
    return t;
  }

  /** `chart` surfaces read the light picture. All others carry their light in their corners. */
  get(k: Look, chart = false): THREE.MeshStandardMaterial {
    const key = `${k}${chart ? '#' : ''}`;
    const known = this.mats.get(key);
    if (known) return known;
    const r = RECIPES[k];
    const Kind = r.extra?.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    const m = new Kind({ color: r.color ?? '#ffffff', roughness: r.rough ?? 1, metalness: r.metal ?? 0, ...r.extra });
    if (r.set) {
      const size = r.size ?? 1;
      m.map = this.map(r.set, 'c', size);
      if (WITH_NORMAL.has(r.set)) {
        m.normalMap = this.map(r.set, 'n', size);
        m.normalScale.setScalar(r.bump ?? 1);
      }
      if (!r.noRough) m.roughnessMap = this.map(r.set, 'r', size);
    }
    m.name = k;
    // Sun-facing sides cast the shadow, so no light creeps in where a wall meets the floor.
    if (m.side === THREE.FrontSide) m.shadowSide = THREE.FrontSide;
    if (chart) {
      m.lightMap = this.lightPicture ?? blank();
      m.lightMap.channel = 1;
    }
    if (chart && ['porcelain', 'terrazzo', 'cement'].includes(k)) m.defines = { ...m.defines, HOME_MIRROR: 1 };
    this.lightUp(m, chart, k === 'leafA' || k === 'leafB' || k === 'frond' ? 'leaf' : '');
    this.mats.set(key, m);
    return m;
  }

  /** Adds our own indirect light to any standard material, including those of loaded models. */
  lightUp(m: THREE.MeshStandardMaterial, chart: boolean, sway: '' | 'leaf' | 'blade' = '') {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.shared);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uOpenSky, uLit, uMirrorOn, uMirrorY; uniform sampler2D uMirror; uniform mat4 uMirrorMatrix; uniform float uDim; uniform vec4 uRooms[ 16 ];\nvarying vec3 vHomePlace;${chart ? '' : '\nvarying vec3 vHomeLight;'}`).replace('#include <lights_fragment_maps>', INDIRECT).replace('#include <opaque_fragment>', `
  if ( uDim < 0.999 ) {
    float inHome = 0.0;
    for ( int i = 0; i < 16; i ++ ) inHome = max( inHome, step( uRooms[ i ].x, vHomePlace.x ) * step( vHomePlace.x, uRooms[ i ].z ) * step( uRooms[ i ].y, vHomePlace.z ) * step( vHomePlace.z, uRooms[ i ].w ) );
    outgoingLight *= mix( uDim, 1.0, inHome );
  }
  #include <opaque_fragment>`);
      // Leaves keep the light of their crown on both sides.
      if (sway === 'leaf') s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
      if (sway === 'leaf') s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
    reflectedLight.directDiffuse += directionalLights[ 0 ].color * diffuseColor.rgb * vec3( 0.9, 1.0, 0.45 ) * 0.045;
  #endif
  reflectedLight.indirectDiffuse *= 1.35;`);
      const wind = sway
        ? `vec4 far = modelMatrix * vec4( transformed, 1.0 );
           float push = ${sway === 'leaf' ? '0.018 * smoothstep( 0.0, 3.0, far.y )' : '0.05 * uv.y * uv.y'};
           transformed.x += push * sin( uTime * 1.3 + far.x * 0.9 + far.z * 0.7 );
           transformed.z += push * cos( uTime * 1.1 + far.x * 0.6 + far.y * 0.8 );`
        : '';
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying vec3 vHomePlace;${chart ? '' : '\nattribute vec3 gi;\nvarying vec3 vHomeLight;'}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${chart ? '' : 'vHomeLight = gi;'}\n${wind}\nvHomePlace = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`);
    };
    m.customProgramCacheKey = () => `home${chart ? 1 : 0}${sway}`;
  }

  setLight(t: THREE.Texture) {
    this.lightPicture = t;
    t.channel = 1;
    this.mats.forEach((m) => {
      if (m.lightMap) m.lightMap = t;
    });
  }

  /** Lamps glow in the evening. */
  glow(v: number) {
    this.get('lamp').emissiveIntensity = 0.15 + v * 1.6;
    this.get('pane').emissiveIntensity = v * 0.42;
  }

  dispose() {
    this.mats.forEach((m) => m.dispose());
    this.maps.forEach((t) => t.dispose());
  }
}

let empty: THREE.DataTexture | null = null;
/** Used until the first light calculation is ready. */
function blank() {
  if (!empty) {
    const v = THREE.DataUtils.toHalfFloat(0.75);
    empty = new THREE.DataTexture(new Uint16Array([v, v, v, THREE.DataUtils.toHalfFloat(1)]), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    empty.needsUpdate = true;
  }
  return empty;
}
