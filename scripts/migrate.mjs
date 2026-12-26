/** Runs every SQL file in db/ once, in order. Safe to run again, and safe when two servers start together. */
import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  console.log('No DATABASE_URL, so accounts and sharing stay off.');
  process.exit(0);
}
const dir = new URL('../db/', import.meta.url);
let client;
for (let i = 1; ; i++) {
  try {
    client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    break;
  } catch (e) {
    if (i === 10) throw e;
    console.log(`Waiting for the database (${i})`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}
await client.query('select pg_advisory_lock(404170)');
await client.query('create table if not exists migration (name text primary key, ran_at timestamptz not null default now())');
const done = new Set((await client.query('select name from migration')).rows.map((r) => r.name));
for (const name of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  if (done.has(name)) continue;
  await client.query('begin');
  try {
    await client.query(readFileSync(new URL(name, dir), 'utf8'));
    await client.query('insert into migration (name) values ($1)', [name]);
    await client.query('commit');
    console.log(`Ran ${name}`);
  } catch (e) {
    await client.query('rollback');
    throw e;
  }
}
await client.end();
console.log('Database is ready.');
