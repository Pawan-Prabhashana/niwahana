-- Accounts. Table and column names are the ones Better Auth expects.
create table if not exists "user" (
  id text primary key, name text not null, email text not null unique, "emailVerified" boolean not null default false, image text,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now()
);
create table if not exists session (
  id text primary key, "expiresAt" timestamptz not null, token text not null unique, "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
  "ipAddress" text, "userAgent" text, "userId" text not null references "user" (id) on delete cascade
);
create index if not exists session_by_user on session ("userId");
create table if not exists account (
  id text primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" (id) on delete cascade,
  "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, scope text, password text,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now()
);
create index if not exists account_by_user on account ("userId");
create table if not exists verification (
  id text primary key, identifier text not null, value text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now()
);
create index if not exists verification_identifier on verification (identifier);

-- Plans and the comments people leave through a private link.
create table if not exists plan (
  id uuid primary key default gen_random_uuid(), user_id text not null references "user" (id) on delete cascade,
  title text not null default '', data jsonb not null,
  share_token text unique, share_money boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists plan_by_user on plan (user_id, updated_at desc);
create table if not exists comment (
  id uuid primary key default gen_random_uuid(), plan_id uuid not null references plan (id) on delete cascade,
  name text not null, role text not null check (role in ('family', 'builder', 'professional', 'student')), body text not null,
  created_at timestamptz not null default now()
);
create index if not exists comment_plan on comment (plan_id, created_at);

-- Counts requests, so nobody can flood the AI or the comments.
create table if not exists hit (key text not null, slot bigint not null, n integer not null default 1, primary key (key, slot));
