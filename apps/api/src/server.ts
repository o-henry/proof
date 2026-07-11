import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const server = await buildApp({ config });
let closing = false;

async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  server.log.info({ signal }, 'shutdown requested');
  await server.close();
}

process.once('SIGINT', () => {
  void shutdown('SIGINT');
});
process.once('SIGTERM', () => {
  void shutdown('SIGTERM');
});

try {
  await server.listen({ host: config.host, port: config.port });
  server.log.info({ host: config.host, port: config.port }, 'NowProof API listening');
} catch (error) {
  server.log.error(
    { errorName: error instanceof Error ? error.name : 'UnknownError' },
    'startup failed',
  );
  await server.close();
  process.exitCode = 1;
}
