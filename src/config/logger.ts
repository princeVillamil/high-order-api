import { pino, type Logger, type LoggerOptions } from "pino";
import { env } from "./env.js";

export function createLogger(options: LoggerOptions = {}): Logger {
  return pino({
    level: env.LOG_LEVEL,
    redact: {
      paths: ["req.headers.authorization", 'req.headers["x-api-key"]'],
      censor: "[REDACTED]",
    },
    ...options,
  });
}

export const logger: Logger = createLogger();
