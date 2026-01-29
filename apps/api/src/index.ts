import { createLogger } from '@skillforge/shared/logger';
import { buildApp } from './app';

const logger = createLogger({ name: 'skillforge-api' });

async function main() {
  const port = parseInt(process.env.API_PORT || '4000', 10);
  const host = process.env.API_HOST || '0.0.0.0';

  try {
    const app = await buildApp();

    await app.listen({ port, host });
    logger.info({ port, host }, 'SkillForge API server started');
  } catch (error) {
    logger.fatal({ error }, 'Failed to start server');
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully');
  process.exit(0);
});

main();
