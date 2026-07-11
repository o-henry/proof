import type { ObservationEnvelope, Subject } from '@nowproof/protocol';

import type { RegistryBundle } from '../registry/index.js';

type PersistedObservationMember<T extends ObservationEnvelope> = Omit<
  T,
  'provenance' | 'clientNonce'
> & {
  readonly provenance: Omit<T['provenance'], 'installationEpochId'>;
};

export type PersistedObservation = ObservationEnvelope extends infer T
  ? T extends ObservationEnvelope
    ? PersistedObservationMember<T>
    : never
  : never;

export interface StoredObservation {
  readonly observation: PersistedObservation;
  readonly observerKey: `sha256:${string}`;
  readonly idempotencyKey: `sha256:${string}`;
  readonly payloadDigest: `sha256:${string}`;
  readonly deleteTokenHash: `sha256:${string}`;
  readonly receivedAt: string;
  readonly retractedAt?: string;
  readonly quarantined: boolean;
}

export interface ObservationInsert {
  readonly observation: PersistedObservation;
  readonly observerKey: `sha256:${string}`;
  readonly idempotencyKey: `sha256:${string}`;
  readonly payloadDigest: `sha256:${string}`;
  readonly deleteTokenHash: `sha256:${string}`;
  readonly receivedAt: string;
}

export type ObservationInsertResult =
  | { readonly status: 'created'; readonly record: StoredObservation }
  | { readonly status: 'replayed'; readonly record: StoredObservation }
  | { readonly status: 'conflict' };

export type RetractionResult = 'retracted' | 'already_retracted' | 'denied' | 'not_found';

export interface SnapshotRecord {
  readonly subjectId: string;
  readonly snapshot: object;
  readonly computedAt: string;
  readonly validUntil: string;
}

export interface ObservationRepository {
  ping(): Promise<void>;
  syncRegistries(registries: RegistryBundle): Promise<void>;
  getSubject(subjectId: string): Promise<Subject | undefined>;
  insertObservation(input: ObservationInsert): Promise<ObservationInsertResult>;
  getObservation(observationId: string): Promise<StoredObservation | undefined>;
  listLiveObservations(subjectId: string, now: Date): Promise<readonly StoredObservation[]>;
  pruneObservations(before: Date): Promise<number>;
  retractObservation(
    observationId: string,
    deleteTokenHash: `sha256:${string}`,
    retractedAt: string,
  ): Promise<RetractionResult>;
  saveSnapshot(record: SnapshotRecord): Promise<void>;
  close(): Promise<void>;
}
