# Node order API MVP roadmap

Updated 17 Dec 2026

## Goal and MVP scope

Build a versioned order and inventory API in Node.js, Express, TypeScript and PostgreSQL that stays correct under concurrent orders, then prove it with automated tests and load tests. The plan is seven days at about 5 hours a day, 35 hours in total, and is written for someone comfortable with JavaScript who is still getting used to TypeScript.

The core idea is the same as the earlier PHP plan: correctness under concurrency, caching, background work, third-party integration, testing and load testing. Only the stack changes.

| In the MVP | Not in the MVP |
| --- | --- |
| Products, stock and orders API under `/v1` | User accounts and login beyond a simple API key |
| Postgres transactions, row locking, idempotency keys | A frontend or dashboard |
| Redis cache for product reads | Real payments |
| BullMQ background queue and a worker | Multi-region or Kubernetes setups |
| Payment-style third-party integration against a mock provider | Cloud deployment (optional, see the last sections) |
| Integration tests, a concurrency test, k6 load tests | |
| README, OpenAPI file, CI | |

| Target | Value |
| --- | --- |
| Sustained load | 100 requests/s for 5 minutes, 80% reads and 20% writes |
| p95 latency, cached reads | under 100 ms |
| p95 latency, order creation | under 250 ms |
| Error rate under load | under 1% |
| Oversold stock or duplicate orders | 0 |
| Test coverage | at least 70% |

These targets assume everything runs on your laptop. Run one baseline first, then adjust the numbers to what your machine can do, and write down the final targets.

## Stack and structure

| Tool | Used for | Why this one |
| --- | --- | --- |
| Node.js (current LTS) and Express | HTTP server and routing | The most common Node API stack, so skills transfer |
| TypeScript, strict mode | Typed code | Strict mode forces you to learn the type system properly |
| node-postgres (`pg`) with raw SQL | Database access, transactions, locking | Teaches what the database is really doing |
| node-pg-migrate | Schema migrations | Versioned, repeatable schema changes |
| Zod | Request validation and inferred types | One schema gives runtime checks and TypeScript types |
| Redis with ioredis | Cache and queue backend | Standard for caching at scale |
| BullMQ | Background jobs and retries | Keeps slow work out of web requests |
| Pino | Structured JSON logs | Searchable logs with request IDs |
| Vitest and Supertest | Unit and integration tests | Fast, TypeScript-friendly |
| k6 | Load, spike and soak tests | Scripts in JavaScript, good percentile reports |
| Docker Compose | Postgres, Redis, mock payment provider | One-command start |
| GitHub Actions | Run lint, types and tests on every push | Free for public repositories |

TypeScript habits to build from day one: turn on `strict` and `noUncheckedIndexedAccess`, never use `any` (use `unknown` and narrow it), infer types from Zod schemas instead of writing them twice, and type your database rows.

```text
src/
  config/        env parsing with Zod
  http/          routes, middleware, error handler
  modules/
    products/    routes, service, repository, schemas
    orders/      routes, service, repository, schemas
    payments/    provider client, webhook handler
  db/            pool, migrations, transaction helper
  cache/         redis client, cache-aside helpers
  jobs/          queues, worker, job handlers
  server.ts      app wiring and graceful shutdown
tests/
  integration/   real Postgres and Redis
  load/          k6 scripts
mock-payments/   small fake payment provider
```

Keep the layers separate: routes handle HTTP, services hold business rules, repositories hold SQL. That separation is what makes the code testable and is a common interview topic.

## Seven-day plan

Each day ends with something that runs and a check that says it is done. Commit at least once a day, keep a short dated log of what broke and how you fixed it, and write the README as you go.

