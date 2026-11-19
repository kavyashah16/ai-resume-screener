# AI Resume Screener

Full-stack hiring platform. Recruiters post jobs. Candidates apply with a PDF or DOCX resume (no account). A BullMQ worker extracts the text, embeds the resume and the job with Gemini, computes cosine similarity, asks a Gemini LLM for a structured analysis, and saves a blended `final_score` plus an AI recommendation and reason. The recruiter always makes the final decision. See README.md for setup, env vars and the architecture diagram.

## Stack

- TypeScript everywhere, `strict: true` (plus `noUncheckedIndexedAccess`).
- pnpm workspaces monorepo: `/client`, `/server`, `/shared` (shared Zod schemas and types).
- Client: React 19 + Vite, React Router 8, Tailwind CSS 4, TanStack Query 5.
- Server: Node 24 LTS / Express 5, Zod 4, helmet, CORS (client origin only), express-rate-limit with a Redis store (rate-limit-redis).
- DB: PostgreSQL 16 + Drizzle ORM 0.45 + drizzle-kit migrations (committed SQL under `server/drizzle/`).
- Queue: BullMQ on Redis 7. Queue name `resume-processing`, job id = application id.
- AI: `@google/genai`. Model names come from env only (`GEMINI_EMBEDDING_MODEL`, `GEMINI_LLM_MODEL`). `AI_PROVIDER=fake` gives deterministic offline providers for dev (refused in production).
- Parsing: pdf-parse v2 (PDF), mammoth (DOCX).
- Auth: recruiters only. bcryptjs + JWT (jose) in an httpOnly, SameSite=Lax cookie scoped to `/api`.
- Storage: `StorageService` interface (save/read/delete) with `LocalDiskStorage`. The API and worker share the `uploads` volume.
- Tests: Vitest (unit + integration with Supertest against a real `<db>_test` database). Gemini is always mocked.
- Docker: one server image (API, worker, migrate and seed are different commands); client image is nginx (SPA + `/api` proxy).

## Gotchas

