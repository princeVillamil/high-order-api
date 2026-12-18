import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: {
        NODE_ENV: "test",
        PORT: "3000",
        LOG_LEVEL: "silent",
        API_KEY: "test-api-key",
        DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/order_api",
        REDIS_URL: "redis://localhost:6379",
    },
    },
});