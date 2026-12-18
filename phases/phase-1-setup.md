# Phase 1: Project Setup, Tooling, and CI (Day 1)

**Goal:** Bootstrap a runnable Node.js + Express + strict TypeScript repository with Docker Compose (PostgreSQL & Redis), Zod environment validation, Pino structured logging, a health endpoint, linting, Vitest, and a working GitHub Actions CI pipeline.

**Estimated Time:** ~5 hours (3h building, 1h writing tests, 1h reviewing errors & notes)  
**Done When:** A fresh clone starts with `docker compose up` and `npm test` passes in CI.

---

## Prerequisites

- Node.js (current LTS) and `npm` installed
- Docker and Docker Compose installed
- Git initialized in the repository

---

## Implementation Steps

### 1. Initialize Repository & TypeScript Configuration
- [ ] Initialize `package.json` (`npm init -y`) and set `"type": "module"` (or consistent ESM/CJS config for Vitest + `tsx`).
- [ ] Install core runtime dependencies: `express`, `zod`, `pino`, `pino-http`.
- [ ] Install dev dependencies: `typescript`, `@types/node`, `@types/express`, `tsx`, `eslint`, `@typescript-eslint/parser`, `@typescript-eslint/eslint-plugin`, `vitest`, `supertest`, `@types/supertest`.
- [ ] Create `tsconfig.json` with strict TypeScript habits enforced from day one:
  - `"strict": true`
  - `"noUncheckedIndexedAccess": true`
  - `"noImplicitOverride": true`
  - `"esModuleInterop": true`
  - `"skipLibCheck": true`
  - `"outDir": "dist"` and `"rootDir": "src"`
- [ ] Create the project directory skeleton matching [roadmap.md](../roadmap.md):
  ```text
  src/
    config/
    http/
    modules/
      products/
      orders/
      payments/
    db/
    cache/
    jobs/
  tests/
    integration/
    load/
  ```
- [ ] Add `npm` scripts in `package.json`: `dev`, `build`, `start`, `lint`, `typecheck` (`tsc --noEmit`), `test`, `test:integration`.

### 2. Configure ESLint & Formatting Rules
- [ ] Add ESLint configuration (`.eslintrc.*` or `eslint.config.mjs`) with TypeScript support.
- [ ] Enable `@typescript-eslint/no-explicit-any: "error"` so `any` is forbidden (use `unknown` and type-narrowing instead).
- [ ] Verify `npm run lint` and `npm run typecheck` run cleanly.

### 3. Docker Compose for Local Infrastructure
- [ ] Create `docker-compose.yml` defining:
  - `postgres` (e.g., `postgres:16-alpine`), exposed on `5432`, with a persistent volume and `healthcheck` (`pg_isready`).
  - `redis` (e.g., `redis:7-alpine`), exposed on `6379`, with a `healthcheck` (`redis-cli ping`).
- [ ] Add `.env.example` documenting `NODE_ENV`, `PORT`, `DATABASE_URL`, `REDIS_URL`, `LOG_LEVEL`, and `API_KEY`.
- [ ] Create `.gitignore` ignoring `node_modules/`, `dist/`, `.env`, and coverage output.

### 4. Zod Environment Parsing (`src/config/`)
- [ ] Create `src/config/env.ts` using Zod to parse and validate `process.env` at startup.
- [ ] Export the inferred `Env` type (`z.infer<typeof envSchema>`) and parsed `env` object so invalid or missing variables fail fast with clear error messages.

### 5. Structured Logging with Pino (`src/config/` or `src/http/`)
- [ ] Create a logger factory (`src/config/logger.ts`) using `pino` configured via `env.LOG_LEVEL`.
- [ ] Wire `pino-http` middleware in the Express app so every request emits structured JSON logs.

### 6. Express App & Health Endpoint (`src/http/`, `src/server.ts`)
- [ ] Create `src/http/app.ts` to construct and configure the Express app (JSON body parser, logger middleware, `/v1/health` or `/health` route returning `200 OK` with `{ status: "ok" }`).
- [ ] Separate app creation (`src/http/app.ts`) from server binding (`src/server.ts`) so Supertest can import `app` without binding a TCP port.
- [ ] Create `src/server.ts` to load `env`, start the HTTP server, and log the listening port.

### 7. First Passing Test & GitHub Actions CI
- [ ] Create a smoke test in `tests/health.test.ts` using Vitest and Supertest that calls `GET /health` (or `/v1/health`) and asserts HTTP `200` and payload shape.
- [ ] Configure `vitest.config.ts`.
- [ ] Create `.github/workflows/ci.yml` triggered on `push` and `pull_request` that:
  - Checks out code and sets up Node.js LTS with npm caching
  - Installs dependencies (`npm ci`)
  - Runs `npm run lint`
  - Runs `npm run typecheck`
  - Runs `npm test`

---

## Verification & Daily Check

- [ ] `docker compose up -d` brings up healthy Postgres and Redis containers.
- [ ] `npm run lint` and `npm run typecheck` pass with 0 errors.
- [ ] `npm test` runs Vitest and passes the health endpoint test.
- [ ] Push to GitHub and verify the CI workflow passes green.
- [ ] Initialize `README.md` with setup commands and start a dated daily log of issues & fixes.
