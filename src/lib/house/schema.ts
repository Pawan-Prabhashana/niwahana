import { z } from 'zod';
import { type Project, ROOM_KINDS, STYLES } from './types';

const metres = z.number().min(0).max(100);
const month = z.number().min(0).max(600);
const money = z.number().min(0).max(10000);
const id = z.string().regex(/^[a-z0-9-]{1,40}$/i);

/** Everything that comes back from the network or an old visit is checked against this before use. */
export const ProjectSchema: z.ZodType<Project> = z.object({
  version: z.literal(1),
  title: z.string().max(60),
  sample: z.boolean().optional(),
  story: z.string().max(2000).optional(),
  finish: z.enum(['basic', 'standard']),
  family: z.object({ people: z.number().int().min(1).max(20), savings: money, monthly: money, rent: money, moveIn: month }),
  plot: z.object({ w: z.number().min(3).max(100), d: z.number().min(3).max(100), road: z.enum(['north', 'east', 'south', 'west']) }),
  rooms: z.array(z.object({ id, kind: z.enum(ROOM_KINDS as [Project['rooms'][number]['kind']]), name: z.string().max(30).optional(), x: metres, y: metres, w: z.number().min(0.5).max(30), d: z.number().min(0.5).max(30), floor: z.union([z.literal(0), z.literal(1)]), due: month, built: z.boolean().optional(), quote: money.optional() })).min(1).max(20)
    .refine((r) => new Set(r.map((q) => q.id)).size === r.length, 'Room ids must be different'),
  style: z.object({ walls: z.enum(STYLES.walls), roof: z.enum(STYLES.roof), floor: z.enum(STYLES.floor), inside: z.enum(STYLES.inside), fabric: z.enum(STYLES.fabric) }).partial().optional(),
  slab: z.object({ over: z.array(id).min(1).max(20), due: month, built: z.boolean().optional(), quote: money.optional(), stairs: z.enum(['left', 'right']) }).nullable(),
}).refine((p) => !p.slab || p.slab.over.every((o) => p.rooms.some((r) => r.id === o && r.floor === 0)), 'The slab must cover rooms that exist');
