# AI Resume Screener

A hiring platform where recruiters post jobs, candidates apply with a PDF or DOCX resume (no account), and every applicant is scored and ranked against the job:

- **Embedding similarity** (Gemini embeddings, cosine similarity normalized to 0–100), and
- **LLM analysis** (Gemini structured JSON output): a 0–100 score, a shortlist/reject/review suggestion with a written reason that cites the job requirements, strengths, weaknesses and tailored interview questions.

`final_score = 0.4 × similarity + 0.6 × llm` (configurable). The AI only **suggests**; the recruiter's review status is never changed automatically.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    C[Candidate]
    R[Recruiter]
  end
  C & R --> N[client: nginx<br/>React SPA + /api proxy]
  N -->|/api| A[api: Express]
  A -->|users, jobs,<br/>applications| P[(PostgreSQL 16)]
  A -->|enqueue job id = application id| Q[(Redis 7<br/>BullMQ + rate limits)]
  A -->|save resume| U[[uploads volume]]
  Q --> W[worker: BullMQ]
  W -->|read resume| U
  W -->|extract text<br/>pdf-parse / mammoth| W
  W -->|embeddings + structured JSON| G[Gemini API]
  W -->|scores, AI analysis,<br/>processing_status| P
```

**Apply flow.** `POST /api/public/jobs/:id/apply` validates the file (extension, MIME type and magic bytes, 5 MB max), stores it, inserts an application with `processing_status = queued`, enqueues a BullMQ job and returns `{ applicationId }` immediately. The worker then:

1. extracts text (fails clearly on scanned or empty files),
2. embeds the job (cached on the job row and cleared when its text changes) and the resume,
3. computes cosine similarity and normalizes it to 0–100 (`server/src/config/scoring.ts`),
4. asks the LLM for structured JSON, validated with Zod. An invalid response is retried once with the validation error appended, and then the job fails,
5. blends the scores, saves everything and sets `processing_status = scored`.

Retries: 3 BullMQ attempts with exponential backoff, plus SDK-level retries for 408/429/5xx with per-request timeouts. Permanent errors (an unreadable file, a bad API key or model, invalid LLM output twice) fail immediately with a short `processing_error`, and a recruiter can **Retry** from the UI.

### Repository layout

```
client/   React + Vite + Tailwind + TanStack Query (served by nginx in Docker)
server/   Express API + BullMQ worker (same codebase, separate processes)
  src/ai/            Gemini providers, prompts, analysis contract (Zod + JSON Schema), fake provider
  src/config/        env (Zod), scoring constants, pipeline limits, rate limits
  src/db/            Drizzle schema, migrations runner     drizzle/  SQL migrations
  src/routes/ services/ repositories/ middleware/ storage/ queue/ worker/
