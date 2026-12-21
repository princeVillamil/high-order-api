import { pool } from "../../db/pool.js"
import { ConflictError } from "../../http/errors.js"
import type { CreateProductInput, UpdateProductInput } from "./schemas.js"

/**
 * Matches the PostgreSQL `products` table columns exactly
 (snake_case).
*/
export interface ProductRow{
    id: string;
    sku: string;
    name: string;
    stock: number;
    price_cents: number;
    created_at: Date;
    updated_at: Date
}

function getPgErrorCode(err: unknown): string | undefined{
    if(typeof err === "object" && err !== null && "code" in err){
        return typeof err.code === "string" ? err.code : undefined
    }
    return undefined
}

export async function createProduct(
    input: CreateProductInput
): Promise<ProductRow>{
    try{
        const result = await pool.query<ProductRow>(
            `INSERT INTO products (sku, name, price_cents, stock)
            VALUES ($1, $2, $3, $4)
            RETURNING id, sku, name, price_cents, stock, created_at, updated_at`,
            [input.sku, input.name, input.priceCents, input.stock]
        )
        const row = result.rows[0]
        if(!row){
            throw new Error("INSERT INTO products returned no row")
        }
        return row
    }catch(err: unknown){
        if(getPgErrorCode(err) === "23505"){
            throw new ConflictError(`Product with sku '${input.sku}' already exists`)
        }
        throw err
    }
}

export async function findProductById(id: string): Promise<ProductRow | null>{
    const result = await pool.query<ProductRow>(
        `SELECT sku, name, price_cents, stock, created_at, updated_at 
        FROM products
        WHERE id = $1`,
        [id]
    )
    return result.rows[0] ?? null
}

export async function findAllProduct(
    limit: number,
    offset: number
): Promise<ProductRow[]>{
    const result = await pool.query<ProductRow>(
        `SELECT sku, name, price_cents, stock, created_at, updated_at
        FROM products
        ORDER BY created_at DESC, id DESC
        LIMIT $1 OFFSET $2`,
        [limit, offset]
    )
    return result.rows
}

export async function updateProduct(
    id: string,
    input: UpdateProductInput
): Promise<ProductRow | null>{
    const setClauses: string[] = []
    const values: unknown[] = []

    if(input.sku !== undefined){
        values.push(input.sku)
        setClauses.push(`sku = $${values.length}`)
    }
    if(input.name !== undefined){
        values.push(input.name)
        setClauses.push(`name = $${values.length}`)
    }
    if(input.priceCents !== undefined){
        values.push(input.priceCents)
        setClauses.push(`price_cents = $${values.length}`)
    }
    if(input.stock !== undefined){
        values.push(input.stock)
        setClauses.push(`stock = $${values.length}`)
    }
    if(setClauses.length === 0){
        return findProductById(id)
    }

    setClauses.push("updated_at = now()")
    values.push(id)
    const idPlaceholder = `$${values.length}`

    try{
        const result = await pool.query<ProductRow>(
            `UPDATE products
            SET ${setClauses.join(", ")}
            WHERE id = ${idPlaceholder}
            RETURNING id, sku, name, price_cents, stock, created_at, 
            updated_at`, 
            values
        )
        return result.rows[0] ?? null
    }catch (err: unknown){
        if(getPgErrorCode(err) === "23505"){
            throw new ConflictError(`Product with sku '${input.sku ?? ""}' already exists`)
        }
        throw err
    }
}

export async function deleteProduct(id: string): Promise<boolean>{
    try{
        const result = await pool.query(`DELETE FROM products WHERE 
        id = $1`, [id])
        return (result.rowCount ?? 0) > 0
    }catch(err: unknown){
        if(getPgErrorCode(err) === "23503"){
            throw new ConflictError(
                "Cannot delete product referenced by existing orders"
            )
        }
        throw err
    }
}