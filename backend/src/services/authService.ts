import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  refreshExpiryDate,
} from './tokenService';
import { sendVerificationEmail, sendPasswordResetEmail } from './emailService';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../utils/errors';
import { sanitizeEmail, sanitizeString } from '../utils/sanitize';
import type { LoginInput, RegisterInput } from '../validators/authValidators';

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: Date;
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

const toPublicUser = (user: {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: Date;
}): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  emailVerified: user.emailVerified,
  createdAt: user.createdAt,
});

const accessTtlSeconds = (): number => {
  const match = env.jwt.accessExpiresIn.match(/^(\d+)([smhd])$/);
  if (!match) return 900;
  const value = parseInt(match[1], 10);
  const unit = match[2];
  if (unit === 's') return value;
  if (unit === 'm') return value * 60;
  if (unit === 'h') return value * 3600;
  return value * 86400; // days
};

/**
 * Constant-time string comparison padded to a fixed length to prevent
 * both timing attacks and length-leakage side channels.
 */
const FIXED_CMP_LEN = 512;

const timingSafeEqual = (a: string, b: string): boolean => {
  const padA = a.padEnd(FIXED_CMP_LEN, '\0');
  const padB = b.padEnd(FIXED_CMP_LEN, '\0');
  const bufA = Buffer.from(padA, 'utf8');
  const bufB = Buffer.from(padB, 'utf8');
  return crypto.timingSafeEqual(bufA, bufB);
};

const issueTokens = async (userId: string, email: string): Promise<AuthTokens> => {
  const jti = crypto.randomUUID();
  const accessToken = signAccessToken({ sub: userId, email, type: 'access' });
  const refreshToken = signRefreshToken({ sub: userId, type: 'refresh', jti });
  const exp = refreshExpiryDate();

  await prisma.user.update({
    where: { id: userId },
    data: { refreshToken, refreshTokenExp: exp },
  });

  return { accessToken, refreshToken, expiresIn: accessTtlSeconds() };
};

export const register = async (
  input: RegisterInput,
): Promise<{ user: PublicUser; tokens: AuthTokens }> => {
  const name = sanitizeString(input.name);
  const email = sanitizeEmail(input.email);

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new ConflictError('Email is already registered');
  }

  const passwordHash = await bcrypt.hash(input.password, env.bcryptRounds);
  const verificationToken = crypto.randomUUID();
  const verificationExp = new Date(Date.now() + env.email.verificationExpiresIn);

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name,
        email,
        passwordHash,
        verificationToken,
        verificationExp,
      },
      select: { id: true, name: true, email: true, emailVerified: true, createdAt: true },
    });

    const jti = crypto.randomUUID();
    const accessToken = signAccessToken({ sub: user.id, email: user.email, type: 'access' });
    const refreshToken = signRefreshToken({ sub: user.id, type: 'refresh', jti });
    const exp = refreshExpiryDate();

    await tx.user.update({
      where: { id: user.id },
      data: { refreshToken, refreshTokenExp: exp },
    });

    return {
      user,
      tokens: { accessToken, refreshToken, expiresIn: accessTtlSeconds() },
    };
  });

  sendVerificationEmail(email, verificationToken, name).catch((err) => {
    logger.error('email', 'failed to send verification', { email, error: String(err) });
  });

  return { user: toPublicUser(result.user), tokens: result.tokens };
};

export const login = async (
  input: LoginInput,
): Promise<{ user: PublicUser; tokens: AuthTokens }> => {
  const identifier = sanitizeString(input.identifier);
  const email = identifier.includes('@') ? identifier.toLowerCase() : identifier;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new UnauthorizedError('Invalid credentials');
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const remainingMs = user.lockedUntil.getTime() - Date.now();
    const remainingMin = Math.ceil(remainingMs / 60000);
    logger.warn('auth', 'login blocked (locked out)', { userId: user.id });
    throw new TooManyRequestsError(
      `Account is locked due to too many failed attempts. Try again in ${remainingMin} minute${remainingMin === 1 ? '' : 's'}.`,
    );
  }

  const ok = await bcrypt.compare(input.password, user.passwordHash);
  if (!ok) {
    const attempts = user.failedLoginAttempts + 1;
    const isLockout = attempts >= env.lockout.maxAttempts;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: attempts,
        lockedUntil: isLockout ? new Date(Date.now() + env.lockout.durationMs) : null,
      },
    });

    logger.warn('auth', 'login failed', {
      userId: user.id,
      attempts,
      locked: isLockout,
    });

    if (isLockout) {
      throw new TooManyRequestsError(
        `Too many failed attempts. Account locked for ${env.lockout.durationMs / 60000} minutes.`,
      );
    }

    throw new UnauthorizedError('Invalid credentials');
  }

  if (!user.emailVerified) {
    throw new ForbiddenError('Please verify your email before signing in');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: null },
  });

  const tokens = await issueTokens(user.id, user.email);
  logger.info('auth', 'login successful', { userId: user.id });
  return { user: toPublicUser(user), tokens };
};

