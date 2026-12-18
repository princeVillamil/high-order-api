# Phase 5: Redis Caching, BullMQ Worker, and Rate Limiting (Day 5)

**Goal:** Add Redis cache-aside for product reads with automatic invalidation on writes, move payment processing & notifications to a BullMQ background worker with retries, add rate limiting, and implement graceful shutdown.

**Estimated Time:** ~5 hours (3h building, 1h writing tests, 1h reviewing errors & notes)  
**Done When:** Cached product reads are measurably faster, product updates invalidate the cache, BullMQ jobs retry on provider failure and survive a worker restart, and the server/worker shut down cleanly.

---

## Prerequisites

- [Phase 4](./phase-4-third-party-integration.md) complete (mock payment provider and webhook handler working)
- Redis running in Docker Compose

---

## Implementation Steps

### 1. Redis Client & Cache-Aside Helpers (`src/cache/`)
- [ ] Install `ioredis` and `bullmq`.
- [ ] Create `src/cache/redis.ts` creating a shared `ioredis` client from `env.REDIS_URL` with explicit `maxRetriesPerRequest` settings (note: BullMQ requires `maxRetriesPerRequest: null` on its connection).
- [ ] Create `src/cache/cacheAside.ts` implementing typed helpers:
  - `getOrSet<T>(key: string, ttlSeconds: number, loader: () => Promise<T>, schema: z.ZodType<T>): Promise<T>`
  - `invalidate(key: string): Promise<void>` and `invalidatePattern(...)` (or versioned list keys so `GET /v1/products` and `GET /v1/products/:id` stay consistent).
- [ ] Handle Redis read/write errors gracefully (fail open to Postgres and log a warning so a transient Redis hiccup does not take down product reads).

### 2. Integrate Caching into Products Service (`src/modules/products/service.ts`)
- [ ] Cache `GET /v1/products/:id` under key `product:{id}` with a sensible TTL (e.g., 60s).
- [ ] Optionally cache `GET /v1/products` list queries using a cache version prefix (`products:list:v{n}:{limit}:{offset}`) that increments on any create/update/delete.
- [ ] Invalidate `product:{id}` (and bump list version) whenever:
  - `PATCH /v1/products/:id` or `DELETE /v1/products/:id` succeeds
  - An order transaction decrements product stock (or webhook restores stock on payment failure!) so cached stock stays accurate.

### 3. BullMQ Queues & Background Worker (`src/jobs/`)
- [ ] Create `src/jobs/queues.ts` defining queues:
  - `payment-charge` (or `order-payments`): processes charge requests against the mock payment provider after `POST /v1/orders` commits.
  - `webhook-processing` / `order-notifications`: processes asynchronous webhook follow-ups or order confirmation notifications.
- [ ] Configure default job options:
  - `attempts: 4`
  - `backoff: { type: "exponential", delay: 200 }`
  - `removeOnComplete` / `removeOnFail` retention limits so Redis memory doesn't grow unbounded.
- [ ] Update `POST /v1/orders` service so after the Postgres transaction commits, it enqueues the payment job (`{ orderId, amountCents, idempotencyKey }`) and returns `201` immediately without waiting on the third-party HTTP call.
- [ ] Create `src/jobs/worker.ts` (runnable as a standalone process or alongside the API in dev, and as a service in `docker-compose.yml`) that:
  - Consumes `payment-charge` jobs using the typed payment client from Phase 4.
  - Updates order status (`paid` / `failed`, restoring stock on terminal failure) idempotently.
  - Logs job start, retry, completion, and dead-letter/final failure with `orderId` and `jobId`.
  - Handles `SIGTERM` / `SIGINT` via `await worker.close()` so active jobs finish before exit.

### 4. Rate Limiting (`src/http/middleware/rateLimit.ts`)
- [ ] Add Redis-backed (or `express-rate-limit` + `rate-limit-redis`) rate limiting for `/v1` endpoints, returning `429 Too Many Requests` with `Retry-After` header in the unified error format.
- [ ] Make rate limits configurable via `env` so k6 load tests can adjust or explicitly test limits without fighting accidental low caps.
- [ ] *Fallback note (per roadmap):* If short on time, rate limiting is the first item to simplify or cut.

### 5. Graceful Shutdown (`src/server.ts`)
- [ ] Listen for `SIGINT` and `SIGTERM` in `src/server.ts`.
- [ ] Close in order:
  1. Stop accepting new HTTP connections (`server.close`)
  2. Close BullMQ queues/workers (`await worker.close()`, `await queue.close()`)
  3. Quit Redis (`await redis.quit()`)
  4. Drain Postgres pool (`await pool.end()`)

---

## Verification & Daily Check

- [ ] **Cache test (`tests/integration/cache.test.ts`):**
  - Read `GET /v1/products/:id` twice; verify second read hits Redis (e.g., via cache-hit metric/header or inspecting Redis key).
  - Update the product via `PATCH /v1/products/:id` (and also place an order reducing stock); verify the next `GET /v1/products/:id` returns the updated price/stock, not stale data.
- [ ] **Queue & worker resilience test:**
  - Enqueue an order while the mock provider returns `500` twice then `200`; verify `POST /v1/orders` returns fast (`< 50ms`) and the worker retries and settles the order.
  - Enqueue jobs, restart the worker mid-flight, and verify jobs in Redis are picked up and completed without loss.
- [ ] **Latency sanity check:** Measure `GET /v1/products/:id` cache miss vs cache hit latency locally.
