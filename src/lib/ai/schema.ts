import { z } from 'zod';

export const LANGS = ['en', 'si', 'ta'] as const;
export type Lang = (typeof LANGS)[number];
const kind = z.enum(['living', 'kitchen', 'bathroom', 'bedroom', 'dining', 'veranda', 'store', 'shop']);
const months = z.number().min(0).max(600);
const lakhs = z.number().min(0).max(10000);

/** What a story turns into. Everything is optional, because families leave things out. */
export const Story = z.object({
  people: z.number().int().min(1).max(20).nullish(),
  savings: lakhs.nullish(),
  monthly: z.number().min(0).max(1000).nullish(),
  rent: z.number().min(0).max(1000).nullish(),
  moveIn: months.nullish(),
  plot: z.object({ perches: z.number().min(1).max(400).nullish(), width: z.number().min(3).max(100).nullish(), depth: z.number().min(3).max(100).nullish() }).nullish(),
  rooms: z.array(z.object({ kind, count: z.number().int().min(1).max(6), floor: z.union([z.literal(0), z.literal(1)]), due: months.nullish(), built: z.boolean().nullish() })).max(16),
});
export type Story = z.infer<typeof Story>;

/** One thing a "What if?" message changes. */
export const Change = z.discriminatedUnion('type', [
  z.object({ type: z.literal('money'), field: z.enum(['savings', 'monthly', 'rent']), op: z.enum(['set', 'add']), value: z.number().min(-10000).max(10000) }),
  z.object({ type: z.literal('moveIn'), op: z.enum(['set', 'add']), value: z.number().min(-600).max(600) }),
  z.object({ type: z.literal('people'), op: z.enum(['set', 'add']), value: z.number().int().min(-20).max(20) }),
  z.object({ type: z.literal('due'), part: z.string().max(40), op: z.enum(['set', 'add']), value: z.number().min(-600).max(600) }),
  z.object({ type: z.literal('addRoom'), kind, floor: z.union([z.literal(0), z.literal(1)]), due: months }),
  z.object({ type: z.literal('removeRoom'), part: z.string().max(40) }),
]);
export type Change = z.infer<typeof Change>;
export const Changes = z.object({ changes: z.array(Change).max(8) });

export const TaskInput = z.discriminatedUnion('task', [
  z.object({ task: z.literal('story'), text: z.string().trim().min(3).max(2000), lang: z.enum(LANGS) }),
  z.object({ task: z.literal('change'), text: z.string().trim().min(2).max(600), lang: z.enum(LANGS), parts: z.array(z.object({ id: z.string().max(40), name: z.string().max(60), due: z.number() })).max(16) }),
  z.object({ task: z.literal('ask'), text: z.string().trim().min(2).max(600), lang: z.enum(LANGS), facts: z.string().max(6000) }),
]);
export type TaskInput = z.infer<typeof TaskInput>;
