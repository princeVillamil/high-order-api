import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../src/http/errors.js";
import { errorHandler } from "../src/http/middleware/errorHandler.js";
import { requestIdMiddleware } from "../src/http/middleware/requestId.js";

function createErrorTestApp() {
  const app = express();

  app.use(requestIdMiddleware);
  app.use(express.json());

  app.get("/validation", () => {
    throw new ValidationError("Bad input", [
      {
        field: "body.priceCents",
        message: "Too small",
      },
    ]);
  });

  app.get("/not-found", () => {
    throw new NotFoundError("Product not found");
  });

  app.get("/conflict", () => {
    throw new ConflictError("SKU exists");
  });

  app.get("/crash", () => {
    throw new Error("SELECT password FROM secrets");
  });

  app.post("/json", (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use(errorHandler);

  return app;
}

describe("errorHandler middleware", () => {
  const app = createErrorTestApp();

  it("formats ValidationError with 400, details, and echoed requestId", async () => {
    const res = await request(app)
      .get("/validation")
      .set("X-Request-Id", "req-test-123");

    expect(res.status).toBe(400);
    expect(res.headers["x-request-id"]).toBe("req-test-123");

    expect(res.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "Bad input",
        details: [
          {
            field: "body.priceCents",
            message: "Too small",
          },
        ],
        requestId: "req-test-123",
      },
    });
  });

  it("formats NotFoundError (404) and ConflictError (409)", async () => {
    const notFound = await request(app).get("/not-found");

    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe("NOT_FOUND");
    expect(typeof notFound.body.error.requestId).toBe("string");

    const conflict = await request(app).get("/conflict");

    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("CONFLICT");
  });

  it("returns 400 INVALID_JSON for malformed JSON body", async () => {
    const res = await request(app)
      .post("/json")
      .set("Content-Type", "application/json")
      .send("{ broken json");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });

  it("hides internal error messages and returns 500 INTERNAL_ERROR", async () => {
    const res = await request(app).get("/crash");

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(res.body.error.message).toBe("Internal server error");
    expect(JSON.stringify(res.body)).not.toContain("secrets");
  });
});