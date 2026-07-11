import { loadRegistries } from '../apps/api/src/registry/index.js';

try {
  const registries = await loadRegistries();
  console.log(
    `validated ${registries.services.length} service recipe(s), ${registries.witnessSchemas.length} witness schema(s), and ${registries.assetRegistry.assets.length} physical asset(s)`,
  );
} catch (error) {
  console.error(
    `registry validation failed: ${error instanceof Error ? error.message : 'unknown error'}`,
  );
  process.exitCode = 1;
}
