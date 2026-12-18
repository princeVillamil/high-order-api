# Phase 6: Load Testing, Profiling, and Tuning (Day 6)

**Goal:** Write k6 load, hot-row, spike, and soak test scripts, run a baseline, compare results against back-of-the-envelope calculations, diagnose bottlenecks with `EXPLAIN ANALYZE` and pool/index tuning, and document every run with before/after numbers.

**Estimated Time:** ~5 hours (3h building/running tests, 1h analyzing metrics, 1h writing notes)  
**Done When:** MVP performance targets are met (or the exact machine/DB bottleneck is identified, measured, and written up).

---

## Prerequisites

- [Phase 5](./phase-5-cache-and-queue.md) complete (API, Redis cache, and BullMQ worker running end-to-end)
- `k6` installed locally (or runnable via Docker)

---

## Pre-Test Capacity Calculations (Do Before Running k6)

Verify these estimates from [roadmap.md](../roadmap.md) and compare them with your measured k6 numbers:

- **Little's Law:** $L = \lambda \times W = 100\ \text{req/s} \times 0.15\ \text{s} = 15$ requests in flight
- **Single-process Node CPU:** ~5 ms CPU/req -> ~200 req/s max (~140 req/s at 70% load)
- **Postgres Pool:** `max = 10` connections with 20 ms write transactions -> max $10 / 0.020\ \text{s} = 500$ writes/s
- **Hot-Row Limit:** Locking one product row for 20 ms caps that product at $1 / 0.020\ \text{s} = 50$ orders/s regardless of server count
- **Cache Benefit:** 80% hit rate at 2 ms + 20% miss at 15 ms -> 4.6 ms average read latency

**MVP Targets:**
- Sustained load: `100 req/s` for `5 minutes` (`80%` reads / `20%` writes)
- `p95` cached reads: `< 100 ms`
- `p95` order creation: `< 250 ms`
- Error rate under load: `< 1%`
- Oversold stock or duplicate orders: `0`

---

## Implementation Steps

### 1. Seed Realistic Test Data (`scripts/seed-load.ts` or `src/db/seed.ts`)
- [ ] Create a deterministic seed script that populates:
  - Enough products (e.g., 500–1,000 products with generous stock) for distributed read/write traffic
  - 1 dedicated "hot" product with large stock for the hot-row contention test
- [ ] Make sure rate limits are appropriately configured (or disabled via env for capacity benchmarking) before running k6.

### 2. Write k6 Load Test Scripts (`tests/load/`)
- [ ] `tests/load/baseline.js`: Mixed traffic (`80%` `GET /v1/products/:id`, `20%` `POST /v1/orders` with unique `Idempotency-Key` per request) at `20 req/s` for `3 minutes`.
- [ ] `tests/load/target.js`: Mixed traffic (`80%` reads / `20%` writes) at `100 req/s` for `5 minutes` with k6 `thresholds` matching the MVP targets (`p(95)<100` for read trend, `p(95)<250` for write trend, `http_req_failed<0.01`).
- [ ] `tests/load/hot-row.js`: Ramping arrival rate where **all** orders target a single product ID to observe lock contention and record the maximum orders/s ceiling.
- [ ] `tests/load/spike.js`: Jump from `10 req/s` to `200 req/s` and back down to `10 req/s`; verify errors recover within `60 seconds`.
- [ ] `tests/load/soak.js`: Sustained `30 req/s` for `20 minutes`; monitor Node RSS/heap memory, Redis memory, Postgres connections, and latency drift.

### 3. Run Baseline & Tune One Variable at a Time
- [ ] Ensure logging level in load tests isn't printing excessive debug JSON to stdout (use `LOG_LEVEL=warn` or `info` during benchmarks and measure impact).
- [ ] Run **Baseline (`20 req/s`, 3 min)** and record `p50`, `p95`, `p99`, error rate, and CPU/memory usage.
- [ ] Run **Target Load (`100 req/s`, 5 min)** and identify the first bottleneck (CPU saturation from k6 sharing the laptop, DB query plan, pool exhaustion, Redis round-trips, or Pino sync logging).
- [ ] Run `EXPLAIN (ANALYZE, BUFFERS)` in `psql` on:
  - Product lookup and list pagination queries
  - Order creation `UPDATE products ...` and `INSERT` queries
  - `GET /v1/orders/:id` join/lookup query
- [ ] Add missing indexes, tune `pg.Pool` `max` size, or eliminate N+1 queries—**changing one thing per run** and recording a new row in the results table:

| Run | Date | Commit | Change | req/s | p50 (ms) | p95 (ms) | p99 (ms) | Errors | Bottleneck |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | | | Baseline | | | | | | |

### 4. Verify Invariants After Load Runs
- [ ] Query Postgres after every write-heavy load run:
  - Confirm `SELECT COUNT(*) FROM products WHERE stock < 0;` is `0`.
  - Confirm total ordered quantity per product equals `initial_stock - remaining_stock` (zero overselling).
  - Confirm no duplicate orders exist for reused `Idempotency-Key` values.

---

## Verification & Daily Check

- [ ] Baseline, Target, Hot-Row, Spike, and Soak k6 scripts all execute cleanly from `tests/load/`.
- [ ] `EXPLAIN ANALYZE` outputs saved or summarized for key queries.
- [ ] Results table filled in with real observed metrics and clear notes about laptop CPU contention if k6 ran on the same machine.
