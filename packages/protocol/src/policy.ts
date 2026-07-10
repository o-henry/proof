import { Value } from '@sinclair/typebox/value';

import type { NowProofErrorCode, ValidationIssue } from './errors.js';
import {
  ObservationEnvelopeSchema,
  type ObservationEnvelope,
  type HumanWitnessObservation,
  type NetworkProbeObservation,
} from './schemas.js';

export const DEFAULT_TTL_SECONDS = {
  web_snapshot: 86_400,
  network_probe: 300,
  human_witness: 1_800,
} as const;

export const MAX_TTL_SECONDS = {
  web_snapshot: 604_800,
  network_probe: 600,
  human_witness: 3_600,
} as const;

export const P0_WITNESS_SCHEMA_ID = 'accessibility/elevator_status';
export const P0_WITNESS_STATE_CODES = new Set(['working', 'broken', 'unable_to_verify']);

export interface ObservationValidationOptions {
  readonly now?: Date;
  readonly context?: 'local' | 'ingest';
}

export type ObservationValidationResult =
  | { readonly ok: true; readonly value: ObservationEnvelope }
  | {
      readonly ok: false;
      readonly code: NowProofErrorCode;
      readonly issues: readonly ValidationIssue[];
    };

export function validateObservation(
  input: unknown,
  options: ObservationValidationOptions = {},
): ObservationValidationResult {
  const schemaVersion = getStringProperty(input, 'schemaVersion');
  if (schemaVersion !== undefined && schemaVersion !== '1.0') {
    return failure('NP_UNSUPPORTED_SCHEMA_VERSION', 'schemaVersion', 'unsupported version');
  }

  if (!Value.Check(ObservationEnvelopeSchema, input)) {
    const issues = Array.from(Value.Errors(ObservationEnvelopeSchema, input), (error) => ({
      path: error.path.length === 0 ? '/' : error.path,
      reason: humanizeSchemaError(error.message),
    })).slice(0, 20);
    return {
      ok: false,
      code: 'NP_INVALID_OBSERVATION',
      issues,
    };
  }

  const observation: ObservationEnvelope = input;
  const now = options.now ?? new Date();
  const context = options.context ?? 'ingest';
  const capturedAt = Date.parse(observation.capturedAt);
  const expiresAt = Date.parse(observation.expiresAt);
  const nowMs = now.getTime();

  if (!Number.isFinite(capturedAt) || !Number.isFinite(expiresAt)) {
    return failure('NP_INVALID_OBSERVATION', 'capturedAt', 'must be a valid UTC timestamp');
  }
  if (capturedAt > nowMs + 120_000) {
    return failure('NP_INVALID_OBSERVATION', 'capturedAt', 'must not be more than 2 minutes ahead');
  }
  if (expiresAt <= capturedAt) {
    return failure('NP_INVALID_OBSERVATION', 'expiresAt', 'must be after capturedAt');
  }
  if (context === 'ingest' && expiresAt <= nowMs) {
    return failure('NP_OBSERVATION_EXPIRED', 'expiresAt', 'expired before receipt');
  }

  const ttlSeconds = (expiresAt - capturedAt) / 1_000;
  if (ttlSeconds > MAX_TTL_SECONDS[observation.kind]) {
    return failure(
      'NP_INVALID_OBSERVATION',
      'expiresAt',
      `exceeds the ${MAX_TTL_SECONDS[observation.kind]} second policy maximum`,
    );
  }

  if (observation.privacy.containsFreeText || observation.privacy.containsMedia) {
    return failure(
      'NP_INVALID_OBSERVATION',
      'privacy',
      'free text and media are disabled in the P0 protocol',
    );
  }
  if (observation.evidence.some((evidence) => evidence.kind === 'photo')) {
    return failure('NP_INVALID_OBSERVATION', 'evidence', 'photo evidence is disabled in P0');
  }

  if (observation.visibility !== 'local') {
    if (observation.clientNonce === undefined) {
      return failure('NP_INVALID_OBSERVATION', 'clientNonce', 'required for shared observations');
    }
    if (
      observation.provenance.installationEpochId === undefined &&
      observation.provenance.observerClass !== 'official_feed'
    ) {
      return failure(
        'NP_INVALID_OBSERVATION',
        'provenance.installationEpochId',
        'required for anonymous deduplication',
      );
    }
  }

  if (observation.kind === 'network_probe') {
    const issue = validateNetworkObservation(observation);
    if (issue !== undefined) return issue;
  }

  if (observation.kind === 'human_witness') {
    const issue = validateWitnessObservation(observation);
    if (issue !== undefined) return issue;
  }

  if (
    observation.kind === 'web_snapshot' &&
    !['browser_extension', 'test_fixture'].includes(observation.provenance.observerClass)
  ) {
    return failure(
      'NP_INVALID_OBSERVATION',
      'provenance.observerClass',
      'is not valid for a web snapshot',
    );
  }

  return { ok: true, value: observation };
}

function validateNetworkObservation(
  observation: NetworkProbeObservation,
): ObservationValidationResult | undefined {
  if (observation.value.successCount > observation.value.attemptCount) {
    return failure('NP_INVALID_OBSERVATION', 'value.successCount', 'must not exceed attemptCount');
  }
  const latency = observation.value.latencyMs;
  if (latency !== undefined && !(latency.min <= latency.median && latency.median <= latency.max)) {
    return failure(
      'NP_INVALID_OBSERVATION',
      'value.latencyMs',
      'must satisfy min <= median <= max',
    );
  }
  if (
    !['browser_extension', 'desktop_probe', 'test_fixture'].includes(
      observation.provenance.observerClass,
    )
  ) {
    return failure(
      'NP_INVALID_OBSERVATION',
      'provenance.observerClass',
      'is not valid for a network probe',
    );
  }
  return undefined;
}

function validateWitnessObservation(
  observation: HumanWitnessObservation,
): ObservationValidationResult | undefined {
  if (observation.value.assetId !== observation.scope.physical.assetId) {
    return failure('NP_INVALID_OBSERVATION', 'value.assetId', 'must match scope.physical.assetId');
  }
  if (
    observation.value.schemaId === P0_WITNESS_SCHEMA_ID &&
    !P0_WITNESS_STATE_CODES.has(observation.value.stateCode)
  ) {
    return failure(
      'NP_INVALID_OBSERVATION',
      'value.stateCode',
      'is not registered for this schema',
    );
  }
  if (!['human', 'official_feed', 'test_fixture'].includes(observation.provenance.observerClass)) {
    return failure(
      'NP_INVALID_OBSERVATION',
      'provenance.observerClass',
      'is not valid for a witness observation',
    );
  }
  if (
    observation.visibility === 'public' &&
    observation.provenance.observerClass !== 'official_feed'
  ) {
    return failure(
      'NP_INVALID_OBSERVATION',
      'visibility',
      'individual human observations are aggregate-only in P0',
    );
  }
  if (
    observation.visibility === 'aggregate' &&
    observation.value.verificationMethod === 'manual_place_selection'
  ) {
    return failure(
      'NP_GEOFENCE_REQUIRED',
      'value.verificationMethod',
      'shared P0 witness reports require a device geofence check',
    );
  }
  return undefined;
}

function failure(
  code: NowProofErrorCode,
  path: string,
  reason: string,
): ObservationValidationResult {
  return { ok: false, code, issues: [{ path, reason }] };
}

function getStringProperty(input: unknown, key: string): string | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return undefined;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
}

function humanizeSchemaError(message: string): string {
  return message.replace(/^Expected /u, 'expected ');
}
