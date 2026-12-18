# Phase 7: Hardening, OpenAPI Docs, and Portfolio Finish (Day 7)

**Goal:** Polish the project so a stranger can clone, boot, and verify it in under 10 minutes—complete with an OpenAPI spec, test coverage report (`>= 70%`), architecture sketch, load-test write-up, and final cleanup.

**Estimated Time:** ~5 hours (buffer for any slipped items, docs, coverage, cleanup)  
**Done When:** A fresh clone runs with one command, CI passes all checks with `>= 70%` coverage, OpenAPI docs match all `/v1` routes, and the README + one-page performance write-up are complete.

---

## Prerequisites

- [Phase 6](./phase-6-load-testing.md) complete (load test results and bottleneck analysis recorded)

---

## Implementation Steps

### 1. Buffer & Edge-Case Hardening
- [ ] Fix any bugs, flaky tests, or unhandled edge cases uncovered during Phase 6 load/soak runs.
- [ ] Audit graceful shutdown (`SIGTERM`/`SIGINT`) for both API server and BullMQ worker (no hanging open handles in tests or production).
- [ ] Audit TypeScript strictness across the repo:
  - Confirm `any` is never used (`npm run lint` and `npm run typecheck` pass cleanly).
  - Confirm all environment variables have sensible defaults or clear validation errors in `.env.example` and `src/config/env.ts`.
- [ ] Confirm `docker compose up` starts Postgres, Redis, mock payment provider, API, and worker (or document exact 1-command start + `npm run dev` / `npm run worker`).

### 2. Test Coverage Report (`>= 70%`)
- [ ] Configure Vitest coverage (`@vitest/coverage-v8`) in `vitest.config.ts` and add `"test:coverage": "vitest run --coverage"` to `package.json`.
- [ ] Run `npm run test:coverage` against real Postgres & Redis.
- [ ] Add targeted tests for any under-covered branches (error handler, webhook failure/restock path, worker retries, edge cases) until total coverage is **at least 70%**.

### 3. OpenAPI Specification (`openapi.yaml` or `docs/openapi.yaml`)
- [ ] Document all `/v1` endpoints:
  - `GET /health` (or `/v1/health`)
  - `POST /v1/products`, `GET /v1/products`, `GET /v1/products/:id`, `PATCH /v1/products/:id`, `DELETE /v1/products/:id`
  - `POST /v1/orders` (including required `Idempotency-Key` header), `GET /v1/orders/:id`
  - `POST /v1/webhooks/payments` (including `X-Payment-Signature` HMAC header)
- [ ] Document request/response schemas, API key security scheme, and standard error response (`400`, `401`, `404`, `409`, `429`, `500`).
- [ ] Validate the OpenAPI file (e.g., with `@redocly/cli lint` or Swagger validator) so there are zero syntax/schema errors.

### 4. README, Architecture Sketch, and Performance Write-Up
- [ ] Write a clean `README.md` containing:
  - Project overview and CI status badge
  - Architecture diagram (e.g., Mermaid or ASCII showing Client -> Express API -> Postgres / Redis Cache / BullMQ Queue -> Worker -> Mock Payment Provider)
  - **"Run in 10 minutes" Quickstart** (prerequisites, `.env` copy, `docker compose up`, migrations, seed, `npm test`, k6 command)
  - Explicit disclosure that the payment provider is a mock service and load tests ran locally on a laptop
  - Load-test results table (before/after for each optimization)
- [ ] Write a concise one-page write-up (`docs/performance-writeup.md` or section in `README.md`):
  - What bottleneck appeared first
  - What change you made and why
  - Before/after latency & throughput numbers
  - What you would do next in production

### 5. Final Fresh-Clone Verification & Portfolio Checklist
Test the full onboarding path in a clean temporary directory or fresh Docker volumes (`docker compose down -v`):
- [ ] Fresh setup boots cleanly with documented commands
- [ ] Migrations + seed run cleanly
- [ ] `npm run lint`, `npm run typecheck`, `npm run test:coverage` all pass
- [ ] Portfolio checklist from [roadmap.md](../roadmap.md):
  - [ ] Public repo with clear README and architecture sketch
  - [ ] One-command local start with Docker Compose
  - [ ] OpenAPI file for `/v1` endpoints
  - [ ] Load-test results table with before/after for each fix
  - [ ] One-page write-up (bottleneck, change, result, next steps)
  - [ ] CI badge on README
  - [ ] Note stating payment provider is a mock and load tests ran on a laptop
