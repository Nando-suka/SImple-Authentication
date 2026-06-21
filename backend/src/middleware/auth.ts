import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { env } from '../config/env';
import { UnauthorizedError } from '../utils/errors';

export type AuthPayload = JwtPayload & {
  sub: string;
  email: string;
  type: 'access';
};

export const requireAuth = (req: Request, _res: Response, next: NextFunction): void => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Missing or malformed Authorization header'));
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return next(new UnauthorizedError('Missing token'));
  }

  try {
    const decoded = jwt.verify(token, env.jwt.accessSecret) as AuthPayload;
    if (decoded.type !== 'access') {
      return next(new UnauthorizedError('Invalid token type'));
    }
    req.user = { id: decoded.sub, email: decoded.email };
    next();
  } catch {
    next(new UnauthorizedError('Invalid or expired token'));
  }
};