- **TypeScript is pinned to `~6.0`.** TS 7 (native) is `latest` on npm, but typescript-eslint supports `<6.1`. Don't bump it until typescript-eslint does.
- **`/shared` is consumed as TS source** (`exports` -> `./src/index.ts`) in dev, tests and the Vite build. The server production build bundles it with esbuild (`server/build.mjs`), so it is a devDependency of the server. Use `.js` extensions on relative imports in `shared` and `server` (NodeNext).
- **Ports:** API 4000, client 5173 (Vite proxies `/api` to the API, so auth cookies stay same-origin). Docker: app on `CLIENT_HOST_PORT` (default 8080); the API is reachable only through nginx. Postgres and Redis host ports come from the root `.env` (`POSTGRES_HOST_PORT` default 5433, `REDIS_HOST_PORT` default 6380). If you change them, update `DATABASE_URL`/`REDIS_URL` in `server/.env`.
- Redis runs with `maxmemory-policy noeviction` (BullMQ requirement). Worker connections need `maxRetriesPerRequest: null`; the API's queue connection uses `enableOfflineQueue: false` so applies fail fast (503) when Redis is down.
- **Embeddings** (Gemini docs, checked 2026-11-19): `gemini-embedding-2` defaults to 3072 dims; 768/1536/3072 recommended; range 128-3072; input limit 8,192 tokens (`gemini-embedding-001`: 2,048). `gemini-embedding-2` has no `taskType`, so it uses text prefixes (`task: search result | query: ...` for the job, `title: none | text: ...` for the resume). `gemini-embedding-001` uses `taskType` RETRIEVAL_QUERY/RETRIEVAL_DOCUMENT. Cosine similarity is computed on raw vectors, so normalization does not matter.
- **LLM structured output** (from the installed SDK's `genai.d.ts`): `generateContent({ config: { responseMimeType: 'application/json', responseJsonSchema, systemInstruction, httpOptions: { timeout, retryOptions } } })`. The SDK retries 408/429/5xx. The JSON Schema in `server/src/ai/analysis-schema.ts` is hand-written (no `$schema`, no Gemini-only keywords); a unit test keeps it in sync with the Zod schema.
- **Status codes 400/401/403/404 from Gemini are permanent** (`PermanentAiError`): the job fails immediately, with no BullMQ retries.
- `pino-pretty` is a devDependency: production images must use `LOG_FORMAT=json` (the Dockerfile sets it).
- Windows: stopping a background `pnpm dev` may leave tsx/node children holding ports 4000/5173. Kill them explicitly.

## Layout

```
client/src/
  components/      ui primitives, layouts (public / auth / recruiter shell), status badges
  features/        auth, jobs, applications (applicants table, detail), public (jobs, apply, status)
  lib/             api client + typed endpoints, labels, formatting, form validation, resume-file check
  test/            render + fetch-mock helpers
server/
  build.mjs        esbuild production bundle -> dist/{index,worker,migrate,seed}.js
  drizzle/         SQL migrations (generated, committed)
  src/
    config/        env.ts (Zod), scoring.ts, pipeline.ts, rate-limits.ts
    db/            drizzle schema, client, migrations runner
    routes/        thin Express routers (parse input -> call service -> send response)
    services/      business logic (auth, jobs, apply, applications, status, health)
    repositories/  all DB access
    queue/         BullMQ producer (enqueue / requeue)
    worker/        text extraction, application processor, BullMQ job runner (retry/fail logic)
    ai/            Gemini providers, fake providers, prompts, analysis schema + validation
    storage/       StorageService + LocalDiskStorage
    middleware/    auth, error handler, rate limiters, upload (multer)
    lib/           logger, errors, scoring math, file-type detection, jwt, password, shutdown
    scripts/       migrate.ts, seed.ts
    app.ts         Express app factory (no listen; used by tests)
    index.ts       API entrypoint
    worker.ts      worker entrypoint (separate process)
  test/            integration tests + helpers (test db, fakes, PDF/DOCX fixture builders)
shared/src/        Zod schemas + DTO types used by both client and server
```

## Commands (run from repo root)

- `pnpm install`
- `docker compose up -d postgres redis`, then `pnpm dev`: API + worker + client in watch mode
- `pnpm typecheck`, `pnpm lint`, `pnpm format` / `pnpm format:check`, `pnpm test` (tests need Postgres + Redis)
- `pnpm --filter @screener/server db:generate`: generate a migration from schema changes
- `pnpm --filter @screener/server db:migrate`: apply migrations
- `pnpm --filter @screener/server seed`: demo recruiter (`demo@example.com` / `demo-password-123`) + 4 jobs, idempotent
- `pnpm --filter @screener/server build` / `pnpm --filter @screener/client build`: production builds
- `docker compose up --build`: full stack. Seed with `docker compose run --rm --no-deps api node dist/seed.js`

Before finishing any change: `pnpm typecheck && pnpm lint && pnpm test` must pass.

## Conventions

- No business logic in route handlers. Routes -> services -> repositories.
- Validate every input (body, params, query) with Zod (shared schemas where the client uses them too). Validate env at startup with Zod and fail fast.
- One error shape: `{ "error": { "code": string, "message": string, "details"?: unknown } }`, produced only by the central error handler. Throw `AppError` subclasses (`NotFoundError`, `ConflictError`, ...); error codes live in `shared/src/errors.ts`.
- Structured JSON logs (pino). Worker logs always include `applicationId` and a `step`. Never log resume text, passwords, tokens or candidate emails.
- No secrets in code. Keep the `.env.example` files in sync with `env.ts` and `docker-compose.yml`.
- Recruiter endpoints are always scoped to the recruiter's own jobs. Another recruiter's resource returns 404, not 403.
- `processing_status` (system) and `review_status` (recruiter) are separate. AI output never changes `review_status`.
- The public candidate status endpoint never returns scores, the AI recommendation or reason, or strengths and weaknesses. A wrong ID, a wrong email and malformed input all return the same 404.
- Treat resume text as untrusted input to the LLM (delimited, closing tags neutralized). Never judge on protected attributes.
- Worker steps must be idempotent (safe to re-run on BullMQ retry).
- Scoring constants live only in `server/src/config/scoring.ts`.
- File names: kebab-case. Named exports only.
- Zod `.partial()` on a schema with `.default()` still applies the default on PATCH; keep defaults off update schemas.

## Workflow

- Ask before deciding anything that is expensive to change later (data model, auth, public API shape).
- Run typecheck, lint and tests after each change.
