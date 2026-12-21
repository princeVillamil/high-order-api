import { describe, expect, it } from "vitest";
import {
  createProductSchema,
  listProductsQuerySchema,
  productIdParamSchema,
  updateProductSchema,
} from "../src/modules/products/schemas.js";

describe("product schemas", () => {
  it("accepts a valid create payload and trims whitespace", () => {
    const result = createProductSchema.safeParse({
      sku: "  SKU-001  ",
      name: "  Keyboard  ",
      priceCents: 4999,
      stock: 10,
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        sku: "SKU-001",
        name: "Keyboard",
        priceCents: 4999,
        stock: 10,
      });
    }
  });

  it("rejects negative priceCents or stock and non-integers", () => {
    const result = createProductSchema.safeParse({
      sku: "SKU-002",
      name: "Mouse",
      priceCents: -1,
      stock: 1.5,
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      const fields = result.error.issues.map((issue) =>
        issue.path.join(".")
      );

      expect(fields).toContain("priceCents");
      expect(fields).toContain("stock");
    }
  });

  it("rejects an empty update payload", () => {
    const result = updateProductSchema.safeParse({});

    expect(result.success).toBe(false);
  });

  it("accepts a partial update payload", () => {
    const result = updateProductSchema.safeParse({ stock: 25 });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({ stock: 25 });
    }
  });

  it("validates UUID params", () => {
    expect(
      productIdParamSchema.safeParse({
        id: "550e8400-e29b-41d4-a716-446655440000",
      }).success
    ).toBe(true);

    expect(
      productIdParamSchema.safeParse({
        id: "not-a-uuid",
      }).success
    ).toBe(false);
  });

  it("applies defaults, coerces strings, and caps limit on list query", () => {
    const defaults = listProductsQuerySchema.safeParse({});

    expect(defaults.success).toBe(true);

    if (defaults.success) {
      expect(defaults.data).toEqual({
        limit: 20,
        offset: 0,
      });
    }

    const coerced = listProductsQuerySchema.safeParse({
      limit: "15",
      offset: "30",
    });

    expect(coerced.success).toBe(true);

    if (coerced.success) {
      expect(coerced.data).toEqual({
        limit: 15,
        offset: 30,
      });
    }

    expect(
      listProductsQuerySchema.safeParse({ limit: 101 }).success
    ).toBe(false);
  });
});