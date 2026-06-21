import bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../config/database';
import { env } from '../config/env';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  refreshExpiryDate,
} from './tokenService';
import { sendVerificationEmail } from './emailService';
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
  const match = env.jwt.accessExpiresIn.match(/^(\d+)([smh])$/);
  if (!match) return 900;
  const value = parseInt(match[1], 10);
  const unit = match[2];
  return unit === 's' ? value : unit === 'm' ? value * 60 : value * 3600;
};

const issueTokens = async (userId: string, email: string): Promise<AuthTokens> => {
  const jti = uuidv4();
  const accessToken = signAccessToken({ sub: userId, email, type: 'access' });
  const refreshToken = signRefreshToken({ sub: userId, type: 'refresh', jti });
  const exp = refreshExpiryDate();

  await prisma.user.update({
    where: { id: userId },
    data: { refreshToken, refreshTokenExp: exp },
  });

  return { accessToken, refreshToken, expiresIn: accessTtlSeconds() };
};

export const register = async (input: RegisterInput): Promise<{ user: PublicUser; tokens: AuthTokens }> => {
  const name = sanitizeString(input.name);
  const email = sanitizeEmail(input.email);

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new ConflictError('Email is already registered');
  }

  const passwordHash = await bcrypt.hash(input.password, env.bcryptRounds);

  const verificationToken = uuidv4();
  const verificationExp = new Date(Date.now() + env.email.verificationExpiresIn);

  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      verificationToken,
      verificationExp,
    },
    select: { id: true, name: true, email: true, emailVerified: true, createdAt: true },
  });

  // Fire-and-forget email send (don't block the response)
  sendVerificationEmail(email, verificationToken, name).catch((err) => {
    console.error('[email] failed to send verification:', err);
  });

  const tokens = await issueTokens(user.id, user.email);
  return { user: toPublicUser(user), tokens };
};

export const login = async (input: LoginInput): Promise<{ user: PublicUser; tokens: AuthTokens }> => {
  const identifier = sanitizeString(input.identifier);
  const email = identifier.includes('@') ? identifier.toLowerCase() : identifier;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new UnauthorizedError('Invalid credentials');
  }

  // Check account lockout
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const remainingMs = user.lockedUntil.getTime() - Date.now();
    const remainingMin = Math.ceil(remainingMs / 60000);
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

    if (isLockout) {
      throw new TooManyRequestsError(
        `Too many failed attempts. Account locked for ${env.lockout.durationMs / 60000} minutes.`,
      );
    }

    throw new UnauthorizedError('Invalid credentials');
  }

  // Check email verification
  if (!user.emailVerified) {
    throw new ForbiddenError('Please verify your email before signing in');
  }

  // Successful login — reset lockout counters
  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: null },
  });

  const tokens = await issueTokens(user.id, user.email);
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
};

export const resendVerification = async (email: string): Promise<void> => {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) {
    // Don't reveal whether the email is registered
    return;
  }

  if (user.emailVerified) {
    return;
  }

  const verificationToken = uuidv4();
  const verificationExp = new Date(Date.now() + env.email.verificationExpiresIn);

  await prisma.user.update({
    where: { id: user.id },
    data: { verificationToken, verificationExp },
  });

  sendVerificationEmail(user.email, verificationToken, user.name).catch((err) => {
    console.error('[email] failed to resend verification:', err);
  });
};

export const refresh = async (refreshToken: string): Promise<{ tokens: AuthTokens }> => {
  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user || user.refreshToken !== refreshToken) {
    throw new UnauthorizedError('Refresh token has been revoked');
  }

  if (user.refreshTokenExp && user.refreshTokenExp.getTime() < Date.now()) {
    throw new UnauthorizedError('Refresh token has expired');
  }

  const tokens = await issueTokens(user.id, user.email);
  return { tokens };
};

export const logout = async (userId: string): Promise<void> => {
  await prisma.user.update({
    where: { id: userId },
    data: { refreshToken: null, refreshTokenExp: null },
  });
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
