import 'server-only';

/** Settings read once at runtime. Every service is optional, and the site says so when one is missing. */
export const env = {
  database: process.env.DATABASE_URL ?? '',
  secret: process.env.BETTER_AUTH_SECRET ?? '',
  url: process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
  google: { id: process.env.GOOGLE_CLIENT_ID ?? '', secret: process.env.GOOGLE_CLIENT_SECRET ?? '' },
  ai: { key: process.env.AI_API_KEY ?? '', url: (process.env.AI_BASE_URL ?? '').replace(/\/$/, ''), model: process.env.AI_MODEL ?? '' },
};
/** Local models such as Ollama need no key, so an address and a model name are enough. */
export const hasAi = () => !!(env.ai.url && env.ai.model);
export const hasAccounts = () => !!(env.database && env.secret);
export const hasGoogle = () => !!(env.google.id && env.google.secret);
