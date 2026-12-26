import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { pool } from '@/server/db';
import { asUser, body, fail, isId, reply } from '@/server/guard';

type Ctx = { params: Promise<{ id: string }> };

/** Makes a link nobody can guess (128 random bits), or updates what the existing link shows. */
export const POST = (req: Request, { params }: Ctx) =>
  asUser(req, async (u) => {
    const { id } = await params;
    const q = await body(req, z.object({ money: z.boolean() }), 500);
    if (!q || !isId(id)) return fail(400, 'bad-request');
    const r = await pool.query('update plan set share_token = coalesce(share_token, $3), share_money = $4 where id = $1 and user_id = $2 returning share_token', [id, u.id, randomBytes(16).toString('base64url'), q.money]);
    return r.rowCount ? reply({ token: r.rows[0].share_token }) : fail(404, 'not-found');
  });

/** Switching off removes the link for good. A new one will be different. */
export const DELETE = (req: Request, { params }: Ctx) =>
  asUser(req, async (u) => {
    const { id } = await params;
    const r = isId(id) ? await pool.query('update plan set share_token = null where id = $1 and user_id = $2', [id, u.id]) : null;
    return r?.rowCount ? reply({ ok: true }) : fail(404, 'not-found');
  });
