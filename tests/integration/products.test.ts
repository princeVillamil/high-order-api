import { execFileSync } from "node:child_process";
import request from "supertest";
import { pino } from "pino";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { pool } from "../../src/db/pool.js";
import { createApp } from "../../src/http/app.js";

const API_KEY = process.env.API_KEY ?? "test-api-key";
const MISSING_UUID = "00000000-0000-4000-8000-000000000000";

const app = createApp(pino({ level: "silent" }));

function authHeaders() {
  return { "X-API-Key": API_KEY };
}

describe("Products API integration", () => {
  beforeAll(() => {
    // Run real migrations against the test DB using the exact same
    // CLI as prod/local.
    execFileSync(
      process.execPath,
      [
        "node_modules/node-pg-migrate/bin/node-pg-migrate.js",
        "up",
        "-m",
        "src/db/migrations",
      ],
      {
        stdio: "inherit",
        env: process.env,
      },
    );
  });

  beforeEach(async () => {
    await pool.query(
      "TRUNCATE TABLE order_items, orders, products, idempotency_keys RESTART IDENTITY CASCADE",
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it("rejects requests without a valid API key with 401", async () => {
    const res = await request(app).get("/v1/products");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
    expect(typeof res.body.error.requestId).toBe("string");
  });

  it("creates a product and persists it (201 Created)", async () => {
    const res = await request(app)
      .post("/v1/products")
      .set(authHeaders())
      .send({
        sku: "LAPTOP-01",
        name: "Laptop",
        priceCents: 129900,
        stock: 5,
      });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      sku: "LAPTOP-01",
      name: "Laptop",
      priceCents: 129900,
      stock: 5,
    });

    expect(typeof res.body.id).toBe("string");
    expect(typeof res.body.createdAt).toBe("string");
  });

  it("lists products with limit and offset pagination", async () => {
    for (let i = 1; i <= 3; i++) {
      await request(app)
        .post("/v1/products")
        .set(authHeaders())
        .send({
          sku: `SKU-${i}`,
          name: `Item ${i}`,
          priceCents: i * 100,
          stock: i,
        });
    }

    const res = await request(app)
      .get("/v1/products?limit=2&offset=0")
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.limit).toBe(2);
    expect(res.body.offset).toBe(0);
    expect(res.body.data).toHaveLength(2);
  });

  it("gets a single product by id (200 OK)", async () => {
    const created = await request(app)
      .post("/v1/products")
      .set(authHeaders())
      .send({
        sku: "GET-01",
        name: "Desk",
        priceCents: 25000,
        stock: 3,
      });

    const res = await request(app)
      .get(`/v1/products/${created.body.id}`)
      .set(authHeaders());

    expect(res.status).toBe(200);
    expect(res.body.sku).toBe("GET-01");
  });

  it("updates a product (200 OK)", async () => {
    const created = await request(app)
      .post("/v1/products")
      .set(authHeaders())
      .send({
        sku: "UPD-01",
        name: "Old Name",
        priceCents: 1000,
        stock: 10,
      });

    const res = await request(app)
      .patch(`/v1/products/${created.body.id}`)
      .set(authHeaders())
      .send({
        name: "New Name",
        priceCents: 1500,
      });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("New Name");
    expect(res.body.priceCents).toBe(1500);
    expect(res.body.stock).toBe(10);
  });

  it("deletes a product (204 No Content) and returns 404 afterward", async () => {
    const created = await request(app)
      .post("/v1/products")
      .set(authHeaders())
      .send({
        sku: "DEL-01",
        name: "Temp",
        priceCents: 500,
        stock: 1,
      });

    const delRes = await request(app)
      .delete(`/v1/products/${created.body.id}`)
      .set(authHeaders());

    expect(delRes.status).toBe(204);
    expect(delRes.text).toBe("");

    const getRes = await request(app)
      .get(`/v1/products/${created.body.id}`)
      .set(authHeaders());

    expect(getRes.status).toBe(404);
    expect(getRes.body.error.code).toBe("NOT_FOUND");
  });

  it("returns 400 with unified error format and requestId for negative price/stock", async () => {
    const res = await request(app)
      .post("/v1/products")
      .set(authHeaders())
      .set("X-Request-Id", "bad-payload-1")
      .send({
        sku: "BAD-01",
        name: "Bad",
        priceCents: -50,
        stock: -2,
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.requestId).toBe("bad-payload-1");
    expect(res.body.error.details.length).toBeGreaterThanOrEqual(2);
  });

  it("returns 409 Conflict for duplicate sku", async () => {
    const payload = {
      sku: "DUP-01",
      name: "First",
      priceCents: 999,
      stock: 5,
    };

    const first = await request(app)
      .post("/v1/products")
      .set(authHeaders())
      .send(payload);

    expect(first.status).toBe(201);

    const second = await request(app)
      .post("/v1/products")
      .set(authHeaders())
      .send({
        ...payload,
        name: "Second",
      });

    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("CONFLICT");
  });

  it("returns 404 Not Found for missing product UUID", async () => {
    const res = await request(app)
      .get(`/v1/products/${MISSING_UUID}`)
      .set(authHeaders());

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("returns 400 for malformed UUID on :id", async () => {
    const res = await request(app)
      .get("/v1/products/not-a-uuid")
      .set(authHeaders());

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details[0].field).toBe("params.id");
  });
});