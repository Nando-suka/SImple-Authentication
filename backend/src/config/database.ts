import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';

export const prisma = new PrismaClient({
  log: [
    { emit: 'event', level: 'query' },
    { emit: 'stdout', level: 'error' },
    { emit: 'stdout', level: 'warn' },
  ],
});

prisma.$on('query', (e) => {
  if (process.env.NODE_ENV !== 'production') {
    logger.debug('prisma', `query: ${e.query.slice(0, 200)}`, {
      duration: `${e.duration}ms`,
    });
  }
});

export async function connectDatabase(): Promise<void> {
  try {
    await prisma.$connect();
    logger.info('db', 'connected');
  } catch (err) {
    logger.error('db', 'connection failed', { error: String(err) });
    process.exit(1);
  }
}
