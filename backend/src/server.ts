import express from 'express';
import type { Server } from 'http';
import cors from 'cors';
import helmet from 'helmet';
import hpp from 'hpp';
import compression from 'compression';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { connectDatabase, prisma } from './config/database';
import { logger } from './utils/logger';
import { generalLimiter } from './middleware/rateLimiter';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { requestId } from './middleware/requestId';
import authRoutes from './routes/authRoutes';

const app = express();
let server: Server | null = null;

app.set('trust proxy', 1);

// ── Request ID (first middleware — every request gets a traceable ID) ──
app.use(requestId);

// ── Security headers ──
app.use(
  helmet({
    contentSecurityPolicy: env.isProduction() ? undefined : false,
    crossOriginEmbedderPolicy: false,
  }),
);

// ── CORS ──
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (server-to-server, Postman in dev)
      if (!origin) {
        if (env.isProduction()) {
          return callback(new Error('CORS: origin required in production'));
        }
        return callback(null, true);
      }
      if (env.corsOrigin.includes('*') || env.corsOrigin.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS: origin ${origin} not allowed`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 86400,
  }),
);

// ── Body parsing + hardening ──
app.use(cookieParser());
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use(hpp());
app.use(compression());

// ── Request logging with request ID ──
if (!env.isProduction()) {
  app.use(
    morgan(':method :url :status :response-time ms - :req[x-request-id]', {
      skip: (req) => req.url === '/api/health',
    }),
  );
}

// ── Health check (outside rate limiter) ──
app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'success',
      message: 'OK',
      data: {
        uptime: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
        db: 'connected',
        memory: {
          rss: Math.round(process.memoryUsage().rss / 1024 / 1024),
          heapUsed: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        },
      },
    });
  } catch {
    res.status(503).json({
      status: 'error',
      message: 'Database unreachable',
      data: null,
    });
  }
});

// ── Rate limiting + routes ──
app.use('/api', generalLimiter);
app.use('/api/auth', authRoutes);

// ── Error handling ──
app.use(notFoundHandler);
app.use(errorHandler);

// ── Server lifecycle ──
const start = async (): Promise<void> => {
  await connectDatabase();

  server = app.listen(env.port, () => {
    logger.info('server', `listening on http://localhost:${env.port}`, {
      env: env.nodeEnv,
      pid: process.pid,
    });
  });
};

const shutdown = async (signal: string): Promise<void> => {
  logger.info('server', `${signal} received, starting graceful shutdown`);

  if (server) {
    // Stop accepting new connections
    server.close(async () => {
      logger.info('server', 'HTTP server closed');

      try {
        await prisma.$disconnect();
        logger.info('server', 'database disconnected');
      } catch {
        logger.error('server', 'error disconnecting database');
      }

      process.exit(0);
    });

    // Force shutdown after 10 seconds
    setTimeout(() => {
      logger.error('server', 'forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();
  }
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('server', 'unhandled rejection', { reason: String(reason) });
});

process.on('uncaughtException', (err) => {
  logger.error('server', 'uncaught exception', { message: err.message, stack: err.stack });
  process.exit(1);
});

void start();

export default app;
