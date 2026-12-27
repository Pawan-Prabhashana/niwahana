import type { EarlyChoice } from '@/lib/planner/engine';
import type { Change } from '@/lib/ai/schema';
import type { Flag } from '@/lib/house/checks';
import { scores } from '@/lib/house/score';
import type { Project } from '@/lib/house/types';
import { n1, partName, roomName, type T } from '@/lib/i18n';
import type { Key } from '@/lib/i18n/en';

/** Early choices have ids such as "wall:bed2". */
export const earlyName = (t: T, p: Project, id: string) => {
  const [type, room] = id.split(':');
  return t(`early_${type}` as Key, room ? { room: partName(t, p, room) } : undefined);
};
export const earlyWhy = (t: T, id: string) => t(`why_${id.split(':')[0]}` as Key);
export const earlyCost = (list: EarlyChoice[], id: string) => list.find((e) => e.id === id);

export const flagText = (t: T, p: Project, f: Flag) =>
  t(`f_${f.id}` as Key, { room: f.room ? partName(t, p, f.room) : '', other: f.other ? partName(t, p, f.other) : '', have: f.have === undefined ? '' : n1(f.have), need: f.need === undefined ? '' : n1(f.need), stage: (f.stage ?? 0) + 1 });

export const lakhs = (t: T, v: number) => t('lakhs', { n: n1(v) });
export const monthNo = (v: number) => (Number.isFinite(v) ? Math.ceil(v - 1e-6) : 0);

/** A change as a label and "was, now" values, for the family to confirm. */
export function describeChange(t: T, p: Project, c: Change): { label: string; from?: string; to: string } {
  const step = (now: number, op: 'set' | 'add', v: number) => Math.max(0, op === 'set' ? v : now + v);
  const month = (v: number) => t('month', { n: Math.round(v) });
  switch (c.type) {
    case 'money': return { label: t(c.field), from: lakhs2(t, p.family[c.field]), to: lakhs2(t, step(p.family[c.field], c.op, c.value)) };
    case 'moveIn': return { label: t('moveInMonth'), from: month(p.family.moveIn), to: month(step(p.family.moveIn, c.op, c.value)) };
    case 'people': return { label: t('people'), from: String(p.family.people), to: String(step(p.family.people, c.op, c.value)) };
    case 'due': {
      const now = c.part === 'slab' ? (p.slab?.due ?? 0) : (p.rooms.find((r) => r.id === c.part)?.due ?? 0);
      return { label: partName(t, p, c.part), from: month(now), to: month(step(now, c.op, c.value)) };
    }
    case 'addRoom': return { label: t('addRoom'), to: `${roomName(t, [], { kind: c.kind, floor: c.floor })}, ${month(c.due)}` };
    case 'removeRoom': return { label: partName(t, p, c.part), to: t('remove') };
  }
}
/** Monthly amounts can be small, so they keep two decimals. */
export const lakhs2 = (t: T, v: number) => t('lakhs', { n: String(Math.round(v * 100) / 100) });

export const clock = (h: number) => `${Math.floor(h)}:${h % 1 ? '30' : '00'}`;

/** One sentence about the light or the air of a room, from the measured scores. */
export function aboutRoom(t: T, p: Project, id: string, what: 'light' | 'air'): string {
  const s = scores(p).rooms[id];
  if (!s) return '';
  const room = partName(t, p, id);
  if (what === 'air') return t(s.air > 0.8 ? 'aAirGood' : s.air > 0.5 ? 'aAirMid' : 'aAirLow', { room });
  if (!s.want) return t('aLightSmall', { room });
  return t(s.daylight >= s.want ? 'aLightGood' : 'aLightLow', { room, d: n1(s.daylight), w: n1(s.want) });
}
