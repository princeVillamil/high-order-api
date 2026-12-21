import { randomUUID } from "node:crypto";
import { type NextFunction, type Request, type Response } from "express";

declare global{
    // eslint-disable-next-line @typescript-eslint/no-namespace
    namespace Express{
        interface Request {
            requestId: string
        }
    }
}

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export function requestIdMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
): void{
    const incoming = req.header('x-request-id')
    const requestId = incoming && REQUEST_ID_PATTERN.test(incoming) 
    ? incoming : randomUUID();

    req.requestId = requestId
    res.setHeader("X-Request-Id", requestId)
    next()
}