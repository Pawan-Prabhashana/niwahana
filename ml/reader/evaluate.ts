/**
 * Measures the floor plan reader with the same code the website runs.
 * Usage: npx tsx ml/reader/evaluate.ts <folder with test_x.npy and test_y.npy> <val|test|test_plain> [how many]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { halfToFloat, type Net, run } from '../../src/lib/ml/infer';
import { findRooms, normalise, SIZE } from '../../src/lib/ml/reader';

const [folder, set, limit] = process.argv.slice(2);
const npy = (f: string) => {
  const b = readFileSync(f);
  return b.subarray(10 + b.readUInt16LE(8));
};
const X = npy(`${folder}/${set}_x.npy`);
const Y = npy(`${folder}/${set}_y.npy`);
const n = SIZE * SIZE;
const homes = Math.min(X.length / n, Number(limit) || Infinity);
const bin = readFileSync('public/models/plan-reader.bin');
const net = JSON.parse(readFileSync('public/models/plan-reader.json', 'utf8')) as Net;
const weights = halfToFloat(new Uint16Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length)));
const NAMES = ['outside', 'wall', 'door', 'window', 'living', 'bedroom', 'bathroom', 'kitchen', 'veranda'];
const both = NAMES.map(() => 0);
const either = NAMES.map(() => 0);
let right = 0;
let [rooms, found, typed, extra, allRight] = [0, 0, 0, 0, 0];
/** The same counts without verandas, which are thin and often drawn without walls. */
let [mainRooms, mainRight, mainAll] = [0, 0, 0];

/** The true rooms: touching pixels of one room type. */
function truth(y: Uint8Array) {
  const seen = new Uint8Array(n);
  const house = y.reduce((a, v) => a + Number(v > 0), 0);
  const out: { kind: string; px: number[] }[] = [];
  for (let i = 0; i < n; i++) {
    if (seen[i] || y[i] < 4) continue;
    const px = [i];
    seen[i] = 1;
    for (let q = 0; q < px.length; q++)
      for (const [k, ok] of [[px[q] - 1, px[q] % SIZE > 0], [px[q] + 1, px[q] % SIZE < SIZE - 1], [px[q] - SIZE, px[q] >= SIZE], [px[q] + SIZE, px[q] < n - SIZE]] as [number, boolean][])
        if (ok && !seen[k] && y[k] === y[i]) {
          seen[k] = 1;
          px.push(k);
        }
    if (px.length > Math.max(24, house * 0.012)) out.push({ kind: NAMES[y[i]], px });
  }
  return out;
}

for (let h = 0; h < homes; h++) {
  const y = Uint8Array.from(Y.subarray(h * n, (h + 1) * n));
  const got = findRooms(run(net, weights, normalise(Float32Array.from(X.subarray(h * n, (h + 1) * n)))));
  for (let i = 0; i < n; i++) {
    const [a, b] = [got.labels[i], y[i]];
    if (a === b) (right++, both[a]++, either[a]++);
    else (either[a]++, either[b]++);
  }
  // The network has no dining type. Those rectangles are the second half of an L-shaped living room.
  got.rooms = got.rooms.filter((r) => r.kind !== 'dining');
  const used = new Set<number>();
  let good = 0;
  let main = 0;
  const real = truth(y);
  for (const t of real) {
    let best = 0;
    let at = -1;
    got.rooms.forEach((r, i) => {
      if (used.has(i)) return;
      const [x0, y0, x1, y1] = [r.x, r.y, r.x + r.w, r.y + r.d].map((v) => v * SIZE);
      const inside = t.px.reduce((a, p) => a + Number(p % SIZE >= x0 && p % SIZE < x1 && Math.floor(p / SIZE) >= y0 && Math.floor(p / SIZE) < y1), 0);
      const iou = inside / (t.px.length + (x1 - x0) * (y1 - y0) - inside);
      if (iou > best) (best = iou), (at = i);
    });
    rooms++;
    if (best < 0.5) continue;
    used.add(at);
    found++;
    if (got.rooms[at].kind === t.kind) {
      typed++;
      good++;
      if (t.kind !== 'veranda') main++;
    }
  }
  const inHouse = real.filter((t) => t.kind !== 'veranda').length;
  mainRooms += inHouse;
  mainRight += main;
  if (main === inHouse && got.rooms.filter((r) => r.kind !== 'veranda').length === inHouse) mainAll++;
  extra += got.rooms.length - used.size;
  if (good === real.length && got.rooms.length === real.length) allRight++;
}
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const report = { homes, pixelsRight: r3(right / (homes * n)), meanIoU: r3(both.reduce((a, v, i) => a + v / either[i], 0) / 9), iou: Object.fromEntries(NAMES.map((k, i) => [k, r3(both[i] / either[i])])), rooms, roomsFound: r3(found / rooms), typeRightWhenFound: r3(typed / found), extraRoomsPerHome: r3(extra / homes), wholeHomeRight: r3(allRight / homes), withoutVerandas: { rooms: mainRooms, foundWithRightType: r3(mainRight / mainRooms), wholeHomeRight: r3(mainAll / homes) } };
console.log(set, report);
const file = 'ml/reader/report.json';
const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
writeFileSync(file, `${JSON.stringify({ ...old, [set]: report }, null, 2)}\n`);
