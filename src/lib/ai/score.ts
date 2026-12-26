import type { Lang, Story } from './schema';

export interface TestStory {
  lang: Lang;
  text: string;
  /** Rooms are written kind:floor:due:count, with "-" for no date and ":b" for already built. */
  want: { people?: number; savings?: number; monthly?: number; rent?: number; moveIn?: number; perches?: number; width?: number; depth?: number; rooms: string[] };
}
const near = (a: number | null | undefined, b: number, tolerance: number) => a != null && Math.abs(a - b) <= tolerance;

/** One point for each requirement read correctly, and for each room with the right floor, date, count and state. */
export function score(s: TestStory, got: Story): { right: number; total: number; wrong: string[] } {
  const wrong: string[] = [];
  let right = 0;
  let total = 0;
  const mark = (ok: boolean, what: string) => {
    total++;
    ok ? right++ : wrong.push(what);
  };
  const w = s.want;
  if (w.people) mark(got.people === w.people, `people ${got.people} not ${w.people}`);
  for (const k of ['savings', 'monthly', 'rent'] as const) if (w[k] !== undefined) mark(near(got[k], w[k], 0.005), `${k} ${got[k]} not ${w[k]}`);
  if (w.rent === undefined && got.rent) mark(false, `rent ${got.rent} was never said`);
  if (w.moveIn) mark(near(got.moveIn, w.moveIn, 1), `move in ${got.moveIn} not ${w.moveIn}`);
  if (w.perches) mark(got.plot?.perches === w.perches, `perches ${got.plot?.perches} not ${w.perches}`);
  if (w.width) mark(near(got.plot?.width, w.width, 0.11) && near(got.plot?.depth, w.depth!, 0.11), `land ${JSON.stringify(got.plot)}`);
  const have = got.rooms.map((r) => `${r.kind}:${r.floor}:${r.due ?? '-'}:${r.count}${r.built ? ':b' : ''}`);
  for (const r of w.rooms) mark(have.includes(r), `room ${r} missing from ${have.join(' ')}`);
  for (const r of have) if (!w.rooms.includes(r) && !w.rooms.some((q) => q.split(':')[0] === r.split(':')[0])) mark(false, `extra room ${r}`);
  return { right, total, wrong };
}
