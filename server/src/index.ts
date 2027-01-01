import { createServer } from 'node:http';
import { createApp } from './app.js';
import { config } from './config.js';
import { startJobs } from './jobs/index.js';
import { cache } from './lib/cache.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { attachRealtime, closeRealtime } from './lib/realtime.js';

const server = createServer(createApp());
attachRealtime(server);
server.listen(config.PORT, () => logger.info(`API listening on :${config.PORT}`));

const stopJobs = startJobs();

const shutdown = () => {
  stopJobs();
  closeRealtime();
  void cache.close();
  server.close(() => void prisma.$disconnect().then(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
