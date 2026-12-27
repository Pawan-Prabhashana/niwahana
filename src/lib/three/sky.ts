import * as THREE from 'three';
import { type Sun } from '../house/sun';
import { type Daylight, SIDES, skyAt } from './light/bake';

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t) as [number, number, number];
const ease = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Colours and strength of the sun and the sky for a height of the sun. */
export function daylight(sun: Sun, dir: [number, number, number]): Daylight {
  const h = sun.height;
  const up = ease(-6, 3, h);
  const high = ease(0, 28, h);
  const strong = ease(-1, 14, h);
  const zenith = mix(mix([0.012, 0.018, 0.045], [0.2, 0.28, 0.5], up), [0.26, 0.5, 0.98], high);
  const horizon = mix(mix([0.03, 0.035, 0.06], [1.25, 0.82, 0.6], up), [1.2, 1.24, 1.28], high);
  const sunC = mix([5.2, 2.2, 0.8], [12.5, 11.4, 9.6], high).map((v) => v * strong) as [number, number, number];
  const total = (k: number) => (zenith[k] * 0.55 + horizon[k] * 0.45) * Math.PI + sunC[k] * Math.max(0, dir[1]);
  const land = [0.17, 0.175, 0.12].map((a, k) => (a * total(k)) / Math.PI) as [number, number, number];
  return { dir, sun: h > 0 ? sunC : [0, 0, 0], zenith, horizon, land, lamps: 1 - ease(1, 9, h) };
}

/** Light of the open sky for things far from the house, in the same form as the probes: eight equal points. */
export function openSky(l: Daylight): { sh: Float32Array; bad: Uint8Array; open: number } {
  const one = new Float32Array(SIDES);
  const N = 700;
  const c = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963229728653;
    const d = [Math.cos(a) * r, y, Math.sin(a) * r];
    skyAt(l, d[0], d[1], d[2], c);
    d.forEach((v, k) => { for (let j = 0; j < 3; j++) one[k * 6 + (v > 0 ? 0 : 3) + j] += c[j] * Math.abs(v) * ((4 * Math.PI) / N); });
  }
  const sh = new Float32Array(SIDES * 8);
  for (let i = 0; i < 8; i++) sh.set(one, i * SIDES);
  const open = ((l.zenith[0] + l.zenith[1] + l.zenith[2]) * 0.55 + (l.horizon[0] + l.horizon[1] + l.horizon[2]) * 0.45) * (Math.PI / 3) * 0.8;
  return { sh, bad: new Uint8Array(8), open: Math.max(0.05, open) };
}

const FRAG = /* glsl */ `
uniform vec3 uDir; uniform vec3 uSun; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uLand; uniform float uClouds; uniform float uDisc; uniform float uTime; uniform float uStudio; uniform float uDim; uniform float uRich;
varying vec3 vDir;
float hash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float fbm( vec2 p ) { float s = 0.0, a = 0.5; for ( int i = 0; i < 6; i ++ ) { s += a * noise( p ); p = p * 2.03 + vec2( 17.0, 9.2 ); a *= 0.5; } return s; }
void main() {
  vec3 d = normalize( vDir );
  float h = pow( 1.0 - max( 0.0, d.y ), 2.6 );
  float near = max( 0.0, dot( d, uDir ) );
  vec3 c = mix( uZenith, uHorizon, h ) * ( 1.0 + 0.32 * pow( near, 5.0 ) );
  c += uSun * ( 0.035 * pow( near, 60.0 ) + 0.09 * pow( near, 700.0 ) ) * step( 0.0, d.y );
  if ( uClouds > 0.0 && d.y > 0.02 ) {
    vec2 p = d.xz / ( d.y + 0.16 ) * 1.15 + uTime * 0.0035;
    float n = fbm( p + 0.35 * fbm( p * 1.7 ) );
    float cover = smoothstep( 0.5, 0.78, n ) * smoothstep( 0.02, 0.22, d.y );
    float lit = smoothstep( 0.2, - 0.12, fbm( p + uDir.xz * 0.16 + 0.35 * fbm( p * 1.7 ) ) - n );
    vec3 sky = uZenith * 0.45 + uHorizon * 0.55;
    vec3 cloud = sky * 1.05 + uSun * 0.19 * ( 0.35 + 0.65 * lit ) * ( 0.8 + 1.2 * pow( near, 8.0 ) );
    c = mix( c, cloud, cover * uClouds );
  }
  c += uSun * uDisc * smoothstep( 0.99988, 0.99996, near );
  if ( d.y < 0.0 ) c = mix( c, uLand, smoothstep( 0.0, - 0.03, d.y ) );
  if ( uStudio > 0.0 ) c = mix( vec3( 0.88, 0.9, 0.87 ), vec3( 0.98, 1.0, 0.975 ), smoothstep( - 0.9, 0.5, d.y ) ) * uStudio;
  // Only what people see gets a richer blue. The light that falls on the house stays as it is.
  c = max( vec3( 0.0 ), mix( vec3( dot( c, vec3( 0.3, 0.6, 0.1 ) ) ), c, uRich ) );
  gl_FragColor = vec4( c * uDim, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const VERT = /* glsl */ `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4( mat3( viewMatrix ) ) * vec4( position, 1.0 ); gl_Position = p.xyww; }`;

/** The sky, drawn from the same numbers that light the house. */
export class Sky {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private made: THREE.WebGLRenderTarget | null = null;
  private pmrem: THREE.PMREMGenerator;
  private side: THREE.Scene;
  private copy: THREE.ShaderMaterial;

  constructor(r: THREE.WebGLRenderer) {
    const u = () => ({ uDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Vector3() }, uZenith: { value: new THREE.Vector3() }, uHorizon: { value: new THREE.Vector3() }, uLand: { value: new THREE.Vector3() }, uClouds: { value: 0.9 }, uDisc: { value: 14 }, uTime: { value: 0 }, uStudio: { value: 0 }, uDim: { value: 1 }, uRich: { value: 1 } });
    const make = (depthTest: boolean) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u(), side: THREE.BackSide, depthWrite: false, depthTest });
    const g = new THREE.SphereGeometry(1, 48, 32);
    this.mesh = new THREE.Mesh(g, make(true));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.material.uniforms.uRich.value = 1.42;
    this.copy = make(false);
    this.copy.uniforms.uDisc.value = 0;
    this.side = new THREE.Scene();
    this.side.add(new THREE.Mesh(g, this.copy));
    this.pmrem = new THREE.PMREMGenerator(r);
  }

  /** Sets the colours and returns the picture used for reflections. */
  set(l: Daylight, studio: number): THREE.Texture {
    for (const m of [this.mesh.material, this.copy]) {
      const u = m.uniforms;
      u.uDir.value.set(...l.dir);
      u.uSun.value.set(...l.sun);
      u.uZenith.value.set(...l.zenith);
      u.uHorizon.value.set(...l.horizon);
      u.uLand.value.set(...l.land);
    }
    this.mesh.material.uniforms.uStudio.value = studio;
    const old = this.made;
    this.made = this.pmrem.fromScene(this.side, 0, 0.1, 10);
    old?.dispose();
    return this.made.texture;
  }

  dispose() {
    this.made?.dispose();
    this.pmrem.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.copy.dispose();
  }
}
