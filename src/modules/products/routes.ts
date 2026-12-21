import { Router, type Request, type Response } from "express";
import { validate } from "../../http/middleware/validate.js";
import * as productsService from "./service.js";
import {
    createProductSchema,
    listProductsQuerySchema,
    productIdParamSchema,
    updateProductSchema,
    type CreateProductInput,
    type ListProductsQuery,
    type ProductIdParam,
    type UpdateProductInput,
} from "./schemas.js";

export function createProductsRouter(): Router {
    const router = Router();

    router.post(
    "/",
    validate({ body: createProductSchema }),
    async (req: Request, res: Response): Promise<void> => {
        const input = req.body as CreateProductInput;
        const product = await productsService.createProduct(input);
        res.status(201).json(product);
    },
    );

    router.get(
    "/",
    validate({ query: listProductsQuerySchema }),
    async (_req: Request, res: Response): Promise<void> => {
        const query = res.locals.query as ListProductsQuery;
        const products = await productsService.listProducts(query);
        res.status(200).json({ data: products, limit: query.limit,
        offset: query.offset });
    },
    );

    router.get(
    "/:id",
    validate({ params: productIdParamSchema }),
    async (_req: Request, res: Response): Promise<void> => {
        const { id } = res.locals.params as ProductIdParam;
        const product = await productsService.getProductById(id);
        res.status(200).json(product);
    },
    );

    router.patch(
    "/:id",
    validate({ params: productIdParamSchema, body:
    updateProductSchema }),
    async (req: Request, res: Response): Promise<void> => {
        const { id } = res.locals.params as ProductIdParam;
        const input = req.body as UpdateProductInput;
        const product = await productsService.updateProduct(id, input);
        res.status(200).json(product);
    },
    );

    router.delete(
    "/:id",
    validate({ params: productIdParamSchema }),
    async (_req: Request, res: Response): Promise<void> => {
        const { id } = res.locals.params as ProductIdParam;
        await productsService.deleteProduct(id);
        res.status(204).send();
    },
    );

    return router;
}