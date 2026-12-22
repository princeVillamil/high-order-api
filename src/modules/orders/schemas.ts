import { z } from "zod"

export const ORDER_STATUSES = [
    "pending",
    "payment_pending",
    "paid",
    "failed",
    "cancelled",
] as const;

export const orderStatusSchema = z.enum(ORDER_STATUSES)

export const orderItemInputSchema = z.object({
    productId: z.uuid("productId must be a valid UUID"),
    quantity: z.number()
    .int("quantity must be an integer")
    .positive("quantity must be greater than 0")
    .max(1000, "quantity must be at most 1000")
})

export const createOrderSchema = z.object({
    items: z.array(orderItemInputSchema)
    .min(1, "Order must contain at least one item")
    .max(50, "Order can not contain more than 50 line items")
}).superRefine((data,ctx)=>{
    const seen = new Set<string>()

    data.items.forEach((item, index)=>{
        if(seen.has(item.productId)){
            ctx.addIssue({
                code: "custom",
                path: ["items", index, "productId"],
                message: `Duplicate productId '${item.productId}' in order items`
            })
            return
        }
        seen.add(item.productId)
    })
})

export const orderIdParamSchema = z.object({
    id: z.uuid("Order id must be a valid UUID")
})

export const idempotencyHeaderSchema = z.string()
    .trim()
    .min(1, "Idempotency-Key header is required")
    .max(128, "Idempotency-Key header must be at most 128 characters")

export type OrderStatus = z.infer<typeof orderStatusSchema>
export type OrderItemInput = z.infer<typeof orderItemInputSchema>
export type CreateOrderInput = z.infer<typeof createOrderSchema>
export type OrderIdParam = z.infer<typeof orderIdParamSchema>
export type IdempotencyKey = z.infer<typeof idempotencyHeaderSchema>