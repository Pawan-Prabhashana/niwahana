import { z } from 'zod';
import { pool } from '@/server/db';
import { hasAccounts } from '@/server/env';
import { allow, body, fail, isToken, reply, sameSite, visitor } from '@/server/guard';

const New = z.object({ name: z.string().trim().min(1).max(60), role: z.enum(['family', 'builder', 'professional', 'student']), body: z.string().trim().min(1).max(1000) });

/** Anyone with a working link can leave a comment. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!hasAccounts()) return fail(503, 'accounts-off');
  if (!sameSite(req)) return fail(403, 'other-site');
  const { token } = await params;
  if (!isToken(token)) return fail(404, 'not-found');
  if (!(await allow(`comment:${visitor(req)}`, 8, 600))) return fail(429, 'slow-down');
  const q = await body(req, New, 6000);
  if (!q) return fail(400, 'bad-request');
  try {
    const r = await pool.query(
      'insert into comment (plan_id, name, role, body) select id, $2, $3, $4 from plan where share_token = $1 and (select count(*) from comment c where c.plan_id = plan.id) < 200 returning id, name, role, body, created_at',
      [token, q.name, q.role, q.body],
    );
    return r.rowCount ? reply({ comment: r.rows[0] }, 201) : fail(404, 'not-found');
  } catch (e) {
    console.error('Comment failed:', e instanceof Error ? e.message : e);
    return fail(500, 'server');
  }
}
