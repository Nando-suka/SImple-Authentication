import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { ForbiddenError } from '../utils/errors';

const CSRF_COOKIE = 'XSRF-TOKEN';
const CSRF_HEADER = 'x-csrf-token';

const generateToken = (): string => {
  return crypto.randomBytes(32).toString('hex');
};

const signToken = (token: string): string => {
  const signature = crypto
    .createHmac('sha256', env.csrf.secret)
    .update(token)
    .digest('hex');
  return `${token}.${signature}`;
};

const verifyToken = (signed: string): boolean => {
  const [token, signature] = signed.split('.');
  if (!token || !signature) return false;

  const expected = crypto
    .createHmac('sha256', env.csrf.secret)
    .update(token)
    .digest('hex');

  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
};

export const setCsrfCookie = (res: Response): string => {
  const rawToken = generateToken();
  const signedToken = signToken(rawToken);

  res.cookie(CSRF_COOKIE, signedToken, {
    httpOnly: false,
    secure: env.isProduction(),
    sameSite: 'strict',
    maxAge: env.csrf.cookieMaxAge,
    path: '/',
  });

  return rawToken;
};

export const getCsrfToken = (req: Request, res: Response): void => {
  const token = setCsrfCookie(res);
  res.json({ status: 'success', message: 'CSRF token set', data: { csrfToken: token } });
};

export const validateCsrf = (req: Request, _res: Response, next: NextFunction): void => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const headerToken = req.headers[CSRF_HEADER] as string | undefined;
  if (!headerToken) {
    return next(new ForbiddenError('Missing CSRF token'));
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE] as string | undefined;
  if (!cookieToken) {
    return next(new ForbiddenError('Missing CSRF cookie'));
  }

  if (!verifyToken(cookieToken)) {
    return next(new ForbiddenError('Invalid CSRF cookie'));
  }

  // Compare the raw token from header against the raw token extracted from cookie
  const rawFromHeader = headerToken;
  const rawFromCookie = cookieToken.split('.')[0];

  if (rawFromHeader !== rawFromCookie) {
    return next(new ForbiddenError('CSRF token mismatch'));
  }

  next();
};