| Day | Focus | Build | Learn | Done when |
| --- | --- | --- | --- | --- |
| 1 | Setup | Repo, strict TypeScript, Express app, Docker Compose with Postgres and Redis, env parsing with Zod, Pino logging, health endpoint, ESLint, Vitest, first passing test, GitHub Actions running lint, type check and tests | Strict TypeScript config, Compose, CI basics | A fresh clone runs with `docker compose up` and `npm test` passes in CI |
| 2 | Schema and products | Migrations for products, orders, order items and idempotency keys; connection pool; products endpoints; Zod validation middleware; one error format; request IDs | SQL schema design, constraints, indexes, typed repositories | CRUD works, invalid input returns a clear 400, 15+ tests pass |
| 3 | Orders and correctness | Order creation in one transaction, conditional stock decrement, idempotency keys, order status field | Transactions, isolation, row locks, `ON CONFLICT` | 50 parallel orders for 10 units of stock produce exactly 10 orders and stock never goes negative |
| 4 | Third-party integration | A small mock payment provider in Docker, a typed client with timeouts and retries with backoff, a webhook endpoint with HMAC signature check | Timeouts, retry policy, webhook security, failure handling | A slow or failing provider never hangs or crashes order requests; a bad signature is rejected |
| 5 | Cache and queue | Redis cache-aside for product reads with invalidation on update, BullMQ queue and worker for webhook processing and order notifications, rate limiting | Caching strategies, cache invalidation, queues, retries, graceful shutdown | Cached reads are measurably faster; jobs retry on failure and survive a worker restart |
| 6 | Load testing | k6 scripts for reads, writes and mixed traffic, baseline, `EXPLAIN ANALYZE` on slow queries, pool and index tuning, spike and soak runs, results table | Percentiles, bottleneck hunting, Little's law, profiling | Targets met, or the bottleneck is found and written up |
| 7 | Hardening and docs | OpenAPI file, README with architecture sketch, graceful shutdown, coverage report, results graphs, cleanup, buffer for anything that slipped | Technical writing, finishing a project | A stranger can run it in 10 minutes and see the results |

**If you fall behind:** cut the rate limiting first, then the third-party integration retries, and keep a simple version of each. Never cut the concurrency test or the load test, because they are the proof of the project.

**Daily rhythm that works:** about 3 hours building, 1 hour writing tests for what you built, 1 hour reading errors and notes. Writing the test the same day catches design mistakes while they are cheap to fix.

## Key designs and calculations

Do the estimates before day 6, then compare them with what k6 shows. A gap between estimate and result is a finding worth writing up.

**Stock decrement without overselling.** One conditional update is atomic: the database only changes the row if enough stock remains.

```sql
UPDATE products
SET stock = stock - $1
WHERE id = $2 AND stock >= $1;
-- 0 rows updated means out of stock: roll back and return 409
```

Also try the second approach, `SELECT ... FOR UPDATE` inside the transaction, and compare the two. Knowing both, and when each fits, is a good interview answer.

**Idempotency.** The client sends an `Idempotency-Key` header. Store it in a table with a unique constraint and the saved response. Insert with `ON CONFLICT DO NOTHING`; if the insert did nothing, return the saved response instead of creating a second order.

**Concurrency.** Little's law gives requests in flight from arrival rate and latency.

$$L = \lambda \times W = 100\ \text{req/s} \times 0.15\ \text{s} = 15\ \text{requests in flight}$$

**Node capacity.** Node runs your JavaScript on one thread. If a request uses 5 ms of CPU, one process tops out near 200 requests/s, so plan for about 140 at 70% load. If the test needs more, run several processes with the `cluster` module or several containers.

$$1 / 0.005\ \text{s} = 200\ \text{req/s}, \quad 200 \times 0.7 = 140\ \text{req/s}$$

**Connection pool.** A pool of 10 connections with write transactions holding a connection for 20 ms can serve at most 500 writes/s. Postgres defaults to 100 total connections, so pool size multiplied by process count must stay well under that.

$$10 / 0.020\ \text{s} = 500\ \text{writes/s}$$

**Hot row limit.** If every order locks the same product row for 20 ms, that product allows at most 50 orders/s no matter how many servers you add. Test this on purpose with one popular product and write down what you see.

**Cache benefit.** With an 80% hit rate at 2 ms and misses costing 15 ms, average read latency falls to 4.6 ms.

$$0.8 \times 2 + 0.2 \times 15 = 4.6\ \text{ms}$$

**Retries.** If a payment call retries 3 times with a 200 ms, 400 ms and 800 ms backoff, the worst case adds 1.4 seconds. That is why payment calls belong in the queue, not in the order request.

## Testing and load-test plan

Test against a real Postgres and Redis, not mocks, because the interesting bugs live in transactions and timing. Change one thing at a time between load runs so every improvement has a number next to it.

