/** Starts the production build outside Docker, with the pictures and styles it needs. */
import { cpSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
const app = new URL('.next/standalone/', root);
if (!existsSync(app)) {
  console.error('Run "npm run build" first.');
  process.exit(1);
}
cpSync(new URL('public/', root), new URL('public/', app), { recursive: true });
cpSync(new URL('.next/static/', root), new URL('.next/static/', app), { recursive: true });
for (const f of ['.env', '.env.local']) if (existsSync(new URL(f, root))) process.loadEnvFile(fileURLToPath(new URL(f, root)));
process.env.PORT ??= '3000';
await import(new URL('server.js', app).href);
