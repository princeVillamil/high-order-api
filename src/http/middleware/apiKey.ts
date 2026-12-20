import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../../config/env.js";
import { UnauthorizedError } from "../errors.js";

function keyMatch(provided: string, expected: string): boolean{
    const providedBuf = Buffer.from(provided, "utf8")
    const expectedBuf = Buffer.from(expected, "utf8")

    if(providedBuf.length !== expectedBuf.length){
        return false
    }
    return timingSafeEqual(providedBuf, expectedBuf);
}
//Protects routes by validating the `X-API-Key` header in constant time.
export function createApiKeyMiddleware(expectedKey: string = env.API_KEY){
    return (req: Request, _res: Response, next: NextFunction): void=>{
        const providedKey = req.header("x-api-key")
        if(!providedKey || !keyMatch(providedKey, expectedKey)){
            next(new UnauthorizedError("Missing or invalid API key"))
            return
        }
        next()
    }
}