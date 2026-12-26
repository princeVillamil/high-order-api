import { Router, type Request, type Response } from "express";
import { ValidationError } from "../../http/errors.js";
import { validate } from "../../http/middleware/validate.js";
import * as ordersService from "./service.js"
import {
    createOrderSchema,
    idempotencyHeaderSchema,
    orderIdParamSchema,
    type CreateOrderInput,
    type OrderIdParam,
} from "./schemas.js";

function parseIdempotencyKey(req: Request): string{
    const rawHeader = req.header("Idempotency-Key")
    const result = idempotencyHeaderSchema.safeParse(rawHeader ?? "")

    if(!result.success){
        const details = result.error.issues.map((issue) =>({
            field: "headers.Idempotency-Key",
            message: issue.message
        }))
        throw new ValidationError("Request validation failed", details)
    }
    return result.data
}

export function createOrdersRouter(): Router{
    const router = Router()
    router.post(
        "/",
        validate({body: createOrderSchema}),
        async (req: Request, res: Response): Promise<void>=>{
            const idempotencyKey = parseIdempotencyKey(req);
            const input = req.body as CreateOrderInput;
            const result = await ordersService.createOrder(input,
            idempotencyKey);
            if(result.replayed){
                res.setHeader("Idempotent-Replayed", "true")
            }
            res.status(result.statusCode).json(result.body)
        }   
    )
    router.get(
        "/:id",
        validate({params: orderIdParamSchema}),
        async (_req: Request, res: Response): Promise<void>=>{
            const { id } = res.locals.params as OrderIdParam
            const order = await ordersService.getOrderById(id)
            res.status(200).json(order)
        }
    )
    return router
}