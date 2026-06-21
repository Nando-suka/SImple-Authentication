import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(process.cwd(), '.env') });

const required = (name: string, fallback?: string): string => {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
  corsOrigin: (process.env.CORS_ORIGIN ?? 'http://localhost:4200')
    .split(',')
    .map((o) => o.trim()),
  appUrl: process.env.APP_URL ?? 'http://localhost:4200',

  databaseUrl: required('DATABASE_URL'),

  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET', 'dev_access_secret_change_me_at_least_32_chars'),
    refreshSecret: required('JWT_REFRESH_SECRET', 'dev_refresh_secret_change_me_at_least_32_chars'),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
  },

  bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS ?? '12', 10),

  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS ?? '900000', 10),
    max: parseInt(process.env.RATE_LIMIT_MAX ?? '100', 10),
    authMax: parseInt(process.env.AUTH_RATE_LIMIT_MAX ?? '10', 10),
  },

  lockout: {
    maxAttempts: parseInt(process.env.LOCKOUT_MAX_ATTEMPTS ?? '5', 10),
    durationMs: parseInt(process.env.LOCKOUT_DURATION_MS ?? '900000', 10), // 15 min
  },

  email: {
    host: process.env.SMTP_HOST ?? 'smtp.ethereal.email',
    port: parseInt(process.env.SMTP_PORT ?? '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? '"SimpleAuth" <noreply@simpleauth.dev>',
    verificationExpiresIn: parseInt(process.env.VERIFICATION_EXPIRES_IN ?? '86400000', 10), // 24h
  },

  csrf: {
    secret: required('CSRF_SECRET', 'dev_csrf_secret_change_me_at_least_32_chars'),
    cookieMaxAge: parseInt(process.env.CSRF_COOKIE_MAX_AGE ?? '3600000', 10), // 1h
  },

  isProduction(): boolean {
    return this.nodeEnv === 'production';
  },
};
