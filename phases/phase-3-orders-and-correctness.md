# Phase 3: Orders, Transactions, and Concurrency Correctness (Day 3)

**Goal:** Implement `/v1/orders` with atomic stock decrements inside PostgreSQL transactions, `Idempotency-Key` deduplication, order status lifecycle, and prove zero overselling and zero duplicate orders under 50-way parallel load.

**Estimated Time:** ~5 hours (3h building, 1h writing tests, 1h reviewing errors & notes)  
**Done When:** 50 parallel orders for 10 units of stock produce exactly 10 orders, stock never goes negative, and repeated `Idempotency-Key` requests return the exact saved response without creating duplicate orders.

---

## Prerequisites

- [Phase 2](./phase-2-schema-and-products.md) complete (`products`, `orders`, `order_items`, `idempotency_keys` tables migrated, transaction helper ready)

---

## Key Concepts to Implement

1. **Conditional Stock Decrement (Atomic Update):**
   ```sql
   UPDATE products
   SET stock = stock - $1, updated_at = now()
   WHERE id = $2 AND stock >= $1
   RETURNING id, price_cents, stock;
   ```
   - `0` rows updated means either the product doesn't exist (`404`) or stock is insufficient (`409 Conflict`) -> roll back the transaction.
   - *Comparison exercise (per roadmap):* Also benchmark/try `SELECT ... FOR UPDATE` inside the transaction in a branch or test helper and note the lock/contention differences.
2. **Idempotency via `ON CONFLICT DO NOTHING`:**
   - Require (or support) the `Idempotency-Key` header on `POST /v1/orders`.
   - Insert the key inside/before order creation with `ON CONFLICT (key) DO NOTHING`.
   - If the insert affected `0` rows, return the saved response (`status_code` + `response_body`) — or `409`/`422` if the `request_hash` differs from the original payload.

---

## Implementation Steps

### 1. Orders Schemas & Types (`src/modules/orders/schemas.ts`)
- [ ] Define `OrderStatus` enum/union (`'pending' | 'payment_pending' | 'paid' | 'failed' | 'cancelled'`).
- [ ] Define `createOrderSchema` accepting `items: Array<{ productId: string; quantity: number }>` (non-empty array, integer `quantity > 0`, deduplicate or reject duplicate `productId` entries in the same request).
- [ ] Define `orderIdParamSchema` and `idempotencyHeaderSchema` (`Idempotency-Key` string, non-empty, bounded length).

### 2. Orders & Idempotency Repositories (`src/modules/orders/repository.ts`)
- [ ] Define typed row interfaces: `OrderRow`, `OrderItemRow`, `IdempotencyKeyRow`.
- [ ] Implement `claimIdempotencyKey(client, key, requestHash)`:
  - `INSERT INTO idempotency_keys (key, request_hash) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING RETURNING *`
  - If no row returned, `SELECT` the existing row. If `request_hash` mismatches, throw `ConflictError`. If a saved response exists, return it immediately.
- [ ] Implement `decrementProductStock(client, productId, quantity)`:
  - Run the conditional `UPDATE products SET stock = stock - $1 WHERE id = $2 AND stock >= $1 RETURNING ...`.
  - If `0` rows returned, check whether the product exists (`SELECT id FROM products WHERE id = $1`) to distinguish `404 Not Found` vs `409 Out of Stock`.
- [ ] **Deadlock avoidance for multi-item orders:** Sort `items` deterministically by `productId` before locking/updating rows so concurrent multi-item orders always acquire row locks in the same order.
- [ ] Implement `insertOrder(client, totalCents, status)` and `insertOrderItems(client, orderId, items)`.
- [ ] Implement `saveIdempotencyResponse(client, key, statusCode, responseBody)`.
- [ ] Implement `findOrderById(id)` (joining or querying `orders` + `order_items`) and `updateOrderStatus(id, status)`.

### 3. Orders Service (`src/modules/orders/service.ts`)
- [ ] Implement `createOrder(input, idempotencyKey)`:
  - Compute canonical `requestHash` (e.g., SHA-256 of normalized request body).
  - Execute inside `withTransaction`:
    1. Check/claim `idempotencyKey`. If already completed, return saved response without modifying stock.
    2. Sort order items by `productId`.
    3. Decrement stock for each item and compute `totalCents` from DB `price_cents` (never trust client-supplied prices).
    4. Insert `orders` row (`status = 'pending'`) and `order_items` rows.
    5. Save `{ statusCode: 201, body }` into `idempotency_keys`.
    6. Commit and return.
- [ ] Implement `getOrderById(id)` throwing `404` if not found.

### 4. Orders Routes (`src/modules/orders/routes.ts`)
- [ ] Mount under `/v1/orders`:
  - `POST /v1/orders` -> validates body and `Idempotency-Key` header, returns `201 Created` (or replayed status/body on idempotent retry).
  - `GET /v1/orders/:id` -> returns `200 OK` with order + items.
  - `GET /v1/orders` -> optional paginated list endpoint.

---

## Verification & Daily Check

- [ ] **Integration tests (`tests/integration/orders.test.ts`):**
  - Single-item and multi-item order creation decrements stock accurately and computes `total_cents` from DB prices.
  - Insufficient stock returns `409 Conflict` and leaves stock unchanged (multi-item order rolls back earlier item decrements too).
  - Missing product returns `404 Not Found`.
- [ ] **Idempotency test:**
  - Send the exact same `POST /v1/orders` with the same `Idempotency-Key` 5 times sequentially and concurrently.
  - Assert only 1 order row exists in DB, stock is decremented once, and all responses match.
  - Send a different payload with the same `Idempotency-Key` -> assert `409 Conflict`.
- [ ] **50-way Concurrency test (critical milestone):**
  - Seed 1 product with `stock = 10`.
  - Fire 50 parallel `POST /v1/orders` requests (each with its own `Idempotency-Key` for `quantity = 1`) via `Promise.all`.
  - Assert **exactly 10** succeed (`201`), **40** return `409 Conflict`, `stock` in PostgreSQL is `0`, and `COUNT(*) FROM orders` is `10`.
- [ ] Document the `UPDATE ... WHERE stock >= $1` vs `SELECT ... FOR UPDATE` trade-off in your notes.
