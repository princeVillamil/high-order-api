import { describe, expect, it } from "vitest";
import request from "supertest";
import { pino } from "pino";
import { createApp } from "../src/http/app.js";

describe("GET /v1/health", () => {
    const silentLogger = pino({ level: "silent" });

    it("returns 200 OK when database is up", async () => {
    const app = createApp(silentLogger, async () => true);

    const response = await request(app).get("/v1/health");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect(response.body).toEqual({ status: "ok", db: "up" });
    });

    it("returns 503 when database is down", async () => {
    const app = createApp(silentLogger, async () => false);

    const response = await request(app).get("/v1/health");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "error", db: "down" });
    });
});