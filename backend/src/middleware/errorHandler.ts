import type { NextFunction, Request, Response } from 'express';
import { Error as MongooseError } from 'mongoose';
import { HttpError } from '../lib/errors.js';
import { isProd } from '../config/env.js';

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } });
    return;
  }

  if (err instanceof MongooseError.CastError) {
    res.status(400).json({ error: { code: 'BAD_REQUEST', message: `Invalid value for ${err.path}` } });
    return;
  }
  if (err instanceof MongooseError.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }));
    res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Validation failed', details } });
    return;
  }
  const mongoErr = err as { code?: number; keyValue?: Record<string, unknown> };
  if (mongoErr?.code === 11000) {
    const field = Object.keys(mongoErr.keyValue ?? {})[0] ?? 'field';
    res.status(409).json({ error: { code: 'CONFLICT', message: `${field} already exists` } });
    return;
  }

  // body-parser errors (malformed JSON, payload too large)
  const bodyErr = err as { type?: string; status?: number; message?: string };
  if (bodyErr?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Malformed JSON body' } });
    return;
  }
  if (bodyErr?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' } });
    return;
  }

  console.error('[unhandled error]', err);
  res.status(500).json({
    error: { code: 'INTERNAL', message: isProd ? 'Internal server error' : ((err as Error)?.message ?? 'Internal server error') },
  });
}
