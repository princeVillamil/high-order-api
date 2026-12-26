import { createHash } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import { NotFoundError } from "../../http/errors.js";
import * as ordersRepo from "./repository.js";
import type { CreateOrderInput, OrderItemInput, OrderStatus } from "./schemas.js";

export interface OrderItem{
    id: string;
    productId: string;
    quantity: number;
    unitPriceCents: number
}

export interface Order{
    id: string;
    status: OrderStatus;
    totalCents: number;
    items: OrderItem[];
    createdAt: string;
    updatedAt: string
}

export type CreateOrderResult = 
    {statusCode: 201; body: Order; replayed: false}
    | {statusCode: number; body: unknown; replayed: true}

function toOrderItem(row: ordersRepo.OrderItemRow): OrderItem{
    return {
        id: row.id,
        productId: row.product_id,
        quantity: row.quantity,
        unitPriceCents: row.unit_price_cents
    }
}

function toOrder(
    orderRow: ordersRepo.OrderRow,
    itemRows: readonly ordersRepo.OrderItemRow[]
): Order {
    return {
        id: orderRow.id,
        status: orderRow.status,
        totalCents: orderRow.total_cents,
        items: itemRows.map(toOrderItem),
        createdAt: orderRow.created_at.toISOString(),
        updatedAt: orderRow.updated_at.toISOString()
    }

}

function computeRequestHash(sortedItems: readonly OrderItemInput[]): string{
    const canonicalPayload = {
        items: sortedItems.map(({productId, quantity}) => ({
            productId,
            quantity
        }))
    }
    return createHash("sha256")
        .update(JSON.stringify(canonicalPayload))
        .digest("hex")
}

export async function createOrder(
    input: CreateOrderInput,
    idempotencyKey: string
): Promise<CreateOrderResult>{
    const sortedItems = ordersRepo.sortOrderItemsByProductId(input.items)
    const requestHash = computeRequestHash(sortedItems)

    return withTransaction(async (client)=>{
        const claim = await ordersRepo.claimIdempotencyKey(
            client,
            idempotencyKey,
            requestHash
        )
        if(claim.state === "replayed"){
            return {
                statusCode: claim.statusCode,
                body: claim.responseBody,
                replayed: true
            }
        }
        let totalCents = 0
        const orderItemsToInsert: ordersRepo.NewOrderItem[] = []
        
        for(const item of sortedItems){
            const product = await ordersRepo.decrementProductStock(
                client,
                item.productId,
                item.quantity
            )
            totalCents += product.price_cents * item.quantity
            orderItemsToInsert.push({
                productId: item.productId,
                quantity: item.quantity,
                unitPriceCents: product.price_cents
            })
        }

        const orderRow = await ordersRepo.insertOrder(
            client,
            totalCents,
            "pending"
        )
        const itemRows = await ordersRepo.insertOrderItems(
            client,
            orderRow.id,
            orderItemsToInsert
        )
        const order = toOrder(orderRow, itemRows)
        await ordersRepo.saveIdempotencyResponse(
            client,
            idempotencyKey,
            201,
            order
        )
        return {
            statusCode: 201,
            body: order,
            replayed: false
        }
    })
}

export async function getOrderById(id: string): Promise<Order>{
    const result = await ordersRepo.findOrderById(id)
    if(!result){
        throw new NotFoundError(`Order '${id}' not found`)
    }
    return toOrder(result.order, result.items)
}