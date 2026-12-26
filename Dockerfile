FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Downloaded packages are kept between builds, and dropped connections are tried again.
RUN --mount=type=cache,target=/root/.npm \
    for i in 1 2 3 4; do \
      npm ci --prefer-offline --no-audit --no-fund --maxsockets=5 --fetch-retries=5 && exit 0; \
      echo "Download interrupted, trying again ($i)"; sleep 5; \
    done; exit 1

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/db ./db
COPY --from=build --chown=node:node /app/scripts/migrate.mjs ./scripts/migrate.mjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["sh", "-c", "node scripts/migrate.mjs && exec node server.js"]
