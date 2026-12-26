import type { FoundRoom } from '../ml/reader';
import { boundsOf, snap } from './geometry';
import type { Project, Room } from './types';

/** Turns rooms found in a picture into an editable house, using one real measurement for the scale. */
export function projectFromPhoto(found: FoundRoom[], realWidth: number, built: boolean): Project {
  const box = boundsOf(found);
  const k = realWidth / box.w;
  const w = realWidth;
  const d = box.d * k;
  const plot = { w: Math.ceil(w + 4.6), d: Math.ceil(d + 6.6), road: 'south' as const };
  const [ox, oy] = [snap((plot.w - w) / 2), 2.3];
  const n: Record<string, number> = {};
  const rooms = found.map((f): Room => {
    n[f.kind] = (n[f.kind] ?? 0) + 1;
    // Snapping both edges, not the size, keeps neighbours touching.
    const x0 = snap((f.x - box.x) * k);
    const y0 = snap((f.y - box.y) * k);
    const x1 = snap((f.x + f.w - box.x) * k);
    const y1 = snap((f.y + f.d - box.y) * k);
    return { id: `${f.kind}-${n[f.kind]}`, kind: f.kind, floor: 0, x: snap(ox + x0), y: snap(oy + y0), w: snap(Math.max(1, x1 - x0)), d: snap(Math.max(1, y1 - y0)), due: 24, built: built || undefined };
  });
  // Most homes on a first plan are more than one stage can afford, so extra rooms start with later dates.
  if (!built) {
    const seen: Record<string, number> = {};
    for (const r of rooms) {
      seen[r.kind] = (seen[r.kind] ?? 0) + 1;
      if (seen[r.kind] > 1 || !['living', 'kitchen', 'bathroom', 'bedroom'].includes(r.kind)) r.due = 24 + 24 * Math.max(1, seen[r.kind] - 1);
    }
  }
  return { version: 1, title: '', family: { people: 4, savings: 20, monthly: 0.9, rent: 0.25, moveIn: 24 }, plot, rooms, slab: null, finish: 'standard' };
}
