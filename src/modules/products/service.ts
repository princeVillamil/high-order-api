import { NotFoundError } from "../../http/errors.js";
import * as productsRepo from "./repository.js"
import type { 
    CreateProductInput, 
    ListProductsQuery, 
    UpdateProductInput 
} from "./schemas.js";

export interface Product {
    id: string;
    sku: string;
    name: string;
    priceCents: number;
    stock: number;
    createdAt: string;
    updatedAt: string;  
}

function toProduct(row: productsRepo.ProductRow): Product{
    return {
        id: row.id,
        sku: row.sku,
        name: row.name,
        priceCents: row.price_cents,
        stock: row.stock,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
    }
}

export async function createProduct(
    input: CreateProductInput
): Promise<Product>{
    const row = await productsRepo.createProduct(input)
    return toProduct(row)
}

export async function getProductById(id: string): Promise<Product>{
    const row = await productsRepo.findProductById(id)
    if(!row){
        throw new NotFoundError(`Product '${id}' not found`)
    }
    return toProduct(row)
}

export async function listProducts(
    query: ListProductsQuery
): Promise<Product[]>{
    const rows = await productsRepo.findAllProduct(query.limit, query.offset)
    return rows.map(toProduct)
}

export async function updateProduct(
    id: string,
    input: UpdateProductInput
): Promise<Product>{
    const row = await productsRepo.updateProduct(id, input)
    if(!row){
        throw new NotFoundError(`Product '${id}' not found`)
    }
    return toProduct(row)
}

export async function deleteProduct(id: string): Promise<void>{
    const deleted = await productsRepo.deleteProduct(id)
    if(!deleted){
        throw new NotFoundError(`Product '${id}' not found`)
    }
}