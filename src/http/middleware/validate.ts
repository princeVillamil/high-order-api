import type { Response, Request, NextFunction } from "express";
import type { z } from "zod";
import { ValidationError, type ErrorDetail } from "../errors.js";

export interface RequestSchema{
    body?: z.ZodType,
    params?: z.ZodType,
    query?: z.ZodType
}

function formatIssues(
    target: "body" | "params" | "query",
    issues: z.core.$ZodIssue[]
): ErrorDetail[]{
    return issues.map((issue)=>({
        field: issue.path.length > 0 ? `${target}.${issue.path.join(".")}` : target,
        message: issue.message,
    }))
}

export function validate(schemas: RequestSchema){
    return (req: Request, res: Response, next: NextFunction): void=>{
        const details: ErrorDetail[] = []

        if(schemas.body){
            const result = schemas.body.safeParse(req.body)
            if(!result.success){
                details.push(...formatIssues("body", result.error.issues))
            } else{
                req.body = result.data
            }
        }

        if(schemas.params){
            const result = schemas.params.safeParse(req.params)
            if(!result.success){
                details.push(...formatIssues("params", result.error.issues))
            }else{
                res.locals.params = result.data
            }
        }

        if (schemas.query){
            const result = schemas.query.safeParse(req.query)
            if(!result.success){
                details.push(...formatIssues("query", result.error.issues))
            }else{
                res.locals.query = result.data
            }
        }

        if(details.length > 0){
            next(new ValidationError("Request validation failed", details))
            return
        }
        next()
    }
}