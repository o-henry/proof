import { readdir, readFile } from 'node:fs/promises';

import { Value } from '@sinclair/typebox/value';

import { validateServiceRegistry, type ProbeRecipe } from '@nowproof/probe-engine';
import type { Subject } from '@nowproof/protocol';

import {
  AssetRegistrySchema,
  WitnessSchemaRegistryEntrySchema,
  type AssetRegistry,
  type WitnessSchemaRegistryEntry,
} from './schema.js';

export interface RegistryBundle {
  readonly services: readonly ProbeRecipe[];
  readonly assetRegistry: AssetRegistry;
  readonly witnessSchemas: readonly WitnessSchemaRegistryEntry[];
  readonly subjects: readonly Subject[];
}

const DEFAULT_REGISTRY_ROOT = new URL('../../../../registries/', import.meta.url);
const REGISTRY_TIMESTAMP = '2026-07-11T00:00:00.000Z';

export async function loadRegistries(root = DEFAULT_REGISTRY_ROOT): Promise<RegistryBundle> {
  const servicesDirectory = new URL('services/entries/', root);
  const serviceFileNames = (await readdir(servicesDirectory))
    .filter((fileName) => fileName.endsWith('.json'))
    .sort();
  const rawServices = await Promise.all(
    serviceFileNames.map(async (fileName) => readJson(new URL(fileName, servicesDirectory))),
  );
  const serviceResult = validateServiceRegistry(rawServices);
  if (!serviceResult.ok) {
    throw new RegistryValidationError('service registry', serviceResult.issues);
  }

  const rawAssetRegistry = await readJson(new URL('assets/pilot/demo-campus.json', root));
  if (!Value.Check(AssetRegistrySchema, rawAssetRegistry)) {
    throw new RegistryValidationError(
      'asset registry',
      Array.from(
        Value.Errors(AssetRegistrySchema, rawAssetRegistry),
        (error) => `${error.path || '/'}: ${error.message}`,
      ).slice(0, 20),
    );
  }
  const assetRegistry: AssetRegistry = rawAssetRegistry;
  validateAssetRegistryPolicy(assetRegistry);

  const rawWitnessSchema = await readJson(new URL('witness-schemas/elevator-status.json', root));
  if (!Value.Check(WitnessSchemaRegistryEntrySchema, rawWitnessSchema)) {
    throw new RegistryValidationError(
      'witness schema registry',
      Array.from(
        Value.Errors(WitnessSchemaRegistryEntrySchema, rawWitnessSchema),
        (error) => `${error.path || '/'}: ${error.message}`,
      ).slice(0, 20),
    );
  }
  const witnessSchema: WitnessSchemaRegistryEntry = rawWitnessSchema;
  validateWitnessSchemaPolicy(witnessSchema);

  const subjects = createSubjects(serviceResult.entries, assetRegistry);
  return {
    services: serviceResult.entries,
    assetRegistry,
    witnessSchemas: [witnessSchema],
    subjects,
  };
}

async function readJson(url: URL): Promise<unknown> {
  const source = await readFile(url, 'utf8');
  try {
    return JSON.parse(source) as unknown;
  } catch {
    throw new RegistryValidationError(url.pathname, ['invalid JSON']);
  }
}

function validateAssetRegistryPolicy(registry: AssetRegistry): void {
  const ids = new Set<string>();
  const issues: string[] = [];
  for (const [index, asset] of registry.assets.entries()) {
    if (ids.has(asset.id)) issues.push(`/assets/${index}/id: duplicate asset ID`);
    ids.add(asset.id);
    if (registry.synthetic && asset.metadata.synthetic !== true) {
      issues.push(`/assets/${index}/metadata/synthetic: must be true for a synthetic pilot`);
    }
  }
  if (registry.pilotId === 'synthetic-demo-campus' && registry.assets.length !== 5) {
    issues.push('/assets: the P0 synthetic demo pilot must contain exactly five assets');
  }
  if (issues.length > 0) throw new RegistryValidationError('asset registry policy', issues);
}

function validateWitnessSchemaPolicy(schema: WitnessSchemaRegistryEntry): void {
  const expected: ReadonlySet<string> = new Set(['working', 'broken', 'unable_to_verify']);
  const actual: ReadonlySet<string> = new Set(schema.stateCodes.map((state) => state.code));
  if (expected.size !== actual.size || [...expected].some((code) => !actual.has(code))) {
    throw new RegistryValidationError('witness schema policy', [
      '/stateCodes: must contain working, broken, and unable_to_verify exactly once',
    ]);
  }
}

function createSubjects(services: readonly ProbeRecipe[], assetRegistry: AssetRegistry): Subject[] {
  const serviceSubjects: Subject[] = services.map((service) => ({
    id: `service:${service.slug}`,
    kind: 'service_endpoint',
    canonicalKey: service.slug,
    displayName: service.displayName,
    status: 'active',
    metadata: {
      slug: service.slug,
      recipeVersion: service.version,
      expectedAvailability: service.expectedAvailability,
    },
    createdAt: REGISTRY_TIMESTAMP,
    updatedAt: REGISTRY_TIMESTAMP,
  }));
  const assetSubjects: Subject[] = assetRegistry.assets.map((asset) => ({
    id: asset.id,
    kind: 'physical_asset',
    canonicalKey: asset.id,
    displayName: asset.displayName,
    status: asset.status === 'archived' ? 'archived' : 'active',
    metadata: {
      schemaId: asset.schemaId,
      pilotId: assetRegistry.pilotId,
      synthetic: assetRegistry.synthetic,
    },
    createdAt: REGISTRY_TIMESTAMP,
    updatedAt: REGISTRY_TIMESTAMP,
  }));
  return [...serviceSubjects, ...assetSubjects];
}

export class RegistryValidationError extends Error {
  public readonly issues: readonly string[];

  public constructor(registry: string, issues: readonly string[]) {
    super(`Invalid ${registry}: ${issues.join('; ')}`);
    this.name = 'RegistryValidationError';
    this.issues = issues;
  }
}
