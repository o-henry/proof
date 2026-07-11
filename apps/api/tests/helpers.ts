import type { FastifyInstance } from 'fastify';

import {
  sha256Digest,
  type HumanWitnessObservation,
  type NetworkProbeObservation,
} from '@nowproof/protocol';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { InMemoryObservationRepository } from '../src/repository/index.js';

export const mutableClock = {
  now: new Date('2026-07-11T04:00:00.000Z'),
};

export interface TestInjectResponse {
  readonly statusCode: number;
  readonly headers: Readonly<Record<string, string | number | string[] | undefined>>;
  readonly body: string;
  json<T>(validator?: (value: unknown) => value is T): T;
}

export function testConfig(logLevel = 'silent') {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: logLevel,
    CORS_ALLOWED_ORIGINS:
      'https://app.nowproof.test,chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  });
}

export async function createTestApp(
  options: {
    readonly logger?: false;
    readonly loggerDestination?: { write(message: string): void };
  } = {},
): Promise<{
  readonly app: FastifyInstance;
  readonly repository: InMemoryObservationRepository;
}> {
  const repository = new InMemoryObservationRepository();
  mutableClock.now = new Date('2026-07-11T04:00:00.000Z');
  const app = await buildApp({
    config: testConfig(options.logger === false ? 'silent' : 'info'),
    repository,
    clock: () => new Date(mutableClock.now),
    ...(options.logger === false ? { logger: false } : {}),
    ...(options.loggerDestination === undefined
      ? {}
      : { loggerDestination: options.loggerDestination }),
  });
  return { app, repository };
}

export function networkObservation(
  suffix = '01',
  overrides: Partial<NetworkProbeObservation> = {},
): NetworkProbeObservation {
  return {
    schemaVersion: '1.0',
    observationId: `network-observation-${suffix}`,
    subjectId: 'service:example-web',
    kind: 'network_probe',
    capturedAt: '2026-07-11T03:59:30.000Z',
    expiresAt: '2026-07-11T04:04:30.000Z',
    scope: {
      network: {
        countryCode: 'KR',
        subdivisionCode: 'KR-11',
        asn: 64_500,
        transport: 'wifi',
      },
    },
    value: {
      targetSlug: 'example-web',
      recipeVersion: '1.0',
      attemptCount: 3,
      successCount: 3,
      outcome: 'ok',
      statusCode: 200,
      latencyMs: { min: 70, median: 90, max: 120 },
      redirectCount: 0,
      responseClass: '2xx',
    },
    evidence: [{ kind: 'http_trace_summary', metadata: { attempts: 3 } }],
    provenance: {
      observerClass: 'browser_extension',
      software: { name: 'nowproof-extension', version: '0.1.0' },
      installationEpochId: `installation-epoch-${suffix.padEnd(8, '0')}`,
    },
    privacy: privacyDescriptor(),
    visibility: 'aggregate',
    clientNonce: `client-nonce-${suffix.padEnd(12, '0')}`,
    ...overrides,
  };
}

export function witnessObservation(
  suffix: string,
  stateCode: 'working' | 'broken' | 'unable_to_verify' = 'working',
  installationEpochId = `witness-installation-${suffix.padEnd(8, '0')}`,
): HumanWitnessObservation {
  const assetId = 'pilot:demo-campus:elevator-a';
  return {
    schemaVersion: '1.0',
    observationId: `witness-observation-${suffix}`,
    subjectId: assetId,
    kind: 'human_witness',
    capturedAt: '2026-07-11T03:59:30.000Z',
    expiresAt: '2026-07-11T04:29:30.000Z',
    scope: {
      physical: {
        assetId,
        geofenceId: assetId,
        locationAccuracyBucket: 'under_20m',
      },
    },
    value: {
      schemaId: 'accessibility/elevator_status',
      schemaVersion: '1.0',
      assetId,
      stateCode,
      verificationMethod: 'device_geofence',
    },
    evidence: [{ kind: 'geofence_verification' }],
    provenance: {
      observerClass: 'human',
      software: { name: 'nowproof-web', version: '0.1.0' },
      installationEpochId,
    },
    privacy: privacyDescriptor(['exact_location_discarded']),
    visibility: 'aggregate',
    clientNonce: `witness-nonce-${suffix.padEnd(12, '0')}`,
  };
}

export async function ingestNetwork(
  app: FastifyInstance,
  observation: NetworkProbeObservation,
  deleteToken = 'delete-token-network-0001',
): Promise<TestInjectResponse> {
  return app.inject({
    method: 'POST',
    url: '/v1/observations',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': observation.clientNonce ?? '',
      'x-nowproof-protocol': '1.0',
    },
    payload: {
      observation,
      deleteTokenHash: await sha256Digest(deleteToken),
    },
  });
}

export async function ingestWitness(
  app: FastifyInstance,
  observation: HumanWitnessObservation,
  deleteToken = 'delete-token-witness-0001',
): Promise<TestInjectResponse> {
  return app.inject({
    method: 'POST',
    url: `/v1/assets/${observation.value.assetId}/witnesses`,
    headers: {
      'content-type': 'application/json',
      'idempotency-key': observation.clientNonce ?? '',
      'x-nowproof-protocol': '1.0',
    },
    payload: {
      observation,
      deleteTokenHash: await sha256Digest(deleteToken),
      clientGeofenceAttestation: {
        method: 'client_distance_check_v1',
        assetRegistryVersion: '2026-07-11.p0',
      },
    },
  });
}

function privacyDescriptor(redactionsApplied = ['response_body_discarded']) {
  return {
    containsConversationText: false as const,
    containsPageContent: false as const,
    containsExactIp: false as const,
    containsExactLocation: false as const,
    containsFreeText: false as const,
    containsMedia: false as const,
    redactionsApplied,
  };
}
