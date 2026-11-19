# syntax=docker/dockerfile:1
# One image for the API and the worker (different commands). Build context: repo root.
#   docker build -f server/Dockerfile .

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

# ---- deps + build ----
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter @screener/server...
COPY shared shared
COPY server server
RUN pnpm --filter @screener/server build \
 && pnpm --filter @screener/server deploy --prod /out

# ---- runtime ----
FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    LOG_FORMAT=json \
    UPLOAD_DIR=/app/uploads \
    MIGRATIONS_DIR=/app/drizzle
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/package.json ./package.json
COPY --from=build /repo/server/dist ./dist
COPY --from=build /repo/server/drizzle ./drizzle
# The uploads dir must exist (owned by node) so a fresh named volume inherits the ownership.
RUN mkdir -p /app/uploads && chown -R node:node /app/uploads
USER node
EXPOSE 4000
# Default: API. The worker runs `node dist/worker.js`, migrations `node dist/migrate.js`.
CMD ["node", "--enable-source-maps", "dist/index.js"]
