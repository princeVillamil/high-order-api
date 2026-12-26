import { execFileSync } from "node:child_process";
import type { Server } from "node:http";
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
let server: Server;

function authHeaders(idempotencyKey?: string): Record<string, string> {
    if (idempotencyKey !== undefined) {
        return {
            "X-API-Key": API_KEY,
            "Idempotency-Key": idempotencyKey,
        };
    }

    return { "X-API-Key": API_KEY };
}

async function seedProduct(input: {
    sku: string;
    name: string;
    priceCents: number;
    stock: number;
}): Promise<{ id: string; priceCents: number; stock: number }> {
    const res = await request(server)
        .post("/v1/products")
        .set(authHeaders())
        .send(input);

    expect(res.status).toBe(201);
    return res.body;
}

async function getProductStock(productId: string): Promise<number> {
    const result = await pool.query<{ stock: number }>(
        "SELECT stock FROM products WHERE id = $1",
        [productId]
    );

    const row = result.rows[0];

    if (!row) {
        throw new Error(`Product ${productId} missing in test DB`);
    }

    return row.stock;
}

async function getTableCount(
    table: "orders" | "order_items" | "idempotency_keys"
): Promise<number> {
    const result = await pool.query<{ count: string }>(
        `SELECT COUNT(*) AS count FROM ${table}`
    );

    return Number(result.rows[0]?.count ?? 0);
}

