import 'server-only';
import pg from 'pg';
import { env } from './env';

const g = globalThis as unknown as { niwahanaPool?: pg.Pool };
/** One pool for the whole server. Next.js reloads files in development, so it is kept outside the module. */
export const pool = (g.niwahanaPool ??= new pg.Pool({ connectionString: env.database || undefined, max: 8, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 8_000 }));
pool.on('error', (e) => console.error('Database connection lost:', e.message));
