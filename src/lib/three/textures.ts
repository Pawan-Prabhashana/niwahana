import * as THREE from 'three';

/** Small textures drawn in code, so nothing has to be downloaded. */
const cache = new Map<string, THREE.Texture>();
function make(name: string, size: number, metres: number, paint: (c: CanvasRenderingContext2D, s: number) => void): THREE.Texture {
  const hit = cache.get(name);
  if (hit) return hit;
  const el = document.createElement('canvas');
  el.width = el.height = size;
  paint(el.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(el);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / metres, 1 / metres);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  cache.set(name, t);
  return t;
}
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const speckle = (c: CanvasRenderingContext2D, s: number, n: number, dark: string, light: string) => {
  for (let i = 0; i < n; i++) {
    c.fillStyle = rnd() < 0.5 ? dark : light;
    c.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 2, 1 + rnd() * 2);
  }
};

export const textures = {
  grass: () => make('grass', 256, 4, (c, s) => { c.fillStyle = '#b4c98c'; c.fillRect(0, 0, s, s); speckle(c, s, 2600, '#a3ba79', '#c1d49c'); }),
  sheet: () => make('sheet', 128, 1, (c, s) => {
    const g = c.createLinearGradient(0, 0, s / 5, 0);
    for (let i = 0; i < 5; i++) {
      const x = (i * s) / 5;
      const q = c.createLinearGradient(x, 0, x + s / 5, 0);
      q.addColorStop(0, '#7d929b'); q.addColorStop(0.3, '#b2c4cb'); q.addColorStop(0.6, '#a2b5bd'); q.addColorStop(1, '#7d929b');
      c.fillStyle = q; c.fillRect(x, 0, s / 5 + 1, s);
    }
    void g;
  }),
  clay: () => make('clay', 128, 0.9, (c, s) => {
    c.fillStyle = '#b8532f'; c.fillRect(0, 0, s, s);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) {
      const x = (i * s) / 4; const y = (r * s) / 3;
      const q = c.createLinearGradient(x, 0, x + s / 4, 0);
      q.addColorStop(0, '#a54827'); q.addColorStop(0.4, '#dd7650'); q.addColorStop(1, '#a54827');
      c.fillStyle = q; c.fillRect(x + 1, y, s / 4 - 2, s / 3 - 3);
    }
  }),
  tile: () => make('tile', 256, 1.2, (c, s) => { c.fillStyle = '#e6dfd1'; c.fillRect(0, 0, s, s); speckle(c, s, 900, '#dcd4c4', '#efe9dd'); c.strokeStyle = '#c9c0ae'; c.lineWidth = 2; for (const v of [0, s / 2]) { c.strokeRect(v, -2, s / 2, s + 4); c.strokeRect(-2, v, s + 4, s / 2); } }),
  wet: () => make('wet', 256, 0.9, (c, s) => { c.fillStyle = '#c3d3d6'; c.fillRect(0, 0, s, s); c.strokeStyle = '#a5b8bc'; c.lineWidth = 2; for (let i = 0; i < 3; i++) { c.strokeRect((i * s) / 3, -2, s / 3, s + 4); c.strokeRect(-2, (i * s) / 3, s + 4, s / 3); } }),
  cement: () => make('cement', 256, 3, (c, s) => { c.fillStyle = '#c4c3bb'; c.fillRect(0, 0, s, s); speckle(c, s, 2200, '#b7b6ae', '#d0cfc8'); }),
  plaster: () => make('plaster', 256, 3, (c, s) => { c.fillStyle = '#f6eee0'; c.fillRect(0, 0, s, s); speckle(c, s, 1200, '#f1e8d7', '#faf4e8'); }),
  wood: () => make('wood', 128, 1, (c, s) => { c.fillStyle = '#74452a'; c.fillRect(0, 0, s, s); for (let i = 0; i < 40; i++) { c.fillStyle = rnd() < 0.5 ? '#6a3d24' : '#7f4e31'; c.fillRect(rnd() * s, 0, 1 + rnd() * 3, s); } }),
};
