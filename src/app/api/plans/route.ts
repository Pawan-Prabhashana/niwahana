import { z } from 'zod';
import { ProjectSchema } from '@/lib/house/schema';
import { pool } from '@/server/db';
import { asUser, body, fail, reply } from '@/server/guard';

export const GET = (req: Request) =>
  asUser(req, async (u) => reply({ plans: (await pool.query('select id, title, share_token is not null as shared, updated_at from plan where user_id = $1 order by updated_at desc limit 50', [u.id])).rows }));

export const POST = (req: Request) =>
  asUser(req, async (u) => {
    const q = await body(req, z.object({ project: ProjectSchema }));
    if (!q) return fail(400, 'bad-request');
    // The count and the insert are one statement, so two quick clicks cannot pass the limit.
    const r = await pool.query('insert into plan (user_id, title, data) select $1, $2, $3 where (select count(*) from plan where user_id = $1) < 50 returning id', [u.id, q.project.title, q.project]);
    return r.rowCount ? reply({ id: r.rows[0].id }, 201) : fail(409, 'too-many-plans');
  });
