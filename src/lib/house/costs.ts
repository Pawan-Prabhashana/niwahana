import { RATES, type RateKey } from '../rates/central-2026';
import { area, boundsOf, type Building, build, DOOR, isOpen, isOuter, STEPS, underSlab, WALL, wallLength } from './geometry';
import { type Project, type Room, SLAB_ID } from './types';

/** One line of a bill of quantities. */
export interface Line {
  key: RateKey;
  qty: number;
  why?: string;
}

/**
 * The schedule allows up to 16% for overheads and profit on larger jobs and 26% on jobs under Rs. 5 million.
 * Small household jobs can cost more again, so the top of the range adds another 15%.
 */
export const MARKUP = { low: 1.16, mid: 1.26, high: 1.26 * 1.15 };
const LAKH = 100_000;

export interface Cost {
  low: number;
  mid: number;
  high: number;
}

export const base = (lines: Line[]) => lines.reduce((a, l) => a + l.qty * RATES[l.key].rate, 0);
export const toCost = (lines: Line[]): Cost => {
  const b = base(lines) / LAKH;
  return { low: b * MARKUP.low, mid: b * MARKUP.mid, high: b * MARKUP.high };
};

const AVG_WALL = 2.95;

export interface CostSheet {
  /** Lines for every part, including parts that are already built. */
  parts: Record<string, Line[]>;
  cost: Record<string, Cost>;
}

/** Shared walls belong to the room needed first. That is the room that will stand without the other one. */
function owner(p: Project, a?: string, b?: string): string {
  if (!a) return b!;
  if (!b) return a;
  const room = (id: string) => p.rooms.find((r) => r.id === id)!;
  const rank = (r: Room) => (isOpen(r.kind) ? 1e6 : 0) + (r.built ? -1e5 : 0) + r.due * 100 + p.rooms.indexOf(r);
  return rank(room(a)) <= rank(room(b)) ? a : b;
}

export function costSheet(p: Project, b: Building = build(p)): CostSheet {
  const parts: Record<string, Line[]> = {};
  const kind = (id?: string) => p.rooms.find((r) => r.id === id)?.kind;
  const firstBath = p.rooms.filter((r) => r.kind === 'bathroom').sort((x, y) => Number(!!y.built) - Number(!!x.built) || x.due - y.due)[0]?.id;
  const firstRoom = [...p.rooms].filter((r) => r.floor === 0).sort((x, y) => Number(!!y.built) - Number(!!x.built) || x.due - y.due)[0]?.id;
  const standard = p.finish === 'standard';

  for (const r of p.rooms) {
    const L: Line[] = [];
    const add = (key: RateKey, qty: number, why?: string) => qty > 0 && L.push({ key, qty, why });
    const upper = r.floor === 1;
    const open = isOpen(r.kind);
    let outer = 0;
    let inner = 0;
    let doors = 0;
    let doorArea = 0;
    let windowArea = 0;
    for (const w of b.walls) {
      if (w.floor !== r.floor || (w.a !== r.id && w.b !== r.id)) continue;
      const other = w.a === r.id ? w.b : w.a;
      const outside = isOuter(w) || isOpen(kind(other)!) || open;
      if (!open && owner(p, w.a, w.b) === r.id) outside ? (outer += wallLength(w)) : (inner += wallLength(w));
      for (const o of w.openings) {
        if (o.room !== r.id) continue;
        if (o.kind === 'door') {
          doors++;
          doorArea += o.width * o.head;
        } else windowArea += o.width * (o.head - o.sill);
      }
    }
    const len = outer + inner;
    const wallArea = len * AVG_WALL;
    if (!upper) {
      const base = open ? 2 * (r.w + r.d) * 0.6 : len;
      add('dig', base * 0.6 * 0.7);
      add('rubble', base * 0.45 * 0.6);
      add('damp', base * 0.225);
      add('lean', area(r) * 0.075);
    }
    // Ring beam over the walls: 225 x 150 mm with four 10 mm bars.
    add('concrete20', len * 0.034);
    add('steel', len * 3.2);
    add('formLow', len * 0.3);
    add('brick225', Math.max(0, outer * AVG_WALL - windowArea - doorArea));
    add('block100', inner * AVG_WALL);
    add('plaster', wallArea * 2);
    add('paintIn', wallArea * 2 - outer * AVG_WALL);
    add('paintOut', outer * AVG_WALL);
    if (standard && !open) {
      add('floorTile', area(r) * 1.05);
      add('floorTileFix', area(r));
      if (!underSlab(p, r.id)) add('ceiling', area(r));
    } else add('floorCement', area(r));
    // Rooms under the future slab still need a roof if the slab comes later. That is priced as rework, not here.
    if (!underSlab(p, r.id)) {
      const roof = area(r) * 1.15;
      add(upper ? 'roofTile' : 'roofSheet', roof);
      add('rafter', roof * 1.1);
      add('batten', roof * (upper ? 3 : 1.2));
    }
    const isFront = r.id === firstRoom || r.kind === 'living';
    add(isFront ? 'frontDoor' : 'door', doorArea);
    add('lock', doors);
    add('window', windowArea);
    add('light', Math.max(1, Math.round(area(r) / 10)));
    add('socket', { living: 4, bedroom: 2, kitchen: 3, bathroom: 0, dining: 2, veranda: 0, store: 1, shop: 3 }[r.kind]);
    if (r.id === firstRoom) {
      add('safetySwitch', 1);
      add('breaker', 4);
    }
    if (r.kind === 'bathroom') {
      add('toilet', 1);
      add('cistern', 1);
      add('toiletFix', 1);
      add('basin', 1);
      add('drain', upper ? 12 : 8);
      add('water', 12);
      if (r.id === firstBath) add('septic', 1);
    }
    if (r.kind === 'kitchen') {
      add('sink', 1);
      add('water', 12);
      add('drain', 6);
      add('tank', 1);
    }
    parts[r.id] = L;
  }

  if (p.slab) {
    const L: Line[] = [];
    const add = (key: RateKey, qty: number, why?: string) => qty > 0 && L.push({ key, qty, why });
    const a = b.slab.reduce((s, r) => s + area(r), 0);
    const box = boundsOf(b.slab);
    const beams = 2 * (box.w + box.d) + Math.min(box.w, box.d);
    const stairs = 2.2;
    const concrete = a * WALL.slab + beams * 0.225 * 0.3 + stairs;
    add('concrete25', concrete, 'Slab 150 mm, beams and stairs');
    add('steel', concrete * 95);
    add('formSlab', a);
    add('formBeam', beams * 0.8 + STEPS * 0.5);
    add('floorCement', b.terrace.reduce((s, r) => s + area(r), 0) + STEPS * 0.3);
    add('railing', b.terrace.reduce((s, r) => s + r.w + r.d, 0) + 7, 'Terrace, stairs and landing');
    parts[SLAB_ID] = L;
  }
  const cost = Object.fromEntries(Object.entries(parts).map(([id, L]) => [id, toCost(L)]));
  return { parts, cost };
}

