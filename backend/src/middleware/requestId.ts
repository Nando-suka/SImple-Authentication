import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_HEADER_LEN = 128;

declare global {
  namespace Express {
    interface Request {
      requestId: string;
    }
  }
}

export const requestId = (req: Request, res: Response, next: NextFunction): void => {
  const incoming = req.headers['x-request-id'];

  let id: string;
  if (
    typeof incoming === 'string' &&
    incoming.length <= MAX_HEADER_LEN &&
    UUID_REGEX.test(incoming)
  ) {
    id = incoming;
  } else {
    id = randomUUID();
  }

  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
};