describe("Orders API integration", () => {
    beforeAll(async () => {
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
            }
        );

        await new Promise<void>((resolve) => {
            server = app.listen(0, ()=>{
                resolve()
            });
        });
    });

    beforeEach(async () => {
        await pool.query(
            "TRUNCATE TABLE order_items, orders, products, idempotency_keys RESTART IDENTITY CASCADE"
        );
    });

    afterAll(async () => {
        await new Promise<void>((resolve, reject) => {
            server.close((err) => {
                if (err) reject(err);
                else resolve();
            });
        });

        await pool.end();
    });

    it("rejects missing Idempotency-Key with 400", async () => {
        const product = await seedProduct({
            sku: "KEY-01",
            name: "Notebook",
            priceCents: 500,
            stock: 10,
        });

        const res = await request(server)
            .post("/v1/orders")
            .set(authHeaders())
            .send({
                items: [{ productId: product.id, quantity: 1 }],
            });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
        expect(res.body.error.details[0].field).toBe(
            "headers.Idempotency-Key"
        );
    });

    it("creates a single-item order, decrements stock, and computes totalCents from DB price", async () => {
        const product = await seedProduct({
            sku: "SINGLE-01",
            name: "Keyboard",
            priceCents: 4500,
            stock: 10,
        });

        const res = await request(server)
            .post("/v1/orders")
            .set(authHeaders("single-order-key-1"))
            .send({
                items: [
                    {
                        productId: product.id,
                        quantity: 3,
                        unitPriceCents: 1,
                    },
                ],
            });

        expect(res.status).toBe(201);
        expect(res.body.status).toBe("pending");
        expect(res.body.totalCents).toBe(13500);
        expect(res.body.items).toHaveLength(1);

        expect(res.body.items[0]).toMatchObject({
            productId: product.id,
            quantity: 3,
            unitPriceCents: 4500,
        });

        expect(await getProductStock(product.id)).toBe(7);

        const getRes = await request(server)
            .get(`/v1/orders/${res.body.id}`)
            .set(authHeaders());

        expect(getRes.status).toBe(200);
        expect(getRes.body).toEqual(res.body);
    });

    it("creates a multi-item order and decrements stock for every item", async () => {
        const a = await seedProduct({
            sku: "MULTI-A",
            name: "Mouse",
            priceCents: 2000,
            stock: 8,
        });

        const b = await seedProduct({
            sku: "MULTI-B",
            name: "Monitor",
            priceCents: 30000,
            stock: 4,
        });

        const res = await request(server)
            .post("/v1/orders")
            .set(authHeaders("multi-order-key-1"))
            .send({
                items: [
                    { productId: a.id, quantity: 2 },
                    { productId: b.id, quantity: 1 },
                ],
            });

        expect(res.status).toBe(201);
        expect(res.body.totalCents).toBe(34000);
        expect(res.body.items).toHaveLength(2);
        expect(await getProductStock(a.id)).toBe(6);
        expect(await getProductStock(b.id)).toBe(3);
    });

    it("returns 409 on insufficient stock and rolls back earlier item decrements in a multi-item order", async () => {
        const p1 = await seedProduct({
            sku: "ROLL-1",
            name: "Item 1",
            priceCents: 1000,
            stock: 5,
        });

        const p2 = await seedProduct({
            sku: "ROLL-2",
            name: "Item 2",
            priceCents: 1000,
            stock: 5,
        });

        // Sort so the first locked product definitely succeeds before
        // the second fails.
        const [first, second] = [p1, p2].sort((a, b) =>
            a.id < b.id ? -1 : a.id > b.id ? 1 : 0
        );

        if (!first || !second) {
            throw new Error("Expected two seeded products");
        }

        await pool.query(
            "UPDATE products SET stock = 1 WHERE id = $1",
            [second.id]
        );

        const res = await request(server)
            .post("/v1/orders")
            .set(authHeaders("rollback-key-1"))
            .send({
                items: [
                    { productId: first.id, quantity: 2 },
                    { productId: second.id, quantity: 2 },
                ],
            });

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe("CONFLICT");
        expect(await getProductStock(first.id)).toBe(5);
        expect(await getProductStock(second.id)).toBe(1);
        expect(await getTableCount("orders")).toBe(0);
        expect(await getTableCount("idempotency_keys")).toBe(0);
    });

    it("returns 404 when a product does not exist", async () => {
        const res = await request(server)
            .post("/v1/orders")
            .set(authHeaders("missing-product-key-1"))
            .send({
                items: [{ productId: MISSING_UUID, quantity: 1 }],
            });

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe("NOT_FOUND");
        expect(await getTableCount("orders")).toBe(0);
    });

    it("replays identical response for 5 sequential retries with same Idempotency-Key", async () => {
        const product = await seedProduct({
            sku: "IDEM-SEQ",
            name: "Charger",
            priceCents: 1500,
            stock: 10,
        });

        const payload = {
            items: [{ productId: product.id, quantity: 2 }],
        };

        const responses = [];

        for (let i = 0; i < 5; i++) {
            const res = await request(server)
                .post("/v1/orders")
                .set(authHeaders("seq-idem-key"))
                .send(payload);

            responses.push(res);
        }

        const first = responses[0];

        if (!first) {
            throw new Error("Expected at least one response");
        }

        expect(first.status).toBe(201);
        expect(first.headers["idempotent-replayed"]).toBeUndefined();

        for (let i = 1; i < responses.length; i++) {
            const res = responses[i];

            expect(res?.status).toBe(201);
            expect(res?.headers["idempotent-replayed"]).toBe("true");
            expect(res?.body).toEqual(first.body);
        }

        expect(await getTableCount("orders")).toBe(1);
        expect(await getProductStock(product.id)).toBe(8);
    });

    it("creates only 1 order for 5 concurrent requests with same Idempotency-Key", async () => {
        const product = await seedProduct({
            sku: "IDEM-CONC",
            name: "Cable",
            priceCents: 900,
            stock: 10,
        });

        const payload = {
            items: [{ productId: product.id, quantity: 2 }],
        };

        const responses = await Promise.all(
            Array.from({ length: 5 }, () =>
                request(server)
                    .post("/v1/orders")
                    .set(authHeaders("conc-idem-key"))
                    .send(payload)
            )
        );

        const first = responses[0];

        if (!first) {
            throw new Error("Expected at least one response");
        }

        for (const res of responses) {
            expect(res.status).toBe(201);
            expect(res.body).toEqual(first.body);
        }

        const replayedCount = responses.filter(
            (r) => r.headers["idempotent-replayed"] === "true"
        ).length;

        expect(replayedCount).toBe(4);
        expect(await getTableCount("orders")).toBe(1);
        expect(await getProductStock(product.id)).toBe(8);
    });

    it("returns 409 when reusing an Idempotency-Key with a different payload", async () => {
        const product = await seedProduct({
            sku: "IDEM-DIFF",
            name: "Stand",
            priceCents: 2500,
            stock: 10,
        });

        const first = await request(server)
            .post("/v1/orders")
            .set(authHeaders("diff-payload-key"))
            .send({
                items: [{ productId: product.id, quantity: 1 }],
            });

        expect(first.status).toBe(201);

        const second = await request(server)
            .post("/v1/orders")
            .set(authHeaders("diff-payload-key"))
            .send({
                items: [{ productId: product.id, quantity: 2 }],
            });

        expect(second.status).toBe(409);
        expect(second.body.error.code).toBe("CONFLICT");
        expect(await getTableCount("orders")).toBe(1);
        expect(await getProductStock(product.id)).toBe(9);
    });

    it("handles 50 concurrent orders for 10 stock with zero overselling", async () => {
        const product = await seedProduct({
            sku: "HOT-ITEM",
            name: "Limited Sneaker",
            priceCents: 19900,
            stock: 10,
        });

        const responses = await Promise.all(
            Array.from({ length: 50 }, (_, index) =>
                request(server)
                    .post("/v1/orders")
                    .set(authHeaders(`concurrency-key-${index}`))
                    .send({
                        items: [{ productId: product.id, quantity: 1 }],
                    })
            )
        );

        const created = responses.filter((r) => r.status === 201);
        const conflicts = responses.filter((r) => r.status === 409);

        expect(created).toHaveLength(10);
        expect(conflicts).toHaveLength(40);
        expect(await getProductStock(product.id)).toBe(0);
        expect(await getTableCount("orders")).toBe(10);
        expect(await getTableCount("order_items")).toBe(10);
        expect(await getTableCount("idempotency_keys")).toBe(10);
    });
});