import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { ForbiddenError } from '../utils/errors';
import { logger } from '../utils/logger';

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

const verifySignedCookie = (signed: string): boolean => {
  const [token, signature] = signed.split('.');
  if (!token || !signature) return false;

  const expected = crypto
    .createHmac('sha256', env.csrf.secret)
    .update(token)
    .digest('hex');

  try {
    const sigBuf = Buffer.from(signature, 'hex');
    const expBuf = Buffer.from(expected, 'hex');
    return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
};

/**
 * Timing-safe comparison for the raw CSRF token (header vs cookie).
 */
const timingSafeStringEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
};

/**
 * Validate Origin / Referer header as defense-in-depth against CSRF.
 * Allows requests without Origin (server-to-server, same-origin navigation).
 */
const validateOrigin = (req: Request): boolean => {
  const origin = req.headers.origin as string | undefined;
  const referer = req.headers.referer as string | undefined;

  const checkUrl = origin || referer;
  if (!checkUrl) return true; // No origin/referer — allowed (same-origin form post, curl)

  try {
    const parsed = new URL(checkUrl);
    const requestHost = req.headers.host;
    if (!requestHost) return true;

    // Allow if the origin matches the request host
    if (parsed.host === requestHost) return true;

    // Allow if the origin is in the CORS allow-list
    if (env.corsOrigin.includes('*') || env.corsOrigin.includes(parsed.origin)) return true;

    return false;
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

  // Defense-in-depth: validate Origin/Referer header
  if (!validateOrigin(req)) {
    logger.warn('csrf', 'origin validation failed', {
      requestId: req.requestId,
      origin: req.headers.origin,
      referer: req.headers.referer,
    });
    return next(new ForbiddenError('CSRF origin mismatch'));
  }

  const headerToken = req.headers[CSRF_HEADER] as string | undefined;
  if (!headerToken) {
    return next(new ForbiddenError('Missing CSRF token'));
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE] as string | undefined;
  if (!cookieToken) {
    return next(new ForbiddenError('Missing CSRF cookie'));
  }

  if (!verifySignedCookie(cookieToken)) {
    logger.warn('csrf', 'invalid CSRF cookie signature', { requestId: req.requestId });
    return next(new ForbiddenError('Invalid CSRF cookie'));
  }

  // Extract raw token from signed cookie and compare with timing-safe equality
  const rawFromCookie = cookieToken.split('.')[0];

  if (!timingSafeStringEqual(headerToken, rawFromCookie)) {
    logger.warn('csrf', 'CSRF token mismatch', { requestId: req.requestId });
    return next(new ForbiddenError('CSRF token mismatch'));
  }

  next();
};
