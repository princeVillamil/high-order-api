import { z } from "zod"

export const createProductSchema = z.object({
    sku: z.string().trim().min(1, "sku is required").max(64),
    name: z.string().trim().min(1, "name is required").max(255),
    priceCents: z.number().int().min(0, "priceCents must be >= 0"),
    stock: z.number().int().min(0, "stock must be >= 0")
})

export const updateProductSchema = z.object({
    sku: z.string().trim().min(1).max(64).optional(),
    name: z.string().trim().min(1).max(255).optional(),
    priceCents: z.number().int().min(0).optional(),
    stock: z.number().int().min(0).optional()
}).refine((data)=> Object.values(data).some((value)=> value !== undefined), {
    message: "At least one field must be provided for update"
})

export const productIdParamSchema = z.object({
    id: z.uuid("Product id must be a valid UUID")
})

export const listProductsQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).default(0)
})

export type CreateProductInput = z.infer<typeof createProductSchema>
export type UpdateProductInput = z.infer<typeof updateProductSchema>
export type ProductIdParam = z.infer<typeof productIdParamSchema>
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>