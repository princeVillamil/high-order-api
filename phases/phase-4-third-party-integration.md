# Phase 4: Third-Party Payment Integration & Webhooks (Day 4)

**Goal:** Build a standalone mock payment provider in Docker, a typed payment client with timeouts and exponential backoff retries, and an HMAC-verified webhook endpoint so slow or failing third-party calls never hang or crash order requests.

**Estimated Time:** ~5 hours (3h building, 1h writing tests, 1h reviewing errors & notes)  
**Done When:** A slow or failing mock provider never hangs or crashes `POST /v1/orders`, retries follow backoff rules safely, and tampered webhook signatures are rejected.

---

## Prerequisites

- [Phase 3](./phase-3-orders-and-correctness.md) complete (transactional order creation and `orders.status` in place)

---

## Implementation Steps

### 1. Build Mock Payment Provider (`mock-payments/`)
- [ ] Create a lightweight Node/Express (or Fastify/HTTP) service in `mock-payments/`:
  - `POST /charges`: accepts `{ orderId, amountCents, idempotencyKey }` and supports simulated modes via header or query/env (e.g., `succeed`, `fail-500`, `slow-timeout`) so tests can trigger deterministic failures.
  - Optional async callback: after a short delay, sends a `POST` webhook to the API's `/v1/webhooks/payments` signed with `HMAC-SHA256` in a header like `X-Payment-Signature`.
  - `GET /health` returning `200 OK`.
- [ ] Add a `Dockerfile` for `mock-payments/` and wire it into `docker-compose.yml` on the shared network.
- [ ] Add `PAYMENT_PROVIDER_URL`, `PAYMENT_TIMEOUT_MS`, and `PAYMENT_WEBHOOK_SECRET` to `.env.example` and `src/config/env.ts`.

### 2. Typed Payment Client with Timeouts & Backoff (`src/modules/payments/providerClient.ts`)
- [ ] Define Zod schemas for provider request and response payloads (avoid `any` when parsing JSON from `fetch`).
- [ ] Implement HTTP calls using Node's built-in `fetch` + `AbortSignal.timeout(env.PAYMENT_TIMEOUT_MS)` so slow responses never hang indefinitely.
- [ ] Implement retry helper with exponential backoff + jitter (e.g., 3 retries: `200ms`, `400ms`, `800ms`) for transient failures (`5xx`, network errors, timeouts), while **not** retrying `4xx` client errors.
- [ ] Keep retry timing calculation pure and unit-testable (e.g., `calculateBackoffMs(attempt)`).
- [ ] *Roadmap note:* Notice that 3 retries (`200ms + 400ms + 800ms`) add up to `1.4s` in the worst case—this prepares for Phase 5 where payment calls move into the BullMQ queue instead of blocking `POST /v1/orders`.

### 3. Webhook Verification & Handler (`src/modules/payments/webhookHandler.ts`)
- [ ] Capture the raw request body buffer for the webhook route (`express.raw({ type: "application/json" })` or `verify` hook in `express.json`) before JSON parsing so HMAC verification uses the exact wire bytes.
- [ ] Compute `crypto.createHmac("sha256", env.PAYMENT_WEBHOOK_SECRET).update(rawBody).digest("hex")` and compare using `crypto.timingSafeEqual` (checking buffer lengths first) to prevent timing attacks.
- [ ] Reject missing or invalid signatures with `401 Unauthorized` (or `403`).
- [ ] Validate webhook payload with Zod (`eventId`, `orderId`, `status: 'succeeded' | 'failed'`).
- [ ] Make webhook handling idempotent: record processed `eventId` (or use conditional status transitions like `WHERE id = $1 AND status = 'pending'`) so duplicate webhooks do not corrupt order state or re-restock items twice.
- [ ] If payment failed/cancelled, restore product stock atomically inside a transaction when transitioning order status to `'failed'`.
- [ ] Mount `POST /v1/webhooks/payments` in `src/http/app.ts` (note: exclude webhook route from API-key middleware if it uses HMAC auth instead).

### 4. Wire Payment Initiation
- [ ] Decide interim flow before Phase 5 queue is added: either trigger the payment client after order commit with strict timeout/error handling (marking order `'payment_pending'` or `'failed'` without crashing the server), or emit an internal hook ready to enqueue in Phase 5.

---

## Verification & Daily Check

- [ ] **Unit tests:**
  - Backoff delay calculation and retry predicate (`500`/timeout retries, `400` does not retry).
  - HMAC signature verification helper (valid, tampered body, tampered signature, missing header).
- [ ] **Provider failure tests (`tests/integration/payments.test.ts`):**
  - Mock provider configured to delay past `PAYMENT_TIMEOUT_MS` -> client aborts cleanly without hanging or crashing the API process.
  - Mock provider returns `500` -> retries up to max attempts and handles failure gracefully.
- [ ] **Webhook tests:**
  - Valid HMAC signature updates order status (`pending` -> `paid`, or `failed` + stock restored).
  - Tampered body or wrong signature returns `401` and leaves DB untouched.
  - Duplicate valid webhook delivery is a safe no-op.
- [ ] **Scope fallback note (per roadmap):** If running behind schedule, keep the retry policy simple—do not skip webhook signature checks or Phase 3 concurrency tests.
