import { loadConfig } from '../config.js';
import { PostgresObservationRepository } from '../repository/index.js';
import { loadRegistries } from '../registry/index.js';

const config = loadConfig();
if (config.databaseUrl === undefined) throw new Error('DATABASE_URL is required for seeding.');

const repository = new PostgresObservationRepository(config.databaseUrl);
try {
  await repository.ping();
  const registries = await loadRegistries();
  await repository.syncRegistries(registries);
  console.log(
    `synced ${registries.services.length} service recipe(s) and ${registries.assetRegistry.assets.length} synthetic asset(s)`,
  );
} finally {
  await repository.close();
}
