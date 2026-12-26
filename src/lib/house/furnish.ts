import { type Building, type Rect, wallLength } from './geometry';
import type { Room } from './types';

export type Item =
  | 'bed' | 'wardrobe' | 'desk' | 'sofa' | 'tv' | 'coffee' | 'dining' | 'counter' | 'fridge' | 'toilet' | 'basin' | 'shower' | 'shelf' | 'table' | 'bench';
/** x, y is the centre. turn is in quarter turns; at 0 the back of the item is against the rear wall. */
export interface Furniture {
  item: Item;
  x: number;
  y: number;
  w: number;
  d: number;
  turn: 0 | 1 | 2 | 3;
}

const WANT: Record<Room['kind'], [Item, number, number, number][]> = {
  // item, width along the wall, depth, smallest room area it belongs in. A dining set includes its chairs.
  bedroom: [['bed', 1.5, 2, 0], ['wardrobe', 1.4, 0.6, 7], ['desk', 1, 0.55, 11]],
  living: [['sofa', 2, 0.85, 0], ['tv', 1.5, 0.4, 0], ['dining', 1.4, 1.35, 15]],
  dining: [['dining', 1.6, 1.35, 0], ['shelf', 1.2, 0.4, 8]],
  kitchen: [['counter', 2.2, 0.6, 0], ['fridge', 0.7, 0.7, 0]],
  bathroom: [['toilet', 0.5, 0.7, 0], ['shower', 0.85, 0.85, 3.2], ['basin', 0.5, 0.42, 0]],
  veranda: [['bench', 1.4, 0.5, 3]],
  store: [['shelf', 1.4, 0.45, 0]],
  shop: [['shelf', 1.8, 0.45, 0], ['table', 1.4, 0.6, 0]],
};

/** Puts simple furniture against walls, clear of doors, so the family can judge the size of a room. */
export function furnish(r: Room, b: Building): Furniture[] {
  const out: Furniture[] = [];
  const wall = 0.12;
  const free: Rect = { x: r.x + wall, y: r.y + wall, w: r.w - 2 * wall, d: r.d - 2 * wall };
  const blocks: Rect[] = [];
  const windows: { side: number; from: number; to: number }[] = [];
  for (const w of b.walls) {
    if (w.floor !== r.floor || (w.a !== r.id && w.b !== r.id)) continue;
    for (const o of w.openings) {
      const c = w.from + o.at;
      if (o.kind === 'door') {
        const reach = 0.95;
        blocks.push(w.dir === 'h' ? { x: c - o.width / 2 - 0.05, y: w.line - reach, w: o.width + 0.1, d: 2 * reach } : { x: w.line - reach, y: c - o.width / 2 - 0.05, w: 2 * reach, d: o.width + 0.1 });
      } else if (o.sill < 1.2) windows.push({ side: w.dir === 'h' ? (w.b === r.id ? 0 : 2) : w.b === r.id ? 3 : 1, from: c - o.width / 2, to: c + o.width / 2 });
    }
  }
  const hit = (a: Rect, c: Rect) => a.x < c.x + c.w - 0.01 && c.x < a.x + a.w - 0.01 && a.y < c.y + c.d - 0.01 && c.y < a.y + a.d - 0.01;
  for (const [item, w, d, min] of WANT[r.kind]) {
    if (r.w * r.d < min) continue;
    let best: { f: Furniture; score: number; rect: Rect } | null = null;
    for (const turn of [0, 1, 2, 3] as const) {
      const [bw, bd] = turn % 2 ? [d, w] : [w, d];
      if (bw > free.w || bd > free.d) continue;
      const along = turn % 2 ? free.d - bd : free.w - bw;
      for (let i = 0; i <= 8; i++) {
        const t = (along * i) / 8;
        const rect: Rect =
          turn === 0 ? { x: free.x + t, y: free.y, w: bw, d: bd }
          : turn === 2 ? { x: free.x + t, y: free.y + free.d - bd, w: bw, d: bd }
          : turn === 3 ? { x: free.x, y: free.y + t, w: bw, d: bd }
          : { x: free.x + free.w - bw, y: free.y + t, w: bw, d: bd };
        if (blocks.some((q) => hit(rect, q))) continue;
        const [s, e] = turn % 2 ? [rect.y, rect.y + rect.d] : [rect.x, rect.x + rect.w];
        const covers = windows.some((q) => q.side === turn && q.from < e && q.to > s);
        let score = (covers && ['wardrobe', 'fridge', 'shelf', 'shower', 'tv'].includes(item) ? 5 : 0) + Math.min(i, 8 - i) * 0.05;
        const sofa = out.find((q) => q.item === 'sofa');
        if (item === 'tv' && sofa) score += (turn + 2) % 4 === sofa.turn ? 0 : 3;
        if (item === 'counter' && covers) score -= 0.5;
        if (item === 'dining') score -= sofa ? Math.hypot(rect.x - sofa.x, rect.y - sofa.y) * 0.3 : 0;
        if (!best || score < best.score) best = { f: { item, x: rect.x + rect.w / 2, y: rect.y + rect.d / 2, w, d, turn }, score, rect };
      }
    }
    if (!best) continue;
    out.push(best.f);
    // Leave a little space in front of each item.
    blocks.push({ x: best.rect.x - 0.05, y: best.rect.y - 0.05, w: best.rect.w + 0.1, d: best.rect.d + 0.1 });
  }
  return out;
}

export interface TourPoint {
  x: number;
  y: number;
  floor: 0 | 1;
  room?: string;
}

/** A walk through every finished room and back, using the real doors. */
export function tourPath(rooms: Room[], b: Building): TourPoint[] {
  const ground = rooms.filter((r) => r.floor === 0);
  const ids = new Set(ground.map((r) => r.id));
  const mid = (r: Room): TourPoint => ({ x: r.x + r.w / 2, y: r.y + r.d / 2, floor: 0, room: r.id });
  const root = ground.find((r) => b.walls.some((w) => w.openings.some((o) => o.role === 'front' && o.room === r.id)));
  if (!root) return [];
  const doorOf = (id: string) => {
    for (const w of b.walls)
      for (const o of w.openings)
        if (o.kind === 'door' && o.room === id && o.role !== 'outside' && wallLength(w) > 0) return { w, c: w.from + o.at };
    return null;
  };
  const through = (id: string): TourPoint[] => {
    const q = doorOf(id);
    const r = ground.find((x) => x.id === id)!;
    if (!q) return [];
    const into = q.w.dir === 'h' ? (r.y + r.d / 2 > q.w.line ? 1 : -1) : r.x + r.w / 2 > q.w.line ? 1 : -1;
    const at = (o: number): TourPoint => (q.w.dir === 'h' ? { x: q.c, y: q.w.line + o * into, floor: 0 } : { x: q.w.line + o * into, y: q.c, floor: 0 });
    return [at(-0.8), at(0.8)];
  };
  const visit = (r: Room): TourPoint[] => {
    const out = [mid(r)];
    for (const c of ground.filter((q) => b.parent[q.id] === r.id && ids.has(q.id))) {
      const door = through(c.id);
      out.push(...door, ...visit(c), ...[...door].reverse(), mid(r));
    }
    return out;
  };
  const front = through(root.id);
  if (!front.length) return visit(root);
  const w = doorOf(root.id)!.w;
  const out = w.dir === 'h' ? { x: front[0].x, y: front[0].y + (front[0].y > w.line ? 3 : -3), floor: 0 as const } : { x: front[0].x + (front[0].x > w.line ? 3 : -3), y: front[0].y, floor: 0 as const };
  return [out, ...front, ...visit(root)];
}
