import { createApp } from './app.ts';
import { loadEnv } from './config/env.ts';
import { createPool } from './db/pool.ts';
import { expireStaleOrders } from './modules/fulfilment/service.ts';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const config = loadEnv();
const pool = createPool(config);
const app = createApp({ pool, auth: { db: pool, token: { secret: config.jwtAccessSecret, ttlSeconds: config.accessTokenTtlSeconds }, refreshTtlDays: config.refreshTokenTtlDays } });

const server = app.listen(config.port, (error) => {
  if (error) {
    console.error(`Server failed to start: ${error.message}`);
    shutdown('Startup failure', 1);
    return;
  }
  console.log(`API listening on port ${config.port} (${config.nodeEnv})`);
});

// Unconfirmed orders expire after 48 hours and their stock goes back on sale.
// Runs at startup and then every hour (only while the service is awake).
const runExpiry = () =>
  expireStaleOrders(pool).then(
    (count) => {
      if (count > 0) console.log(`Expired ${count} unconfirmed order(s)`);
    },
    (error) => console.error('Order expiry failed:', error instanceof Error ? error.message : error),
  );
void runExpiry();
setInterval(() => void runExpiry(), 60 * 60 * 1000).unref();

let isShuttingDown = false;

function shutdown(reason: string, exitCode: number): void {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`${reason}: shutting down`);

  // Force an exit if open requests do not finish in time.
  setTimeout(() => {
    console.error('Shutdown timed out');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();

  // Stop accepting connections, wait for active requests, then close the pool.
  server.close(async () => {
    try {
      await pool.end();
      console.log('Shutdown complete');
      process.exit(exitCode);
    } catch (error) {
      console.error('Error during shutdown:', error);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));

process.on('unhandledRejection', (reason) => {
  console.error(reason);
  shutdown('Unhandled rejection', 1);
});

process.on('uncaughtException', (error) => {
  console.error(error);
  shutdown('Uncaught exception', 1);
});
