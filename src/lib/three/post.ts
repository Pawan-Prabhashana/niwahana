import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, unknown> = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });

const VIEW = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uInverse; uniform vec2 uPixel; varying vec2 vUv;
vec3 viewAt( vec2 p ) { p = ( floor( p / uPixel + 0.25 ) + 0.5 ) * uPixel; vec4 v = uInverse * vec4( vec3( p, texture2D( tDepth, p ).r ) * 2.0 - 1.0, 1.0 ); return v.xyz / v.w; }`;

/** Soft shade in corners and under furniture, worked out from how deep each pixel is. */
const SHADE = /* glsl */ `${VIEW}
uniform vec2 uScale; uniform float uRadius;
void main() {
  float raw = texture2D( tDepth, vUv ).r;
  if ( raw >= 1.0 ) { gl_FragColor = vec4( 1.0 ); return; }
  vec3 P = viewAt( vUv );
  vec3 r = viewAt( vUv + vec2( uPixel.x, 0.0 ) ) - P, l = P - viewAt( vUv - vec2( uPixel.x, 0.0 ) );
  vec3 u = viewAt( vUv + vec2( 0.0, uPixel.y ) ) - P, d = P - viewAt( vUv - vec2( 0.0, uPixel.y ) );
  vec3 dx = abs( r.z ) < abs( l.z ) ? r : l, dy = abs( u.z ) < abs( d.z ) ? u : d;
  vec3 N = normalize( cross( dx, dy ) );
  float noise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  vec2 reach = min( vec2( 0.16 ), uRadius * uScale / max( 0.05, -P.z ) );
  float dark = 0.0;
  for ( int i = 0; i < COUNT; i ++ ) {
    float t = ( float( i ) + 0.5 ) / float( COUNT );
    float a = ( float( i ) + noise ) * 2.39996323;
    vec3 v = viewAt( vUv + vec2( cos( a ), sin( a ) ) * reach * t ) - P;
    float far = dot( v, v );
    float up = dot( v, N ) - 0.004 + P.z * 0.0009;
    float fade = max( 0.0, 1.0 - far / ( uRadius * uRadius ) );
    dark += max( 0.0, up ) / ( far + 0.002 ) * fade * fade * sqrt( far + 0.0004 ) ;
  }
  gl_FragColor = vec4( clamp( 1.0 - dark * 2.1 / float( COUNT ), 0.0, 1.0 ), 0.0, 0.0, 1.0 );
}`;
const SOFTEN = /* glsl */ `${VIEW}
uniform sampler2D tMap; uniform vec2 uStep;
void main() {
  float z = viewAt( vUv ).z, sum = 0.0, w = 0.0;
  for ( int i = - 3; i <= 3; i ++ ) {
    vec2 p = vUv + uStep * float( i );
    float f = exp( - float( i * i ) / 7.0 ) * max( 0.0, 1.0 - abs( viewAt( p ).z - z ) / ( 0.05 - z * 0.02 ) );
    sum += texture2D( tMap, p ).r * f; w += f;
  }
  gl_FragColor = vec4( w > 0.0 ? sum / w : 1.0, 0.0, 0.0, 1.0 );
}`;
const DOWN = /* glsl */ `
uniform sampler2D tMap; uniform vec2 uPixel; uniform float uCut; varying vec2 vUv;
vec3 at( float x, float y ) { return min( texture2D( tMap, vUv + uPixel * vec2( x, y ) ).rgb, vec3( 40.0 ) ); }
void main() {
  vec3 c = at( 0.0, 0.0 ) * 0.25 + ( at( 1.0, 1.0 ) + at( - 1.0, 1.0 ) + at( 1.0, - 1.0 ) + at( - 1.0, - 1.0 ) ) * 0.125 + ( at( 2.0, 0.0 ) + at( - 2.0, 0.0 ) + at( 0.0, 2.0 ) + at( 0.0, - 2.0 ) ) * 0.0625;
  float b = max( c.r, max( c.g, c.b ) );
  gl_FragColor = vec4( c * ( uCut > 0.0 ? smoothstep( uCut, uCut * 4.0, b ) : 1.0 ), 1.0 );
}`;
const UP = /* glsl */ `
uniform sampler2D tMap; uniform vec2 uPixel; varying vec2 vUv;
void main() {
  vec3 c = vec3( 0.0 );
  for ( int x = - 1; x <= 1; x ++ ) for ( int y = - 1; y <= 1; y ++ ) c += texture2D( tMap, vUv + uPixel * vec2( float( x ), float( y ) ) ).rgb * ( x == 0 ? 2.0 : 1.0 ) * ( y == 0 ? 2.0 : 1.0 );
  gl_FragColor = vec4( c / 16.0, 1.0 );
}`;
/** Last step: shade, glow, exposure and film-like colours. */
const FINISH = /* glsl */ `
#include <common>
#include <tonemapping_pars_fragment>
uniform sampler2D tMap; uniform sampler2D tShade; uniform sampler2D tGlow; uniform float uShade; uniform float uGlow; uniform float uEdge; varying vec2 vUv;
void main() {
  vec3 c = texture2D( tMap, vUv ).rgb;
  #ifdef FULL
    c *= mix( 1.0, texture2D( tShade, vUv ).r, uShade );
    c += texture2D( tGlow, vUv ).rgb * uGlow;
  #endif
  vec2 q = vUv - 0.5;
  c *= 1.0 - uEdge * dot( q, q );
  c = FILM( c );
  // Film has deeper shadows and fuller colours than the plain conversion.
  c = pow( c, vec3( 1.32 ) );
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = clamp( mix( vec3( l ), c, 1.28 ), 0.0, 1.0 );
  gl_FragColor = sRGBTransferOETF( vec4( c, 1.0 ) );
  gl_FragColor.rgb += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
}`;

/** Draws the scene in high range colour and finishes it like a photograph. */
export class Post {
  private target: THREE.WebGLRenderTarget;
  private shade: THREE.WebGLRenderTarget[] = [];
  private glow: THREE.WebGLRenderTarget[] = [];
  private quad = new FullScreenQuad();
  private m: Record<'shade' | 'soften' | 'down' | 'up' | 'finish', THREE.ShaderMaterial>;
  private w = 1;
  private h = 1;

  constructor(private r: THREE.WebGLRenderer, readonly full: boolean, samples: number, count: number) {
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });
    if (full) {
      this.target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
      for (let i = 0; i < 2; i++) this.shade.push(new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, format: THREE.RGBAFormat }));
      for (let i = 0; i < 5; i++) this.glow.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    }
    const v2 = () => ({ value: new THREE.Vector2() });
    const depth = { tDepth: { value: this.target.depthTexture }, uInverse: { value: new THREE.Matrix4() } };
    this.m = {
      shade: pass(SHADE, { ...depth, uPixel: v2(), uScale: v2(), uRadius: { value: 0.5 } }, { COUNT: count }),
      soften: pass(SOFTEN, { ...depth, uPixel: v2(), tMap: { value: null }, uStep: v2() }),
      down: pass(DOWN, { tMap: { value: null }, uPixel: v2(), uCut: { value: 0 } }),
      up: pass(UP, { tMap: { value: null }, uPixel: v2() }),
      finish: pass(FINISH, { tMap: { value: this.target.texture }, tShade: { value: this.shade[0]?.texture ?? null }, tGlow: { value: this.glow[0]?.texture ?? null }, uShade: { value: 1 }, uGlow: { value: 0.06 }, uEdge: { value: 0.12 }, toneMappingExposure: { value: 1 } }, { FILM: 'AgXToneMapping', ...(full ? { FULL: 1 } : {}) }),
    };
    this.m.up.blending = THREE.AdditiveBlending;
    this.m.up.transparent = true;
  }

  size(w: number, h: number) {
    this.w = Math.max(1, Math.round(w));
    this.h = Math.max(1, Math.round(h));
    this.target.setSize(this.w, this.h);
    this.shade.forEach((t) => t.setSize(Math.ceil(this.w / 2), Math.ceil(this.h / 2)));
    this.glow.forEach((t, i) => t.setSize(Math.max(1, this.w >> (i + 1)), Math.max(1, this.h >> (i + 1))));
  }

  private run(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.r.setRenderTarget(to);
    this.quad.render(this.r);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, exposure: number, radius: number, glow: number) {
    const { r, m } = this;
    r.setRenderTarget(this.target);
    r.clear();
    r.render(scene, camera);
    const auto = r.autoClear;
    r.autoClear = false;
    if (this.full) {
      const [w, h] = [this.shade[0].width, this.shade[0].height];
      m.shade.uniforms.uInverse.value = m.soften.uniforms.uInverse.value = camera.projectionMatrixInverse;
      m.shade.uniforms.uPixel.value.set(1 / this.w, 1 / this.h);
      m.soften.uniforms.uPixel.value.set(1 / this.w, 1 / this.h);
      m.shade.uniforms.uScale.value.set(camera.projectionMatrix.elements[0] / 2, camera.projectionMatrix.elements[5] / 2);
      m.shade.uniforms.uRadius.value = radius;
      this.run(m.shade, this.shade[0]);
      for (const [a, b, x, y] of [[0, 1, 1 / w, 0], [1, 0, 0, 1 / h]]) {
        m.soften.uniforms.tMap.value = this.shade[a].texture;
        m.soften.uniforms.uStep.value.set(x, y);
        this.run(m.soften, this.shade[b]);
      }
      this.glow.forEach((t, i) => {
        const from = i ? this.glow[i - 1] : this.target;
        m.down.uniforms.tMap.value = from.texture;
        m.down.uniforms.uPixel.value.set(1 / from.width, 1 / from.height);
        m.down.uniforms.uCut.value = i ? 0 : 0.9 / exposure;
        this.run(m.down, t);
      });
      for (let i = this.glow.length - 1; i > 0; i--) {
        m.up.uniforms.tMap.value = this.glow[i].texture;
        m.up.uniforms.uPixel.value.set(1 / this.glow[i].width, 1 / this.glow[i].height);
        this.run(m.up, this.glow[i - 1]);
      }
    }
    m.finish.uniforms.toneMappingExposure.value = exposure;
    m.finish.uniforms.uGlow.value = glow;
    this.run(m.finish, null);
    r.autoClear = auto;
  }

  dispose() {
    for (const t of [this.target, ...this.shade, ...this.glow]) t.dispose();
    this.target.depthTexture?.dispose();
    Object.values(this.m).forEach((x) => x.dispose());
    this.quad.dispose();
  }
}
