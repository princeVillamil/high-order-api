import express, { type Express, type Request, type Response } from "express";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { logger } from "../config/logger.js";

import { checkDatabaseHealth } from "../db/pool.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { createApiKeyMiddleware } from "./middleware/apiKey.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { createProductsRouter } from "../modules/products/routes.js";
import { createOrdersRouter } from "../modules/orders/routes.js";


export type HealthCheckFn = () => Promise<boolean>

export function createApp(appLogger: Logger = logger, checkDb: HealthCheckFn = checkDatabaseHealth): Express {
  const app = express();

  app.use(requestIdMiddleware)

  app.use(
    pinoHttp({
      logger: appLogger,
      genReqId: (req) => req.requestId,
      customAttributeKeys: { reqId: "requestId" }
    }),
  );
  app.use(express.json());

  app.get("/v1/health", async (_req: Request, res: Response)=>{
    const dbOk = await checkDb()
    if (!dbOk){
      res.status(503).json({status: 'error', db: 'down'})
      return;
    }

    res.status(200).json({status: "ok", db: 'up'})
  })
  const requireApiKey = createApiKeyMiddleware()
  app.use("/v1", requireApiKey)
  app.use("/v1/products", createProductsRouter());
  app.use("/v1/orders", createOrdersRouter());
  app.use(errorHandler)

  return app;
}