| Test | What it checks | Pass condition |
| --- | --- | --- |
| Unit tests | Validation schemas, pricing and stock rules, backoff logic | All pass in CI |
| Integration tests | Each endpoint with a real test database, error responses | All pass in CI, 70%+ coverage |
| Concurrency test | 50 parallel orders for 10 units of stock | Exactly 10 succeed, stock never below 0 |
| Idempotency test | Same order request sent 5 times | One order created, same response each time |
| Provider failure test | Mock provider times out or returns 500 | Order request stays fast, job retries, no crash |
| Webhook test | Valid and tampered signatures | Valid accepted, tampered rejected |
| Cache test | Update a product after it was cached | Next read shows the new value |
| Baseline load | Mixed traffic at 20 requests/s, 3 minutes | Record p50, p95, p99 and errors |
| Target load | 100 requests/s, 5 minutes, 80% reads and 20% writes | Targets in the first section met |
| Hot-row test | All orders for one product | Record the maximum orders/s and explain it |
| Spike test | Jump from 10 to 200 requests/s | Errors recover within 60 seconds |
| Soak test | 30 requests/s for 20 minutes | Memory and latency stay flat |

**Running k6 on the same laptop as the API and database makes all of them compete for CPU.** Note that in your write-up, and watch CPU while the test runs. If k6 itself is the bottleneck, lower the rate or run it on a second machine.

**Record for each load run:** date, git commit, change made, requests/s, p50, p95, p99, error rate and the bottleneck you saw.

| Run | Change | req/s | p95 (ms) | Errors | Bottleneck |
| --- | --- | --- | --- | --- | --- |
| 1 | Baseline | | | | |
| 2 | | | | | |
| 3 | | | | | |

## Optional later: cloud deployment and stretch goals

**This section is optional.** The MVP is complete after day 7 without it. Come back only if you want to keep going with the project.

**Deploying to Google Cloud Run (about 3–4 hours):**

1. Write a production Dockerfile with a multi-stage build, a non-root user and a small final image
2. Push the image to Artifact Registry and deploy to Cloud Run with a max-instances limit of 2–4
3. Store secrets in Secret Manager and read them through environment variables
4. Use a hosted Postgres and Redis with a free tier (check current limits first), since Cloud Run does not run databases for you
5. Add a deploy job to GitHub Actions that runs only after tests pass on the main branch
6. Deploy a deliberately broken build and confirm you can roll back to the previous revision

Cloud Run's monthly free allowance included 2 million requests when I checked Google's [pricing page](https://cloud.google.com/run/pricing) on 17 Dec 2026. Recheck it before you deploy, set a $5 budget alert, and note that a managed database is usually the part that costs money. Latency measured from the Philippines to a US region includes network distance, so report server-side latency.

**Stretch goals, in order of value:**

- [ ] Run Node in cluster mode and measure the throughput gain
- [ ] Add OpenTelemetry traces across the API and the worker
- [ ] Try Drizzle or Prisma on one module and compare it with raw SQL
- [ ] Read replica or PgBouncer connection pooling, with before and after numbers
- [ ] Blue-green or canary deployment
- [ ] Terraform for the cloud setup

## Resume bullets and portfolio checklist

**Resume bullets** (fill in your real numbers and delete any bullet you did not build; never leave the X in):

- Built a versioned REST API for orders and inventory in Node.js, Express, TypeScript (strict) and PostgreSQL, sustaining X requests/s at p95 X ms with under X% errors in k6 load tests
- Eliminated overselling and duplicate orders using transactions, conditional stock updates and idempotency keys, verified by a 50-way concurrency test
- Cut average read latency by X% with Redis cache-aside and moved payment webhook processing to a BullMQ worker with retries
- Wrote X integration tests against real Postgres and Redis, reaching X% coverage, with lint, type checks and tests running in GitHub Actions
- Diagnosed bottlenecks with `EXPLAIN ANALYZE` and pool tuning, improving throughput from X to X requests/s

**Portfolio checklist:**

- [ ] Public repository with a clear README and a short architecture sketch
- [ ] One-command local start with Docker Compose
- [ ] OpenAPI file for the `/v1` endpoints
- [ ] Load-test results table with a before and after for each fix
- [ ] A one-page write-up: the bottleneck, the change, the result, what you would do next
- [ ] CI badge on the README
- [ ] A note stating the payment provider is a mock and the load tests ran on a laptop

**In interviews, be ready to explain:** why the conditional update prevents overselling, what idempotency keys solve, why payment calls run in a queue, how cache invalidation works here, and what your load test showed first.