import 'server-only';
import { betterAuth } from 'better-auth';
import { headers } from 'next/headers';
import { pool } from './db';
import { env, hasAccounts, hasGoogle } from './env';

const make = () =>
  betterAuth({
    database: pool,
    secret: env.secret,
    baseURL: env.url,
    emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 128 },
    socialProviders: hasGoogle() ? { google: { clientId: env.google.id, clientSecret: env.google.secret } } : {},
    user: { deleteUser: { enabled: true } },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    rateLimit: { enabled: true, window: 60, max: 60, customRules: { '/sign-in/email': { window: 60, max: 6 }, '/sign-up/email': { window: 3600, max: 10 } } },
    advanced: { cookiePrefix: 'niwahana' },
  });
let instance: ReturnType<typeof make> | null = null;
/** Made on first use, so the site still builds and runs when accounts are not set up. */
export const auth = () => (instance ??= make());

export async function currentUser(): Promise<{ id: string; name: string; email: string } | null> {
  if (!hasAccounts()) return null;
  const h = await headers();
  try {
    return (await auth().api.getSession({ headers: h }))?.user ?? null;
  } catch (e) {
    console.error('Could not read the session:', e instanceof Error ? e.message : e);
    return null;
  }
}
