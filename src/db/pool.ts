import pg from "pg";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

const { Pool } = pg

export const pool: pg.Pool = new Pool({
    connectionString: env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000
})


// Prevent an unhandled error on an idle client (e.g., DB restart) from crashing Node.
pool.on('error', (err: Error)=>{
    logger.error({err}, "Unexpected PostgreSQL pool error on idle client.")
})

/**
 * Verifies database connectivity using a lightweight `SELECT 1` probe.
 */
export async function checkDatabaseHealth(): Promise<boolean>{
    try{
        await pool.query('SELECT 1');
        return true
    }catch(err: unknown){
        logger.error({err})
        return false
    }
}
