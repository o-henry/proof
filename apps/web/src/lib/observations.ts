import {
  createOpaqueId,
  createRandomSecret,
  sha256Digest,
  type HumanWitnessObservation,
} from '@nowproof/protocol/browser';

import type { WitnessSubmissionBody } from './api.js';
import type { LocationAccuracyBucket } from './geofence.js';
import type { PhysicalAsset } from './models.js';

export type WitnessStateCode = 'working' | 'broken' | 'unable_to_verify';

export interface PreparedWitnessSubmission {
  readonly body: WitnessSubmissionBody;
  readonly headers: {
    readonly 'Idempotency-Key': string;
    readonly 'X-NowProof-Protocol': '1.0';
    readonly 'Content-Type': 'application/json';
  };
  readonly deleteToken: string;
  readonly preview: string;
}

export async function prepareWitnessSubmission(input: {
  readonly asset: PhysicalAsset;
  readonly assetRegistryVersion: string;
  readonly stateCode: WitnessStateCode;
  readonly accuracyBucket: LocationAccuracyBucket;
  readonly installationEpochId: string;
  readonly now?: Date;
}): Promise<PreparedWitnessSubmission> {
  const capturedAt = input.now ?? new Date();
  const expiresAt = new Date(capturedAt.getTime() + 1_800_000);
  const clientNonce = createRandomSecret(24);
  const deleteToken = createRandomSecret(32);
  const observation: HumanWitnessObservation = {
    schemaVersion: '1.0',
    observationId: createOpaqueId(),
    subjectId: input.asset.id,
    kind: 'human_witness',
    capturedAt: capturedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    scope: {
      physical: {
        assetId: input.asset.id,
        geofenceId: input.asset.id,
        locationAccuracyBucket: input.accuracyBucket,
      },
    },
    value: {
      schemaId: 'accessibility/elevator_status',
      schemaVersion: '1.0',
      assetId: input.asset.id,
      stateCode: input.stateCode,
      verificationMethod: 'device_geofence',
    },
    evidence: [{ kind: 'geofence_verification' }],
    provenance: {
      observerClass: 'human',
      software: { name: 'nowproof-web', version: '0.1.0' },
      installationEpochId: input.installationEpochId,
    },
    privacy: {
      containsConversationText: false,
      containsPageContent: false,
      containsExactIp: false,
      containsExactLocation: false,
      containsFreeText: false,
      containsMedia: false,
      redactionsApplied: ['exact_location_discarded', 'free_text_disabled', 'media_disabled'],
    },
    visibility: 'aggregate',
    clientNonce,
  };
  const body: WitnessSubmissionBody = {
    observation,
    deleteTokenHash: await sha256Digest(deleteToken),
    clientGeofenceAttestation: {
      method: 'client_distance_check_v1',
      assetRegistryVersion: input.assetRegistryVersion,
    },
  };
  const headers = {
    'Content-Type': 'application/json' as const,
    'Idempotency-Key': clientNonce,
    'X-NowProof-Protocol': '1.0' as const,
  };
  const preview = JSON.stringify(
    {
      request: {
        method: 'POST',
        path: `/v1/assets/${encodeURIComponent(input.asset.id)}/witnesses`,
        headers,
        body,
      },
      excluded: ['exact user coordinates', 'free text', 'media', 'delete token'],
    },
    null,
    2,
  );
  return { body, headers, deleteToken, preview };
}
