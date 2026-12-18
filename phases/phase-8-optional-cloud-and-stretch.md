# Phase 8 (Optional): Cloud Deployment and Stretch Goals

> **Note:** Per [roadmap.md](../roadmap.md), the MVP is complete after Phase 7 (Day 7). Only pursue this phase after all MVP tests, load-test results, and documentation are finished.

**Goal:** Containerize the API and worker for production, deploy to Google Cloud Run with managed secrets/CI rollback verification, and optionally explore cluster mode, OpenTelemetry, read replicas, or Terraform.

---

## Part A: Deploying to Google Cloud Run (~3–4 hours)

### 1. Production Multi-Stage Dockerfile
- [ ] Create `Dockerfile` with:
  - Builder stage: install dependencies and compile TypeScript (`npm run build`).
  - Runner stage: small Node LTS Alpine/Slim base image, production dependencies only (`npm ci --omit=dev`), copy `dist/`, run as a **non-root user** (`USER node`), expose `PORT`.
- [ ] Add `.dockerignore` (`node_modules`, `tests`, `.git`, `.env`, `coverage`).
- [ ] Verify the production image builds and runs locally against Docker Compose Postgres/Redis.

### 2. Hosted Postgres, Redis & Secrets
- [ ] Provision a hosted PostgreSQL and Redis instance (check current free-tier limits first, since Cloud Run is stateless and does not run databases).
- [ ] Store sensitive config (`DATABASE_URL`, `REDIS_URL`, `API_KEY`, `PAYMENT_WEBHOOK_SECRET`) in **Google Secret Manager** and map them to Cloud Run environment variables.
- [ ] Set a **$5 billing budget alert** and recheck Cloud Run pricing/free-tier quotas before deploying.

### 3. Artifact Registry & Cloud Run Deployment
- [ ] Build and push the container image to **Google Artifact Registry**.
- [ ] Deploy the API service to **Cloud Run** with `--max-instances` capped at `2–4` (to bound database connections and cost).
- [ ] Decide how the BullMQ worker runs (e.g., separate Cloud Run worker/service or always-on minimal instance if processing background jobs).

### 4. Automated CI/CD & Rollback Drill
- [ ] Add a `deploy` job in `.github/workflows/ci.yml` that runs **only on `main`** and **only after** `lint`, `typecheck`, and `test` pass.
- [ ] **Rollback drill:** Deploy a deliberately broken revision (e.g., failing health check or error route), verify Cloud Run traffic routing/health check catches it, and roll back cleanly to the previous revision.
- [ ] When measuring deployed latency from a distant region (e.g., Philippines to US), log and report **server-side latency** separately from client round-trip network latency.

---

## Part B: Stretch Goals (In Order of Value)

Pick these one at a time and measure before/after impact:

- [ ] **Node.js `cluster` mode:** Run multiple worker processes via `node:cluster` (staying under Postgres's connection limit: `processes * pool_max < 100`) and benchmark throughput gains with k6.
- [ ] **OpenTelemetry tracing:** Instrument Express, `pg`, `ioredis`, and BullMQ to trace a request across the HTTP API and background worker.
- [ ] **ORM comparison:** Implement one module (e.g., `products`) using Drizzle or Prisma and compare type ergonomics, SQL visibility, and latency against raw `pg`.
- [ ] **Read replica or PgBouncer:** Add connection pooling with PgBouncer or route read queries to a replica, and record before/after k6 numbers.
- [ ] **Blue-green or canary deployment:** Split Cloud Run traffic across revisions (`90%` / `10%`) before full rollout.
- [ ] **Infrastructure as Code:** Define Artifact Registry, Cloud Run services, Secret Manager bindings, and IAM roles in **Terraform**.
