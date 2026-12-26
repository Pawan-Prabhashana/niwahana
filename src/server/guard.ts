import 'server-only';
import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { z } from 'zod';
import { currentUser } from './auth';
import { pool } from './db';
import { env, hasAccounts } from './env';

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { 'cache-control': 'no-store' } });
export const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } });

/** Browsers send Origin with every change. If it is another website, the request is refused. */
export function sameSite(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return req.headers.get('sec-fetch-site') !== 'cross-site';
  try {
    const host = new URL(origin).host;
    return host === req.headers.get('host') || host === new URL(env.url).host;
  } catch {
    return false;
  }
}

/** The visitor's address is hashed, so it is never stored. */
export const visitor = (req: Request) => createHash('sha256').update(`${env.secret}|${req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'}`).digest('hex').slice(0, 24);

const memory = new Map<string, { slot: number; n: number }>();
/** True while the visitor is under the limit. Uses the database when there is one, so every server counts together. */
export async function allow(key: string, max: number, seconds: number): Promise<boolean> {
  const slot = Math.floor(Date.now() / 1000 / seconds);
  if (hasAccounts()) {
    try {
      const r = await pool.query('insert into hit (key, slot) values ($1, $2) on conflict (key, slot) do update set n = hit.n + 1 returning n', [key, slot]);
      if (Math.random() < 0.01) void pool.query('delete from hit where key = $1 and slot < $2', [key, slot]).catch(() => {});
      return r.rows[0].n <= max;
    } catch {
      // Fall through to counting in memory.
    }
  }
  const m = memory.get(key);
  const n = m?.slot === slot ? m.n + 1 : 1;
  if (memory.size > 5000) memory.clear();
  memory.set(key, { slot, n });
  return n <= max;
}

export async function body<T>(req: Request, schema: z.ZodType<T>, maxBytes = 60_000): Promise<T | null> {
  const text = await req.text();
  if (text.length > maxBytes) return null;
  try {
    const r = schema.safeParse(JSON.parse(text));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

type User = NonNullable<Awaited<ReturnType<typeof currentUser>>>;
/** Wraps a route that needs an account: checks the site, the session and unexpected errors in one place. */
export async function asUser(req: Request, run: (u: User) => Promise<NextResponse>): Promise<NextResponse> {
  if (!hasAccounts()) return fail(503, 'accounts-off');
  if (req.method !== 'GET' && !sameSite(req)) return fail(403, 'other-site');
  const user = await currentUser();
  if (!user) return fail(401, 'sign-in');
  try {
    return await run(user);
  } catch (e) {
    console.error(`${req.method} ${new URL(req.url).pathname}:`, e instanceof Error ? e.message : e);
    return fail(500, 'server');
  }
}
export const isId = (s: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
export const isToken = (s: string) => /^[A-Za-z0-9_-]{22}$/.test(s);