export const verifyEmail = async (token: string): Promise<void> => {
  const user = await prisma.user.findUnique({ where: { verificationToken: token } });
  if (!user) {
    throw new BadRequestError('Invalid or expired verification link');
  }

  if (user.emailVerified) {
    throw new BadRequestError('Email is already verified');
  }

  if (user.verificationExp && user.verificationExp.getTime() < Date.now()) {
    throw new BadRequestError('Verification link has expired');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerified: true,
      verificationToken: null,
      verificationExp: null,
    },
  });

  logger.info('auth', 'email verified', { userId: user.id });
};

export const resendVerification = async (email: string): Promise<void> => {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user || user.emailVerified) {
    return;
  }

  const verificationToken = crypto.randomUUID();
  const verificationExp = new Date(Date.now() + env.email.verificationExpiresIn);

  await prisma.user.update({
    where: { id: user.id },
    data: { verificationToken, verificationExp },
  });

  sendVerificationEmail(user.email, verificationToken, user.name).catch((err) => {
    logger.error('email', 'failed to resend verification', { email, error: String(err) });
  });
};

export const forgotPassword = async (email: string): Promise<void> => {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) {
    // Don't reveal whether the email is registered
    return;
  }

  const resetToken = crypto.randomUUID();
  const resetTokenExp = new Date(Date.now() + env.email.resetExpiresIn);

  await prisma.user.update({
    where: { id: user.id },
    data: { resetToken, resetTokenExp },
  });

  sendPasswordResetEmail(user.email, resetToken, user.name).catch((err) => {
    logger.error('email', 'failed to send password reset', { email, error: String(err) });
  });

  logger.info('auth', 'password reset requested', { userId: user.id });
};

export const resetPassword = async (token: string, newPassword: string): Promise<void> => {
  const user = await prisma.user.findUnique({ where: { resetToken: token } });
  if (!user) {
    throw new BadRequestError('Invalid or expired reset link');
  }

  if (user.resetTokenExp && user.resetTokenExp.getTime() < Date.now()) {
    throw new BadRequestError('Reset link has expired');
  }

  const passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash,
      resetToken: null,
      resetTokenExp: null,
      // Invalidate all existing refresh tokens on password reset
      refreshToken: null,
      refreshTokenExp: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });

  logger.info('auth', 'password reset completed', { userId: user.id });
};

export const refresh = async (refreshToken: string): Promise<{ tokens: AuthTokens }> => {
  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) {
    throw new UnauthorizedError('Refresh token has been revoked');
  }

  const tokenMatch = user.refreshToken
    ? timingSafeEqual(user.refreshToken, refreshToken)
    : false;
  if (!tokenMatch) {
    throw new UnauthorizedError('Refresh token has been revoked');
  }

  if (user.refreshTokenExp && user.refreshTokenExp.getTime() < Date.now()) {
    throw new UnauthorizedError('Refresh token has expired');
  }

  // DB-level atomic compare-and-swap: only rotate if the token still matches.
  // This eliminates the in-memory lock and prevents concurrent rotation.
  const jti = crypto.randomUUID();
  const newAccessToken = signAccessToken({ sub: user.id, email: user.email, type: 'access' });
  const newRefreshToken = signRefreshToken({ sub: user.id, type: 'refresh', jti });
  const exp = refreshExpiryDate();

  const updated = await prisma.user.updateMany({
    where: {
      id: user.id,
      refreshToken: refreshToken, // CAS condition
    },
    data: {
      refreshToken: newRefreshToken,
      refreshTokenExp: exp,
    },
  });

  if (updated.count === 0) {
    // Token was already rotated by another request
    throw new UnauthorizedError('Refresh token has already been used');
  }

  return {
    tokens: {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      expiresIn: accessTtlSeconds(),
    },
  };
};

export const logout = async (userId: string): Promise<void> => {
  await prisma.user.update({
    where: { id: userId },
    data: { refreshToken: null, refreshTokenExp: null },
  });
  logger.info('auth', 'logout', { userId });
};

export const me = async (userId: string): Promise<PublicUser> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, emailVerified: true, createdAt: true },
  });
  if (!user) {
    throw new BadRequestError('User no longer exists');
  }
  return toPublicUser(user);
};
