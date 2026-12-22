import { pool } from "../../db/pool.js"; 
import type pg from "pg";
import { ConflictError, NotFoundError } from "../../http/errors.js";
import type { OrderItemInput, OrderStatus } from "./schemas.js";
import type { UUID } from "node:crypto";


// CREATE TABLE orders (
//     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
//     status TEXT NOT NULL CHECK (status IN ('pending', 'payment_pending', 'paid', 'failed', 'cancelled')),
//     total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
//     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
//     updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
// );
// CREATE TABLE order_items (
//     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
//     order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
//     product_id UUID NOT NULL REFERENCES products(id),
//     quantity INTEGER NOT NULL CHECK (quantity > 0),
//     unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0)
// );

// CREATE TABLE idempotency_keys (
//     key TEXT PRIMARY KEY,
//     request_hash TEXT NOT NULL,
//     status_code INTEGER,
//     response_body JSONB,
//     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
// );

export interface OrderRow{
    id: string;
    status: OrderStatus;
    total_cents: number;
    created_at: Date;
    updated_at: Date
}

export interface OrderItemRow{
    id: string;
    order_id: string;
    product_id: string;
    quantity: number;
    unit_price_cents: number
}

export interface IdempotencyKeyRow{
    key: string;
    request_hash: string;
    status_code: number | null;
    response_body: unknown;
    created_at: Date
}

export interface DecrementedProductRow{
    id: string;
    price_cents: number;
    stock: number;
}

export interface OrderWithItems{
    order: OrderRow;
    items: OrderItemRow[]
}

export interface NewOrderItem{
    productId: string;
    quantity: number;
    unitPriceCents: number
}

export type ClaimIdempotencyResult = 
    {state: "claimed"}
    | {state: "replayed"; statusCode: number; responseBody: unknown}

export function sortOrderItemsByProductId(
    items: readonly OrderItemInput[]
): OrderItemInput[]{
    return [...items].sort((a, b)=>{
        if(a.productId < b.productId) return -1;
        if(a.productId > b.productId) return 1;
        return 0
    })
}

export async function claimIdempotencyKey(
    client: pg.PoolClient,
    key: string,
    requestHash: string,
): Promise<ClaimIdempotencyResult>{
    const inserted = await client.query<IdempotencyKeyRow>(
        `INSERT INTO idempotency_keys (key, request_hash)
        VALUES ($1, $2)
        ON CONFLICT (key) DO NOTHING
        RETURNING key, request_hash, status_code, response_body, created_at`,
    [key, requestHash])
    if(inserted.rows[0]){
        return {state: "claimed"}
    }

    const existing = await client.query<IdempotencyKeyRow>(
        `SELECT key, request_hash, status_code, response_body, created_at
        FROM idempotency_keys
        WHERE key = $1`,
        [key])

    if(!existing.rows[0]){
        throw new ConflictError("Idempotency key state could not be verified")
    }
    if(existing.rows[0].request_hash !== requestHash){
        throw new ConflictError("Idempotency-Key was already used with a different request payload")
    }
    if(existing.rows[0].status_code === null || existing.rows[0].response_body === null){
        throw new ConflictError(
            "A request with this Idempotency-Key is already in progress"
        )
    }

    return {
        state: "replayed",
        statusCode: existing.rows[0].status_code,
        responseBody: existing.rows[0].response_body
    }
}

// Atomically decrements stock only if enough unit remain
export async function decrementProductStock(
    client: pg.PoolClient,
    productId: string,
    quantity: number
): Promise<DecrementedProductRow>{
    const updated = await client.query<DecrementedProductRow>(
        `UPDATE products
        SET stock = stock -1, updated_at = now()
        WHERE id = $2 AND stock >= $1
        RETURNING id, price_cents, stock
        `, [quantity, productId])

    if(updated.rows[0]){
        return updated.rows[0]
    }

    const exists = await client.query<{id: string}>(`
        SELECT id FROM products
        WHERE id = $1`, [productId])
    
    if(!exists.rows[0]){
        throw new NotFoundError(`Product '${productId}' not found`)
    }
    throw new ConflictError("Insufficient stock for product")
}

export async function insertOrder(
    client: pg.PoolClient,
    totalCents: number,
    status: OrderStatus = "pending"
): Promise<OrderRow>{
    const result = await client.query<OrderRow>(`
        INSERT INTO orders (status, total_cents)
        VALUES($1, $2)
        RETURNING id, status, total_cents, created_at, updated_at`,
    [status, totalCents])

    if(!result.rows[0]){
        throw new Error("INSERT INTO orders returned no row")
    }
    return result.rows[0]
}

export async function inertOrderItems(
    client: pg.PoolClient,
    orderId: string,
    items: readonly NewOrderItem[]
): Promise<OrderItemRow[]>{
    if(items.length == 0){
        return []
    }
    const valuePlaceholder: string[] = []
    const values: unknown[] = []
    for(const item of items){
        const base = values.length
        values.push(orderId, item.productId, item.quantity, item.unitPriceCents)
        valuePlaceholder.push(
            `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4})`)

    }
    const result = await client.query<OrderItemRow>(
        `INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents)
        VALUES ${valuePlaceholder.join(", ")}
        RETURNING id, order_id, product_id, quantity, unit_price_cents`, values
    )
    return result.rows
}

export async function saveIdempotencyResponse(
    client: pg.PoolClient,
    key: string,
    statusCode: string,
    responseBody: unknown
): Promise<void>{
    await client.query(
        `UPDATE idempotency_keys
        SET status_code = $1, response_body = $2::jsonb
        WHERE key = $3`,
        [statusCode, JSON.stringify(responseBody), key]
    )
    
}
export async function findOrderById(
    id:string
): Promise<OrderWithItems | null>{
    const orderResult = await pool.query<OrderRow>(
        `SELECT id, status, total_cents, created_at, updated_at
        FROM orders
        WHERE id = $1`,
        [id]
    )
    const order = orderResult.rows[0]
    if(!order){
        return null
    }
    const itemsResult = await pool.query<OrderItemRow>(
        `SELECT id, order_id, product_id, quantity, unit_price_cents
        FROM order_items
        WHERE order_id = $1`,
        [id]
    )
    return {order, items: itemsResult.rows}
}

export async function updateOrderStatus(
    id: string,
    status: OrderStatus,
    client?: pg.PoolClient
): Promise<OrderRow | null>{
    const db: pg.Pool | pg.PoolClient = client ?? pool
    const result = await db.query<OrderRow>(`
        UPDATE orders
        SET status = $1, updated_at = now()
        WHERE id = $2
        RETURNING id, status, total_cents, created_at, updated_at`,
        [status,id])
    return result.rows[0] ?? null
        
}