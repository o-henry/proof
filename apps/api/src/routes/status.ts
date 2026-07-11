import type { FastifyInstance } from 'fastify';

import {
  aggregatePublicNetworkEvidence,
  aggregateWitnessStatus,
  type NetworkAggregateObservation,
  type WitnessAggregateObservation,
} from '@nowproof/aggregation';

import type { ApiConfig } from '../config.js';
import { ApiError } from '../http/errors.js';
import {
  AssetParamsSchema,
  AssetStatusResponseSchema,
  ErrorEnvelopeSchema,
  ServiceParamsSchema,
  ServiceStatusResponseSchema,
  type AssetParams,
  type ServiceParams,
} from '../http/schemas.js';
import type { ObservationRepository, StoredObservation } from '../repository/index.js';
import type { RegistryBundle } from '../registry/index.js';

export interface StatusRouteDependencies {
  readonly repository: ObservationRepository;
  readonly registries: RegistryBundle;
  readonly config: ApiConfig;
  readonly clock: () => Date;
}

export function registerStatusRoutes(
  server: FastifyInstance,
  dependencies: StatusRouteDependencies,
): void {
  server.get<{ Params: ServiceParams }>(
    '/v1/services/:slug/status',
    {
      schema: {
        params: ServiceParamsSchema,
        response: { 200: ServiceStatusResponseSchema, 404: ErrorEnvelopeSchema },
      },
    },
    async (request) => {
      const service = dependencies.registries.services.find(
        (candidate) => candidate.slug === request.params.slug,
      );
      if (service === undefined) throw new ApiError(404, 'NP_RECIPE_NOT_FOUND');
      const subjectId = `service:${service.slug}`;
      const now = dependencies.clock();
      const records = await dependencies.repository.listLiveObservations(subjectId, now);
      const observations = records.flatMap(toNetworkObservation);
      const snapshot = aggregatePublicNetworkEvidence(observations, now, {
        liveWindowSeconds: dependencies.config.networkLiveWindowSeconds,
        minRegionalObservers: dependencies.config.networkMinRegionalObservers,
        minGlobalObservers: dependencies.config.networkMinGlobalObservers,
        minGlobalAsns: dependencies.config.networkMinGlobalAsns,
      });
      await dependencies.repository.saveSnapshot({
        subjectId,
        snapshot,
        computedAt: snapshot.computedAt,
        validUntil: snapshot.validUntil,
      });
      return {
        service: {
          slug: service.slug,
          displayName: service.displayName,
          recipeVersion: service.version,
        },
        snapshot,
      };
    },
  );

  server.get<{ Params: AssetParams }>(
    '/v1/assets/:assetId/status',
    {
      schema: {
        params: AssetParamsSchema,
        response: { 200: AssetStatusResponseSchema, 404: ErrorEnvelopeSchema },
      },
    },
    async (request) => {
      const asset = dependencies.registries.assetRegistry.assets.find(
        (candidate) => candidate.id === request.params.assetId,
      );
      if (asset === undefined) throw new ApiError(404, 'NP_ASSET_NOT_FOUND');
      const now = dependencies.clock();
      const records = await dependencies.repository.listLiveObservations(asset.id, now);
      const observations = records.flatMap(toWitnessObservation);
      const witness = aggregateWitnessStatus(observations, now);
      await dependencies.repository.saveSnapshot({
        subjectId: asset.id,
        snapshot: witness,
        computedAt: now.toISOString(),
        validUntil: witness.validUntil ?? now.toISOString(),
      });
      return {
        asset: {
          id: asset.id,
          displayName: asset.displayName,
          parentPlaceName: asset.parentPlaceName,
          synthetic: dependencies.registries.assetRegistry.synthetic,
        },
        witness,
        disclaimer:
          'Expiring witness reports are observational evidence, not a safety guarantee.' as const,
      };
    },
  );
}

function toNetworkObservation(record: StoredObservation): NetworkAggregateObservation[] {
  const observation = record.observation;
  if (observation.kind !== 'network_probe') return [];
  return [
    {
      observerKey: record.observerKey,
      capturedAt: observation.capturedAt,
      expiresAt: observation.expiresAt,
      ...(observation.scope.network.countryCode === undefined
        ? {}
        : { countryCode: observation.scope.network.countryCode }),
      ...(observation.scope.network.subdivisionCode === undefined
        ? {}
        : { subdivisionCode: observation.scope.network.subdivisionCode }),
      ...(observation.scope.network.asn === undefined
        ? {}
        : { asn: observation.scope.network.asn }),
      outcome: observation.value.outcome,
      attemptCount: observation.value.attemptCount,
      successCount: observation.value.successCount,
      ...(observation.value.latencyMs === undefined
        ? {}
        : { medianLatencyMs: observation.value.latencyMs.median }),
      quarantined: record.quarantined,
    },
  ];
}

function toWitnessObservation(record: StoredObservation): WitnessAggregateObservation[] {
  const observation = record.observation;
  if (observation.kind !== 'human_witness') return [];
  const observerClass = observation.provenance.observerClass;
  if (!isWitnessObserverClass(observerClass)) return [];
  return [
    {
      observerKey: record.observerKey,
      capturedAt: observation.capturedAt,
      expiresAt: observation.expiresAt,
      stateCode: observation.value.stateCode,
      verificationMethod: observation.value.verificationMethod,
      locationAccuracyBucket: observation.scope.physical.locationAccuracyBucket ?? 'unknown',
      observerClass,
      quarantined: record.quarantined,
    },
  ];
}

function isWitnessObserverClass(
  value: string,
): value is WitnessAggregateObservation['observerClass'] {
  return value === 'human' || value === 'official_feed' || value === 'test_fixture';
}
