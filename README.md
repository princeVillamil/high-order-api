# High-Load Order API

A versioned order and inventory REST API built with Node.js, Express, TypeScript (strict mode), and PostgreSQL—designed to stay correct under concurrent writes and verified with automated tests and k6 load tests.

See [roadmap.md](./roadmap.md) for the overall 7-day plan and [phases/](./phases/) for step-by-step implementation checklists.

## Tech Stack

- **Runtime & HTTP:** Node.js (LTS), Express 5, TypeScript (`strict`, `noUncheckedIndexedAccess`)
- **Validation & Logging:** Zod, Pino (`pino-http`)
- **Infrastructure (local):** Docker Compose (PostgreSQL 16, Redis 7)
- **Testing & CI:** Vitest, Supertest, ESLint, GitHub Actions

## Prerequisites

- Node.js 22 LTS (or 20.19+ / 24+) and `npm`
- Docker and Docker Compose

## Local Setup

1. **Install dependencies:**
   ```bash
   npm ci
   ```

2. **Create environment file:**
   ```bash
   cp .env.example .env
   ```
   Review `.env` and ensure `API_KEY`, `DATABASE_URL`, and `REDIS_URL` are set.

3. **Start PostgreSQL and Redis:**
   ```bash
   docker compose up -d
   docker compose ps
   ```

4. **Run the API in development mode:**
   ```bash
   npm run dev
   ```

5. **Build and run compiled output:**
   ```bash
   npm run build
   npm start
   ```

## Verification Commands

```bash
npm run lint        # Run ESLint across the repository
npm run typecheck   # Run TypeScript type checking (tsc --noEmit)
npm test            # Run Vitest unit & smoke tests
```

## Current Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/v1/health` | Returns `200 OK` with `{ "status": "ok" }` |

---

## Daily Log (Issues & Fixes)

### 2026-12-17
- **ESLint loading `eslint.config.mts`:** ESLint threw `The 'jiti' library is required for loading TypeScript configuration files`. Installed `jiti` as a dev dependency.
- **`tsc --noEmit` `TS6059` on root config:** TypeScript complained that `eslint.config.mts` was not under `rootDir: "./src"`. Added `"include": ["src"]`, enabled `"types": ["node"]`, and enabled `"noImplicitOverride": true` in `tsconfig.json`.
- **Node engine warning (`EBADENGINE`):** `eslint-visitor-keys` warned on Node `v23.7.0` (non-LTS). Pinned Node `22` LTS in `.github/workflows/ci.yml`.

### 2026-12-18
- **ESLint false positives in `dist/` and `.github/`:** `npm run lint` reported `process is not defined` and unused variable errors inside compiled `dist/` files and `.github/modernize/` hooks. Updated `eslint.config.mts` to ignore `dist/**`, `node_modules/**`, and `.github/**`, switched to `globals.node`, and explicitly enforced `@typescript-eslint/no-explicit-any: "error"`.
- **`package.json` scripts and dependencies:** Restored `dependencies` and `devDependencies` aligned with `package-lock.json`, fixed the `dis/server.js` typo to `dist/server.js`, and added `--env-file-if-exists=.env` to `dev` and `start` scripts.
- **Express middleware order in `src/http/app.ts`:** Moved `pinoHttp` and `express.json()` above `GET /v1/health` so health check requests pass through structured request logging.
- **Vitest startup env validation:** `src/config/env.ts` validates `process.env` at import time. Configured `test.env` in `vitest.config.ts` so `npm test` runs cleanly both locally and in CI without requiring a `.env` file.
