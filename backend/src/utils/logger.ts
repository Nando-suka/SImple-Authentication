import { env } from '../config/env';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const MIN_LEVEL: LogLevel = env.isProduction() ? 'info' : 'debug';

const shouldLog = (level: LogLevel): boolean => {
  return LEVEL_PRIORITY[level] >= LEVEL_PRIORITY[MIN_LEVEL];
};

const timestamp = (): string => new Date().toISOString();

const format = (level: LogLevel, context: string, message: string, meta?: unknown): string => {
  const base = `${timestamp()} [${level.toUpperCase()}] [${context}] ${message}`;
  if (meta !== undefined && meta !== null) {
    return `${base} ${JSON.stringify(meta)}`;
  }
  return base;
};

export const logger = {
  debug(context: string, message: string, meta?: unknown): void {
    if (!shouldLog('debug')) return;
    // eslint-disable-next-line no-console
    console.debug(format('debug', context, message, meta));
  },

  info(context: string, message: string, meta?: unknown): void {
    if (!shouldLog('info')) return;
    console.info(format('info', context, message, meta));
  },

  warn(context: string, message: string, meta?: unknown): void {
    if (!shouldLog('warn')) return;
    console.warn(format('warn', context, message, meta));
  },

  error(context: string, message: string, meta?: unknown): void {
    if (!shouldLog('error')) return;
    console.error(format('error', context, message, meta));
  },
};
