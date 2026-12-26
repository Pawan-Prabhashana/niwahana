import { z } from 'zod';
import { ProjectSchema } from '@/lib/house/schema';
import { pool } from '@/server/db';
import { asUser, body, fail, isId, reply } from '@/server/guard';
import { comments } from '@/server/plans';

type Ctx = { params: Promise<{ id: string }> };

/** Every query also checks the owner, so knowing an id is never enough. */
export const GET = (req: Request, { params }: Ctx) =>
  asUser(req, async (u) => {
    const { id } = await params;
    const row = isId(id) ? (await pool.query('select data, share_token, share_money from plan where id = $1 and user_id = $2', [id, u.id])).rows[0] : null;
    if (!row) return fail(404, 'not-found');
    const p = ProjectSchema.safeParse(row.data);
    return p.success ? reply({ project: p.data, token: row.share_token, money: row.share_money, comments: await comments(id) }) : fail(422, 'damaged');
  });

export const PUT = (req: Request, { params }: Ctx) =>
  asUser(req, async (u) => {
    const { id } = await params;
    const q = await body(req, z.object({ project: ProjectSchema }));
    if (!q || !isId(id)) return fail(400, 'bad-request');
    const r = await pool.query('update plan set data = $3, title = $4, updated_at = now() where id = $1 and user_id = $2', [id, u.id, q.project, q.project.title]);
    return r.rowCount ? reply({ ok: true }) : fail(404, 'not-found');
  });

export const DELETE = (req: Request, { params }: Ctx) =>
  asUser(req, async (u) => {
    const { id } = await params;
    const r = isId(id) ? await pool.query('delete from plan where id = $1 and user_id = $2', [id, u.id]) : null;
    return r?.rowCount ? reply({ ok: true }) : fail(404, 'not-found');
  });
