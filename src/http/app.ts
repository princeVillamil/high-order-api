import express, { type Express } from "express";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { logger } from "../config/logger.js";


export function createApp(appLogger: Logger = logger): Express {
  const app = express();

  app.use(
    pinoHttp({
      logger: appLogger,
    }),
  );
  app.use(express.json());

  app.get("/v1/health", (req, res)=>{
    res.status(200).json({status: "ok"})
  })

  return app;
}
