import { pool } from "./pool.js";
import type pg from "pg";

export async function withTransaction<T>(fn: (client: pg.PoolClient)=> Promise<T>): Promise<T>{
    const client = await pool.connect()
    let rollbackFailed = false

    try{
        await client.query('BEGIN')
        const result = await fn(client)
        await client.query('COMMIT')
        return result
    }catch(err: unknown){
        try{
            await client.query('ROLLBACK')
        }catch{
            rollbackFailed = true
        }
        throw err
    } finally{
        client.release(rollbackFailed)
    }
}