export interface ReworkItem {
  id: string;
  /** What is prepared early. */
  type: 'foundation' | 'wall' | 'pipes' | 'roof' | 'water';
  with: string;
  helps: string;
  now: Line[];
  later: Line[];
}

export interface JoinItem {
  id: string;
  first: string;
  second: string;
  lines: Line[];
}

/** Every way an early stage can save or cost work later, priced from the same schedule. */
export function reworkItems(p: Project, b: Building = build(p)): { early: ReworkItem[]; joins: JoinItem[] } {
  const early: ReworkItem[] = [];
  const joins: JoinItem[] = [];
  const later = (first: { built?: boolean }, second?: { built?: boolean }) => !!second && !second.built;
  const room = (id: string) => p.rooms.find((r) => r.id === id)!;
  const opening = DOOR.w * DOOR.h;

  if (p.slab && !p.slab.built) {
    const over = p.rooms.filter((r) => p.slab!.over.includes(r.id));
    // The largest covered room carries the preparation, because most columns stand in its walls.
    const host = [...over].sort((x, y) => Number(!!x.built) - Number(!!y.built) || area(y) - area(x))[0];
    const a = over.reduce((s, r) => s + area(r), 0);
    const columns = Math.max(4, Math.round(a / 7));
    if (host && later(host, p.slab)) {
      const footing: Line[] = [
        { key: 'dig', qty: columns * 1.2 },
        { key: 'concrete25', qty: columns * (0.3 + 0.05 * WALL.height), why: `${columns} column bases and columns` },
        { key: 'steel', qty: columns * 48 },
        { key: 'formColumn', qty: columns * 0.9 * WALL.height },
      ];
      if (!host.built)
        early.push({
          id: 'foundation', type: 'foundation', with: host.id, helps: SLAB_ID, now: footing,
          later: [
            ...footing,
            { key: 'breakWall', qty: columns * 0.6 * WALL.height, why: 'Cut the walls to fit columns in' },
            { key: 'breakFloor', qty: columns * 1.5, why: 'Break the floor for column bases' },
            { key: 'brick225', qty: columns * 0.6 * WALL.height },
            { key: 'plaster', qty: columns * 2.4 * WALL.height },
            { key: 'paintIn', qty: a * 1.6, why: 'Paint the rooms again' },
            { key: 'lean', qty: columns * 1.5 * 0.1 },
            { key: p.finish === 'standard' ? 'floorTileFix' : 'floorCement', qty: columns * 2.5 },
            ...(p.finish === 'standard' ? [{ key: 'floorTile' as const, qty: columns * 2.5 }] : []),
          ],
        });
      else joins.push({ id: 'columns', first: host.id, second: SLAB_ID, lines: [...footing, { key: 'breakWall', qty: columns * 0.6 * WALL.height }, { key: 'breakFloor', qty: columns * 1.5 }, { key: 'brick225', qty: columns * 0.6 * WALL.height }, { key: 'plaster', qty: columns * 2.4 * WALL.height }] });
      // A roof over these rooms is only needed while the slab is missing.
      for (const r of over.filter((q) => !isOpen(q.kind))) {
        const roof = area(r) * 1.15;
        if (r.built) {
          joins.push({ id: `roof:${r.id}`, first: r.id, second: SLAB_ID, lines: [{ key: 'takeRoof', qty: roof }] });
          continue;
        }
        joins.push({
          id: `roof:${r.id}`, first: r.id, second: SLAB_ID,
          lines: [{ key: 'roofSheet', qty: roof * 0.45, why: 'Temporary roof, with some sheets used again' }, { key: 'rafter', qty: roof * 0.6 }, { key: 'batten', qty: roof * 0.8 }, { key: 'takeRoof', qty: roof }],
        });
      }
    }
  }

  for (const r of p.rooms) {
    if (r.built) continue;
    const from = b.parent[r.id];
    if (from && r.floor === 0) {
      const host = room(from);
      const cut: Line[] = [
        { key: 'breakWall', qty: opening * 1.3, why: 'Cut a new doorway' },
        { key: 'concrete20', qty: 0.05 },
        { key: 'steel', qty: 6 },
        { key: 'formLow', qty: 1.2 },
        { key: 'plaster', qty: 5 },
        { key: 'paintIn', qty: area(host) * 1.2, why: 'Paint the room again' },
      ];
      if (host.built) joins.push({ id: `wall:${r.id}`, first: from, second: r.id, lines: cut });
      else
        early.push({
          id: `wall:${r.id}`, type: 'wall', with: from, helps: r.id,
          now: [{ key: 'concrete20', qty: 0.05, why: 'Lintel over the future doorway' }, { key: 'steel', qty: 6 }, { key: 'formLow', qty: 1.2 }],
          later: [...cut, { key: 'brick225', qty: opening, why: 'Brickwork that is thrown away' }, { key: 'plaster', qty: opening * 2 }],
        });
    }
  }

  const baths = p.rooms.filter((r) => r.kind === 'bathroom').sort((x, y) => Number(!!y.built) - Number(!!x.built) || x.due - y.due);
  const kitchen = p.rooms.find((r) => r.kind === 'kitchen');
  for (const r of baths.slice(1)) {
    if (r.built) continue;
    const reach = Math.abs(r.x - baths[0].x) + Math.abs(r.y - baths[0].y) + 2;
    if (!baths[0].built)
      early.push({
        id: `pipes:${r.id}`, type: 'pipes', with: baths[0].id, helps: r.id,
        now: [{ key: 'drain', qty: Math.min(6, reach), why: 'Drain pipe laid now and capped' }],
        later: [
          { key: 'breakFloor', qty: Math.min(6, reach) * 0.6, why: 'Break the floor to join the drain' }, { key: 'dig', qty: Math.min(6, reach) * 0.4 }, { key: 'drain', qty: Math.min(6, reach) },
          { key: 'lean', qty: Math.min(6, reach) * 0.06 }, { key: 'floorTile', qty: Math.min(6, reach) * 0.8 }, { key: 'floorTileFix', qty: Math.min(6, reach) * 0.8 },
        ],
      });
    if (kitchen && !kitchen.built)
      early.push({
        id: `water:${r.id}`, type: 'water', with: kitchen.id, helps: r.id,
        now: [{ key: 'waterBig', qty: 14, why: 'Larger water pipe from the tank' }],
        later: [{ key: 'waterBig', qty: 14 }, { key: 'dig', qty: 1.4 }, { key: 'breakWall', qty: 1.5 }, { key: 'plaster', qty: 3 }, { key: 'paintIn', qty: 12 }],
      });
  }
  return { early, joins };
}