shared/   Zod schemas + types used by client and server (consumed as TS source)
```

## Quick start (Docker Compose)

Requires Docker with Compose v2.

```bash
cp .env.example .env
# Edit .env: set JWT_SECRET and GEMINI_API_KEY (see "Environment variables").
docker compose up --build
```

Open **http://localhost:8080**. Recruiters sign up at `/recruiter/register`.

Optional sample data (demo recruiter `demo@example.com` / `demo-password-123` with 4 jobs):

```bash
docker compose run --rm --no-deps api node dist/seed.js
```

**No Gemini key yet?** Add `NODE_ENV=development` and `AI_PROVIDER=fake` to `.env`. The worker then uses a deterministic, offline keyword-matching stand-in, so the whole flow works. Its scores are **not** a real assessment, and it is refused when `NODE_ENV=production`.

Services: `postgres`, `redis`, `migrate` (one-shot, applies migrations), `api`, `worker`, `client` (nginx serving the SPA and proxying `/api`). `api` and `worker` share the `uploads` volume.

## Local development

Requires Node 24 and pnpm 9 (`corepack enable`).

```bash
pnpm install
cp .env.example .env                 # Postgres/Redis host ports (defaults 5433 / 6380)
cp server/.env.example server/.env   # set JWT_SECRET; GEMINI_API_KEY or AI_PROVIDER=fake
cp client/.env.example client/.env
docker compose up -d postgres redis
pnpm --filter @screener/server db:migrate
pnpm --filter @screener/server seed  # optional
pnpm dev                             # API :4000, worker, client :5173
```

Open **http://localhost:5173**. Vite proxies `/api` to the API, so the auth cookie stays same-origin.

| Command                                      | What it does                                                      |
| -------------------------------------------- | ----------------------------------------------------------------- |
| `pnpm dev`                                   | API + worker + client in watch mode                               |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Checks across all packages (tests need Postgres + Redis running)  |
| `pnpm format`                                | Prettier                                                          |
| `pnpm --filter @screener/server db:generate` | Generate a migration after changing `server/src/db/schema.ts`     |
| `pnpm --filter @screener/server db:migrate`  | Apply migrations                                                  |
| `pnpm --filter @screener/server seed`        | Seed the demo recruiter and jobs (idempotent)                     |
| `pnpm --filter @screener/server build`       | Bundle API, worker, migrate and seed into `server/dist` (esbuild) |

Tests use a separate database (`<DATABASE_URL db>_test`, created and migrated automatically, or `TEST_DATABASE_URL`). Gemini is always mocked in tests.

## Environment variables

### Root `.env` (Docker Compose)

| Variable                                              | Default                | Notes                                           |
| ----------------------------------------------------- | ---------------------- | ----------------------------------------------- |
| `JWT_SECRET`                                          | (none)                 | **Required.** At least 32 characters.           |
| `GEMINI_API_KEY`                                      | (none)                 | Required for real AI scoring.                   |
| `GEMINI_LLM_MODEL`                                    | `gemini-3.8-flash`     | Any Gemini text model with structured output.   |
| `GEMINI_EMBEDDING_MODEL`                              | `gemini-embedding-2`   | `gemini-embedding-001` is also supported.       |
| `GEMINI_EMBEDDING_DIMENSIONS`                         | `768`                  | 128–3072. The docs recommend 768, 1536 or 3072. |
| `CLIENT_HOST_PORT`                                    | `8080`                 | Host port for the app.                          |
| `POSTGRES_HOST_PORT` / `REDIS_HOST_PORT`              | `5433` / `6380`        | Host ports. The containers use 5432 / 6379.     |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `screener`             |                                                 |
| `WORKER_CONCURRENCY`                                  | `2`                    | Parallel resumes per worker.                    |
| `COOKIE_SECURE`                                       | `false`                | Set to `true` when serving over HTTPS.          |
| `NODE_ENV`, `AI_PROVIDER`                             | `production`, `gemini` | See "No Gemini key yet?" above.                 |

### `server/.env` (local dev; validated with Zod at startup)

| Variable                    | Default                  | Notes                                                                 |
| --------------------------- | ------------------------ | --------------------------------------------------------------------- |
| `DATABASE_URL`, `REDIS_URL` | (none)                   | **Required.**                                                         |
| `JWT_SECRET`                | (none)                   | **Required.** At least 32 characters.                                 |
| `JWT_TTL_HOURS`             | `168`                    | Session length.                                                       |
| `PORT`                      | `4000`                   |                                                                       |
| `CLIENT_ORIGIN`             | `http://localhost:5173`  | The only origin CORS allows.                                          |
| `TRUST_PROXY`               | `0`                      | Proxy hops to trust for client IPs (rate limiting). `1` behind nginx. |
| `COOKIE_SECURE`             | `true` in production     |                                                                       |
| `UPLOAD_DIR`                | `./uploads`              | Must be shared by the API and the worker.                             |
| `AI_PROVIDER`               | `gemini`                 | `fake` for offline dev (refused in production).                       |
| `GEMINI_*`                  | as above                 |                                                                       |
| `WORKER_CONCURRENCY`        | `2`                      |                                                                       |
| `LOG_LEVEL` / `LOG_FORMAT`  | `info` / pretty in dev   | `json` or `pretty`.                                                   |
| `TEST_DATABASE_URL`         | `DATABASE_URL` + `_test` | Tests only.                                                           |

### `client/.env`

| Variable                | Default                 | Notes                                     |
| ----------------------- | ----------------------- | ----------------------------------------- |
| `VITE_API_PROXY_TARGET` | `http://localhost:4000` | Where the Vite dev server proxies `/api`. |

## API

All JSON under `/api`. Errors always look like `{ "error": { "code", "message", "details?" } }`.

- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`. JWT in an httpOnly, SameSite=Lax cookie.
- **Recruiter** (scoped to the recruiter's own jobs; another recruiter's resources return 404):
  - `GET/POST /jobs`, `GET/PATCH/DELETE /jobs/:id`
  - `GET /jobs/:id/applications?page&pageSize&reviewStatus&aiRecommendation&processingStatus`, ranked by `final_score desc` (unscored last)
  - `GET /applications/:id`, `GET /applications/:id/resume` (authenticated download)
  - `PATCH /applications/:id/review`, `POST /applications/:id/retry` (failed applications only)
- **Public:** `GET /public/jobs`, `GET /public/jobs/:id`, `POST /public/jobs/:id/apply` (multipart: `name`, `email`, `resume`), `POST /public/applications/status` (`{ applicationId, email }`). The status endpoint returns only the processing state and a candidate-friendly status, never scores or AI output, and returns the same 404 for a wrong ID or a wrong email.
- **Rate limits** (Redis store, per client IP): auth 20/15 min, apply 10/hour, status 30/15 min (`server/src/config/rate-limits.ts`).

## Tuning

- `server/src/config/scoring.ts`: similarity normalization band (`floor`/`ceiling`) and blend weights. Calibrate the band with real data: embed a few known-good and known-bad resumes for one job and set the band around their cosines.
- `server/src/config/pipeline.ts`: text limits, timeouts, SDK retries.
- `server/src/ai/prompts.ts`: system prompt (prompt-injection and fairness rules).
