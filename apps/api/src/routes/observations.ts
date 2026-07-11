import type { FastifyInstance } from 'fastify';

import { sha256Digest } from '@nowproof/protocol';

import type { ApiConfig } from '../config.js';
import { ApiError } from '../http/errors.js';
import {
  AssetParamsSchema,
  ErrorEnvelopeSchema,
  ObservationAcceptedSchema,
  ObservationIngestSchema,
  ObservationParamsSchema,
  RetractionRequestSchema,
  RetractionResponseSchema,
  SharedObservationHeadersSchema,
  WitnessIngestSchema,
  type AssetParams,
  type ObservationIngestBody,
  type ObservationParams,
  type RetractionRequestBody,
  type SharedObservationHeaders,
  type WitnessIngestBody,
} from '../http/schemas.js';
import type { ObservationRepository } from '../repository/index.js';
import type { RegistryBundle } from '../registry/index.js';
import { ingestSharedObservation } from '../services/observation-ingest.js';

export interface ObservationRouteDependencies {
  readonly repository: ObservationRepository;
  readonly registries: RegistryBundle;
  readonly config: ApiConfig;
  readonly clock: () => Date;
}

export function registerObservationRoutes(
  server: FastifyInstance,
  dependencies: ObservationRouteDependencies,
): void {
  const rateLimit = {
    max: dependencies.config.rateLimitMax,
    timeWindow: dependencies.config.rateLimitWindow,
  };

  server.post<{
    Body: ObservationIngestBody;
    Headers: SharedObservationHeaders;
  }>(
    '/v1/observations',
    {
      config: { rateLimit },
      schema: {
        body: ObservationIngestSchema,
        headers: SharedObservationHeadersSchema,
        response: {
          200: ObservationAcceptedSchema,
          201: ObservationAcceptedSchema,
          400: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          410: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await ingestSharedObservation({
        observation: request.body.observation,
        deleteTokenHash: asDigest(request.body.deleteTokenHash),
        headers: request.headers,
        expectedKind: 'network_probe',
        repository: dependencies.repository,
        now: dependencies.clock(),
        allowTestFixtures:
          dependencies.config.nodeEnv === 'test' || dependencies.config.enableDemoFixtures,
      });
      return reply.code(result.replayed ? 200 : 201).send(result);
    },
  );

  server.post<{
    Params: AssetParams;
    Body: WitnessIngestBody;
    Headers: SharedObservationHeaders;
  }>(
    '/v1/assets/:assetId/witnesses',
    {
      config: { rateLimit },
      schema: {
        params: AssetParamsSchema,
        body: WitnessIngestSchema,
        headers: SharedObservationHeadersSchema,
        response: {
          200: ObservationAcceptedSchema,
          201: ObservationAcceptedSchema,
          400: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          410: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const asset = dependencies.registries.assetRegistry.assets.find(
        (candidate) => candidate.id === request.params.assetId,
      );
      if (asset?.status !== 'active') {
        throw new ApiError(404, 'NP_ASSET_NOT_FOUND');
      }
      const observation = request.body.observation;
      if (
        request.body.clientGeofenceAttestation.assetRegistryVersion !==
        dependencies.registries.assetRegistry.registryVersion
      ) {
        throw new ApiError(400, 'NP_GEOFENCE_REQUIRED', [
          {
            path: 'clientGeofenceAttestation.assetRegistryVersion',
            reason: 'must match the active asset registry',
          },
        ]);
      }
      if (
        observation.scope.physical.geofenceId !== asset.id ||
        observation.scope.physical.locationAccuracyBucket === undefined ||
        observation.scope.physical.locationAccuracyBucket === 'unknown' ||
        observation.value.verificationMethod !== 'device_geofence'
      ) {
        throw new ApiError(400, 'NP_GEOFENCE_REQUIRED', [
          {
            path: 'observation.scope.physical',
            reason: 'a current client-side distance check and accuracy bucket are required',
          },
        ]);
      }

      const result = await ingestSharedObservation({
        observation,
        deleteTokenHash: asDigest(request.body.deleteTokenHash),
        headers: request.headers,
        expectedKind: 'human_witness',
        expectedAssetId: asset.id,
        repository: dependencies.repository,
        now: dependencies.clock(),
        allowTestFixtures:
          dependencies.config.nodeEnv === 'test' || dependencies.config.enableDemoFixtures,
      });
      return reply.code(result.replayed ? 200 : 201).send(result);
    },
  );

  server.post<{
    Params: ObservationParams;
    Body: RetractionRequestBody;
  }>(
    '/v1/observations/:observationId/retract',
    {
      config: { rateLimit },
      schema: {
        params: ObservationParamsSchema,
        body: RetractionRequestSchema,
        response: {
          200: RetractionResponseSchema,
          403: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
        },
      },
    },
    async (request) => {
      const tokenHash = await sha256Digest(request.body.deleteToken);
      const result = await dependencies.repository.retractObservation(
        request.params.observationId,
        tokenHash,
        dependencies.clock().toISOString(),
      );
      if (result === 'not_found' || result === 'denied') {
        throw new ApiError(403, 'NP_RETRACTION_DENIED');
      }
      return { observationId: request.params.observationId, retracted: true as const };
    },
  );
}

function asDigest(value: string): `sha256:${string}` {
  return value as `sha256:${string}`;
}
