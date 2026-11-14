import { env } from './config/env.js';
import { connectDb, disconnectDb } from './db/connect.js';
import { createApp } from './app.js';

async function main() {
  await connectDb();
  console.log(`[db] connected to MongoDB`);

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`[server] Green Hands API listening on http://localhost:${env.PORT} (${env.NODE_ENV}, payments=${env.PAYMENTS_PROVIDER}, email=${env.EMAIL_TRANSPORT})`);
  });

  const shutdown = (signal: string) => {
    console.log(`[server] ${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[server] failed to start', err);
  process.exit(1);
});
