import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../utils/errors';
import { env } from '../config/env';
import { fail } from '../utils/response';
import { logger } from '../utils/logger';

export const notFoundHandler = (req: Request, res: Response): Response => {
  return fail(res, 404, `Route not found: ${req.method} ${req.originalUrl}`);
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
): Response => {
  const requestId = req.requestId ?? 'unknown';

  if (err instanceof HttpError) {
    if (err.statusCode >= 500) {
      logger.error('http', err.message, {
        requestId,
        statusCode: err.statusCode,
        stack: err.stack,
      });
    } else {
      logger.warn('http', err.message, { requestId, statusCode: err.statusCode });
    }
    return fail(res, err.statusCode, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    logger.warn('validation', 'input validation failed', { requestId, errors: details });
    return fail(res, 400, 'Validation failed', details);
  }

  logger.error('http', err.message || 'Internal server error', {
    requestId,
    stack: env.isProduction() ? undefined : err.stack,
  });

  return fail(res, 500, env.isProduction() ? 'Internal server error' : err.message || 'Internal server error');
};
