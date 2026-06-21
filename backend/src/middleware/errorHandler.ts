import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../utils/errors';
import { env } from '../config/env';
import { fail } from '../utils/response';

export const notFoundHandler = (req: Request, res: Response): Response => {
  return fail(res, 404, `Route not found: ${req.method} ${req.originalUrl}`);
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): Response => {
  if (err instanceof HttpError) {
    return fail(res, err.statusCode, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return fail(res, 400, 'Validation failed', details);
  }

  if (env.isProduction()) {
    console.error('[error]', err);
    return fail(res, 500, 'Internal server error');
  }

  console.error('[error]', err);
  return fail(res, 500, err.message || 'Internal server error');
};
