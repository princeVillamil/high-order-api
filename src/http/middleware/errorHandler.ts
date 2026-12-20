import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors.js";

function isMalformedJsonError(err: unknown): boolean {
  return (
    err instanceof SyntaxError &&
    "status" in err &&
    err.status === 400 &&
    "body" in err
  );
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  // If Express already started streaming the response, delegate to 
  // default handler.
  if (res.headersSent) {
    next(err);
    return;
  }

  const requestId = req.requestId || "unknown";

  if (err instanceof AppError) {
    req.log?.warn(
      { err, code: err.code, statusCode: err.statusCode, requestId },
      err.message,
    );

    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        requestId,
      },
    });
    return;
  }

  if (isMalformedJsonError(err)) {
    req.log?.warn({ err, requestId }, "Malformed JSON request body");

    res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Request body contains invalid JSON",
        details: [],
        requestId,
      },
    });
    return;
  }

  // Unknown/unexpected errors: log full details internally, hide internals 
  // from client.
  req.log?.error({ err, requestId }, "Unhandled application error");

  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Internal server error",
      details: [],
      requestId,
    },
  });
}