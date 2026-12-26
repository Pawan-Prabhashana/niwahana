import { pool } from '@/server/db';
import { hasAccounts, hasAi, hasGoogle } from '@/server/env';
import { reply } from '@/server/guard';

/** For Docker and uptime checks. */
export async function GET() {
  let database: 'off' | 'ok' | 'down' = 'off';
  if (hasAccounts())
    database = await pool.query('select 1').then(() => 'ok' as const, () => 'down' as const);
  return reply({ ok: database !== 'down', database, ai: hasAi(), google: hasGoogle() }, database === 'down' ? 503 : 200);
}
