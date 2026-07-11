import {
  sha256Digest,
  validateObservation,
  type HumanWitnessObservation,
  type NetworkProbeObservation,
  type ObservationEnvelope,
} from '@nowproof/protocol';

import { ApiError } from '../http/errors.js';
import type { SharedObservationHeaders } from '../http/schemas.js';
import type {
  ObservationInsertResult,
  ObservationRepository,
  PersistedObservation,
} from '../repository/index.js';

export interface IngestSharedObservationInput {
  readonly observation: unknown;
  readonly deleteTokenHash: `sha256:${string}`;
  readonly headers: SharedObservationHeaders;
  readonly expectedKind: 'network_probe' | 'human_witness';
  readonly repository: ObservationRepository;
  readonly now: Date;
  readonly allowTestFixtures: boolean;
  readonly expectedAssetId?: string;
}

export interface AcceptedObservation {
  readonly observationId: string;
  readonly subjectId: string;
  readonly acceptedAt: string;
  readonly expiresAt: string;
  readonly replayed: boolean;
}

export async function ingestSharedObservation(
  input: IngestSharedObservationInput,
): Promise<AcceptedObservation> {
  const validation = validateObservation(input.observation, {
    context: 'ingest',
    now: input.now,
  });
  if (!validation.ok) {
    const statusCode = validation.code === 'NP_OBSERVATION_EXPIRED' ? 410 : 400;
    throw new ApiError(statusCode, validation.code, validation.issues);
  }

  const observation = validation.value;
  if (observation.kind !== input.expectedKind || observation.visibility === 'local') {
    throw new ApiError(400, 'NP_INVALID_OBSERVATION', [
      { path: 'observation.kind', reason: `must be a shared ${input.expectedKind} observation` },
    ]);
  }
  validateObserverClass(observation, input.allowTestFixtures);

  const clientNonce = observation.clientNonce;
  const installationEpochId = observation.provenance.installationEpochId;
  if (clientNonce === undefined || installationEpochId === undefined) {
    throw new ApiError(400, 'NP_INVALID_OBSERVATION', [
      { path: 'observation.provenance', reason: 'anonymous deduplication fields are required' },
    ]);
  }
  if (input.headers['idempotency-key'] !== clientNonce) {
    throw new ApiError(409, 'NP_DUPLICATE_OBSERVATION', [
      { path: 'idempotency-key', reason: 'must match observation.clientNonce' },
    ]);
  }

  const subject = await input.repository.getSubject(observation.subjectId);
  if (subject?.status !== 'active') {
    throw new ApiError(404, 'NP_SUBJECT_NOT_FOUND');
  }
  validateSubjectBinding(observation, subject.kind, subject.metadata, input.expectedAssetId);

  const observerKey = await sha256Digest(`observer:v1\u0000${installationEpochId}`);
  const idempotencyKey = await sha256Digest(
    `idempotency:v1\u0000${observerKey}\u0000${clientNonce}`,
  );
  const persistedObservation = stripLinkableClientFields(observation);
  const payloadDigest = await sha256Digest(canonicalJson(persistedObservation));
  const result = await input.repository.insertObservation({
    observation: persistedObservation,
    observerKey,
    idempotencyKey,
    payloadDigest,
    deleteTokenHash: input.deleteTokenHash,
    receivedAt: input.now.toISOString(),
  });
  return acceptedResponse(result, observation);
}

function validateObserverClass(observation: ObservationEnvelope, allowTestFixtures: boolean): void {
  if (observation.provenance.observerClass === 'test_fixture' && !allowTestFixtures) {
    throw new ApiError(400, 'NP_INVALID_OBSERVATION', [
      { path: 'observation.provenance.observerClass', reason: 'test fixtures are disabled' },
    ]);
  }
  if (
    observation.kind === 'human_witness' &&
    !['human', ...(allowTestFixtures ? ['test_fixture'] : [])].includes(
      observation.provenance.observerClass,
    )
  ) {
    throw new ApiError(400, 'NP_INVALID_OBSERVATION', [
      {
        path: 'observation.provenance.observerClass',
        reason: 'the public witness route accepts human observations only',
      },
    ]);
  }
}

function validateSubjectBinding(
  observation: NetworkProbeObservation | HumanWitnessObservation,
  subjectKind: 'web_resource' | 'service_endpoint' | 'physical_asset',
  metadata: Readonly<Record<string, unknown>>,
  expectedAssetId: string | undefined,
): void {
  if (observation.kind === 'network_probe') {
    if (
      subjectKind !== 'service_endpoint' ||
      observation.value.targetSlug !== metadata.slug ||
      observation.subjectId !== `service:${observation.value.targetSlug}`
    ) {
      throw new ApiError(400, 'NP_INVALID_OBSERVATION', [
        { path: 'observation.subjectId', reason: 'does not match the registered service recipe' },
      ]);
    }
    return;
  }

  if (
    subjectKind !== 'physical_asset' ||
    expectedAssetId === undefined ||
    observation.subjectId !== expectedAssetId ||
    observation.scope.physical.assetId !== expectedAssetId ||
    observation.value.assetId !== expectedAssetId
  ) {
    throw new ApiError(400, 'NP_INVALID_OBSERVATION', [
      { path: 'observation.subjectId', reason: 'does not match the registered physical asset' },
    ]);
  }
}

function stripLinkableClientFields(observation: ObservationEnvelope): PersistedObservation {
  const { clientNonce, provenance, ...envelope } = observation;
  const { installationEpochId, ...safeProvenance } = provenance;
  void clientNonce;
  void installationEpochId;
  return { ...envelope, provenance: safeProvenance };
}

function acceptedResponse(
  result: ObservationInsertResult,
  observation: NetworkProbeObservation | HumanWitnessObservation,
): AcceptedObservation {
  if (result.status === 'conflict') {
    throw new ApiError(409, 'NP_DUPLICATE_OBSERVATION');
  }
  return {
    observationId: result.record.observation.observationId,
    subjectId: result.record.observation.subjectId,
    acceptedAt: result.record.receivedAt,
    expiresAt: observation.expiresAt,
    replayed: result.status === 'replayed',
  };
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Observation JSON numbers must be finite.');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entryValue]) => entryValue !== undefined)
      .sort(([left], [right]) => left.localeCompare(right));
    return `{${entries
      .map(([key, entryValue]) => `${JSON.stringify(key)}:${canonicalJson(entryValue)}`)
      .join(',')}}`;
  }
  throw new TypeError('Observation contains a non-JSON value.');
}
