# Phase 2: Database Schema, Pool, and Products API (Day 2)

**Goal:** Set up PostgreSQL connection pooling and versioned migrations for `products`, `orders`, `order_items`, and `idempotency_keys`, then build the `/v1/products` CRUD API with strict layer separation, Zod validation middleware, consistent error formatting, and request IDs.

**Estimated Time:** ~5 hours (3h building, 1h writing tests, 1h reviewing errors & notes)  
**Done When:** Products CRUD works against real PostgreSQL, invalid input returns a clear `400`, and 15+ tests pass.

---

## Prerequisites

- [Phase 1](./phase-1-setup.md) complete (`docker compose up` running Postgres, Express app and Vitest working)

---

## Implementation Steps

### 1. Database Pool & Transaction Helper (`src/db/`)
- [ ] Install `pg`, `@types/pg`, and `node-pg-migrate`.
- [ ] Create `src/db/pool.ts` configuring a `pg.Pool` from `env.DATABASE_URL` with explicit pool size (e.g., `max: 10`), `idleTimeoutMillis`, and `connectionTimeoutMillis`.
- [ ] Add a `checkDatabaseHealth()` helper (`SELECT 1`) and update `/health` to verify DB connectivity.
- [ ] Create `src/db/transaction.ts` exporting a `withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T>` helper that acquires a client, runs `BEGIN`, commits on success, rolls back on error, and always calls `client.release()`.

### 2. Schema Design & Migrations (`src/db/migrations/`)
- [ ] Configure `node-pg-migrate` scripts in `package.json`: `migrate:up`, `migrate:down`, `migrate:create`.
- [ ] Create initial migration(s) defining:
  - `products`:
    - `id` (`UUID` PK or `BIGSERIAL` PK)
    - `sku` (`TEXT NOT NULL UNIQUE`)
    - `name` (`TEXT NOT NULL`)
    - `price_cents` (`INTEGER NOT NULL CHECK (price_cents >= 0)`)
    - `stock` (`INTEGER NOT NULL CHECK (stock >= 0)`) — database-level guard against negative stock
    - `created_at`, `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)
  - `orders`:
    - `id` (`UUID` PK)
    - `status` (`TEXT NOT NULL`) — e.g., `'pending' | 'paid' | 'failed' | 'cancelled'`
    - `total_cents` (`INTEGER NOT NULL CHECK (total_cents >= 0)`)
    - `created_at`, `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)
  - `order_items`:
    - `id` (`UUID` PK)
    - `order_id` (`UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE`)
    - `product_id` (`UUID NOT NULL REFERENCES products(id)`)
    - `quantity` (`INTEGER NOT NULL CHECK (quantity > 0)`)
    - `unit_price_cents` (`INTEGER NOT NULL CHECK (unit_price_cents >= 0)`)
  - `idempotency_keys`:
    - `key` (`TEXT PRIMARY KEY` or `UNIQUE`)
    - `request_hash` (`TEXT NOT NULL`)
    - `status_code` (`INTEGER`)
    - `response_body` (`JSONB`)
    - `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`)
- [ ] Add indexes for common queries (`order_items(order_id)`, `orders(status, created_at)`, `products(sku)`).
- [ ] Run migrations against local Postgres (`npm run migrate:up`).

### 3. Request IDs, API Key Middleware & Unified Error Handler (`src/http/`)
- [ ] Add request ID middleware (`src/http/middleware/requestId.ts`) reading `X-Request-Id` or generating a UUID, attaching it to `req`, response header `X-Request-Id`, and Pino child logger bindings.
- [ ] Create typed application error classes (`src/http/errors.ts`), e.g., `AppError`, `ValidationError` (400), `NotFoundError` (404), `ConflictError` (409), `UnauthorizedError` (401).
- [ ] Create centralized error-handling middleware (`src/http/middleware/errorHandler.ts`) returning one consistent JSON error shape:
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Human readable message",
      "details": [],
      "requestId": "..."
    }
  }
  ```
- [ ] Create Zod validation middleware (`src/http/middleware/validate.ts`) that validates `req.body`, `req.params`, and `req.query`, forwarding Zod failures as `400` with field-level details.
- [ ] Add simple API key authentication middleware (`src/http/middleware/apiKey.ts`) if protecting `/v1` routes using `env.API_KEY`.

### 4. Products Module (`src/modules/products/`)
Keep layers strictly separated (routes -> service -> repository):
- [ ] `schemas.ts`: Zod schemas for `createProductSchema`, `updateProductSchema`, `productIdParamSchema`, `listProductsQuerySchema`, and inferred TypeScript types (`z.infer<...>`).
- [ ] `repository.ts`:
  - Typed `ProductRow` interface matching PostgreSQL column types.
  - Raw parameterized SQL queries (`$1`, `$2`, ...) for `create`, `findById`, `findAll` (with limit/offset pagination), `update`, and `delete` (or soft-delete if preferred).
  - Map Postgres unique-violation (`23505` on `sku`) cleanly to a `ConflictError` (`409`).
- [ ] `service.ts`: Business rules, orchestrating repository calls and throwing `NotFoundError` (`404`) when a product is missing.
- [ ] `routes.ts`: Express router mounted under `/v1/products`:
  - `POST /v1/products` -> `201 Created`
  - `GET /v1/products` -> `200 OK`
  - `GET /v1/products/:id` -> `200 OK`
  - `PATCH /v1/products/:id` -> `200 OK`
  - `DELETE /v1/products/:id` -> `204 No Content` (or `200 OK`)

---

## Verification & Daily Check

- [ ] Write unit tests for Zod schemas and error formatting.
- [ ] Write integration tests (`tests/integration/products.test.ts`) against real PostgreSQL (ensure test DB runs migrations and cleans tables between tests):
  - Create, list, get, update, delete product happy paths
  - Invalid payload / negative price or stock -> `400` with unified error format and `requestId`
  - Duplicate `sku` -> `409 Conflict`
  - Missing product ID -> `404 Not Found`
  - Valid UUID format check on `:id` -> `400` on malformed ID
- [ ] Confirm **15+ tests pass** and CI is updated (provision a Postgres service container in `.github/workflows/ci.yml` so integration tests run in CI).
