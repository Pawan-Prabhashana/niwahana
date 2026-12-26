import 'server-only';
import { ProjectSchema } from '../lib/house/schema';
import type { Project } from '../lib/house/types';
import { pool } from './db';

export interface Comment {
  id: string;
  name: string;
  role: 'family' | 'builder' | 'professional' | 'student';
  body: string;
  created_at: string;
}
export const comments = async (planId: string): Promise<Comment[]> => (await pool.query('select id, name, role, body, created_at from comment where plan_id = $1 order by created_at limit 200', [planId])).rows.map((r) => ({ ...r, created_at: r.created_at.toISOString() }));

/** What a visitor with a private link may see. Savings and rent are removed here, on the server, unless the family shares them. */
export async function sharedPlan(token: string): Promise<{ id: string; project: Project; money: boolean; comments: Comment[] } | null> {
  const row = (await pool.query('select id, data, share_money from plan where share_token = $1', [token])).rows[0];
  const parsed = row && ProjectSchema.safeParse(row.data);
  if (!parsed?.success) return null;
  const { story: _story, ...project } = parsed.data;
  return { id: row.id, project, money: row.share_money, comments: await comments(row.id) };
}
