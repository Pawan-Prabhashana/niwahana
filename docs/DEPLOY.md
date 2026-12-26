# Put Niwahana online

You need three things: the code on GitHub, a PostgreSQL database, and a place to run the site.

## Option 1: Vercel and a hosted database

1. **Create a database.** Neon and Supabase both offer hosted PostgreSQL. Copy the connection string. If there is a choice, use the pooled one, and keep `sslmode=require` at the end.
2. **Create the tables** from your own computer, once:
   ```bash
   DATABASE_URL="your connection string" npm run db:migrate
   ```
   Run it again after an update that adds a file to `db/`. It is safe to repeat.
3. **Import the repository in Vercel.** It recognises Next.js by itself, so leave the build settings alone.
4. **Add these settings** in Vercel, under Environment Variables:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | The connection string |
   | `BETTER_AUTH_SECRET` | The result of `openssl rand -base64 32` |
   | `BETTER_AUTH_URL` | The final address, such as `https://niwahana.vercel.app` |
   | `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` | Optional, for the language model |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional, for Google sign-in |

5. **Deploy**, then open `/api/health`. It should say `"ok":true` and `"database":"ok"`.

## Option 2: Any server with Docker

```bash
cp .env.example .env     # fill in BETTER_AUTH_SECRET, BETTER_AUTH_URL and a strong POSTGRES_PASSWORD
docker compose up -d --build
```

Put a web server that adds HTTPS, such as Caddy, in front of port 3000. It must pass the visitor's address in `X-Forwarded-For` and replace any value the visitor sent, because request limits depend on it.

Choose `POSTGRES_PASSWORD` before the first start. Changing it later in `.env` does not change it inside the database. Use letters and numbers only, because it becomes part of a web style address.

Back up the database every day:

```bash
docker compose exec -T db pg_dump -U niwahana niwahana | gzip > niwahana-$(date +%F).sql.gz
```

## Google sign-in

1. In Google Cloud Console, create an OAuth client of the type "Web application".
2. Add this redirect address: `https://your-address/api/auth/callback/google`
3. Put the client ID and secret in the settings above and deploy again. The button appears by itself.

## The language model

Any service with an OpenAI style address works. Before you trust one with real families, measure it:

```bash
npm run eval:ai -- test --ai
```

This prints how many requirements it reads correctly in each language. Also read the provider's terms. Some free plans may use what people type to improve their products.

## Before you tell people about it

- `/api/health` says the database is ok.
- You can create an account, save a plan, open its private link in a private window, then switch the link off.
- The site has been tried on a real phone.
- A native speaker has read the Sinhala and the Tamil pages.
- The GitHub check is green.
