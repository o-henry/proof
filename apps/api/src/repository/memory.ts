import type { Subject } from '@nowproof/protocol';

import type {
  ObservationInsert,
  ObservationInsertResult,
  ObservationRepository,
  RetractionResult,
  SnapshotRecord,
  StoredObservation,
} from './types.js';
import type { RegistryBundle } from '../registry/index.js';

export class InMemoryObservationRepository implements ObservationRepository {
  readonly #subjects = new Map<string, Subject>();
  readonly #observations = new Map<string, StoredObservation>();
  readonly #observationIdByIdempotencyKey = new Map<string, string>();
  readonly #snapshots = new Map<string, SnapshotRecord>();

  public ping(): Promise<void> {
    return Promise.resolve();
  }

  public syncRegistries(registries: RegistryBundle): Promise<void> {
    for (const subject of registries.subjects) {
      this.#subjects.set(subject.id, structuredClone(subject));
    }
    return Promise.resolve();
  }

  public getSubject(subjectId: string): Promise<Subject | undefined> {
    const subject = this.#subjects.get(subjectId);
    return Promise.resolve(subject === undefined ? undefined : structuredClone(subject));
  }

  public insertObservation(input: ObservationInsert): Promise<ObservationInsertResult> {
    const existingById = this.#observations.get(input.observation.observationId);
    const idempotentObservationId = this.#observationIdByIdempotencyKey.get(input.idempotencyKey);
    const existingByKey =
      idempotentObservationId === undefined
        ? undefined
        : this.#observations.get(idempotentObservationId);
    const existing = existingById ?? existingByKey;
    if (existing !== undefined) {
      return existing.idempotencyKey === input.idempotencyKey &&
        existing.payloadDigest === input.payloadDigest &&
        existing.deleteTokenHash === input.deleteTokenHash
        ? Promise.resolve({ status: 'replayed', record: structuredClone(existing) })
        : Promise.resolve({ status: 'conflict' });
    }

    const record: StoredObservation = {
      ...structuredClone(input),
      quarantined: false,
    };
    this.#observations.set(record.observation.observationId, record);
    this.#observationIdByIdempotencyKey.set(
      record.idempotencyKey,
      record.observation.observationId,
    );
    return Promise.resolve({ status: 'created', record: structuredClone(record) });
  }

  public getObservation(observationId: string): Promise<StoredObservation | undefined> {
    const observation = this.#observations.get(observationId);
    return Promise.resolve(observation === undefined ? undefined : structuredClone(observation));
  }

  public listLiveObservations(subjectId: string, now: Date): Promise<readonly StoredObservation[]> {
    const nowMs = now.getTime();
    return Promise.resolve(
      [...this.#observations.values()]
        .filter(
          (record) =>
            record.observation.subjectId === subjectId &&
            record.retractedAt === undefined &&
            !record.quarantined &&
            Date.parse(record.observation.capturedAt) <= nowMs &&
            Date.parse(record.observation.expiresAt) > nowMs,
        )
        .map((record) => structuredClone(record)),
    );
  }

  public pruneObservations(before: Date): Promise<number> {
    const cutoffMs = before.getTime();
    let deleted = 0;
    for (const [observationId, record] of this.#observations) {
      if (Date.parse(record.receivedAt) >= cutoffMs) continue;
      this.#observations.delete(observationId);
      if (this.#observationIdByIdempotencyKey.get(record.idempotencyKey) === observationId) {
        this.#observationIdByIdempotencyKey.delete(record.idempotencyKey);
      }
      deleted += 1;
    }
    return Promise.resolve(deleted);
  }

  public retractObservation(
    observationId: string,
    deleteTokenHash: `sha256:${string}`,
    retractedAt: string,
  ): Promise<RetractionResult> {
    const current = this.#observations.get(observationId);
    if (current === undefined) return Promise.resolve('not_found');
    if (current.deleteTokenHash !== deleteTokenHash) return Promise.resolve('denied');
    if (current.retractedAt !== undefined) return Promise.resolve('already_retracted');
    this.#observations.set(observationId, { ...current, retractedAt });
    return Promise.resolve('retracted');
  }

  public saveSnapshot(record: SnapshotRecord): Promise<void> {
    this.#snapshots.set(record.subjectId, structuredClone(record));
    return Promise.resolve();
  }

  public close(): Promise<void> {
    return Promise.resolve();
  }

  /** Test-only inspection that never exists on the network API. */
  public inspectStoredObservations(): readonly StoredObservation[] {
    return [...this.#observations.values()].map((record) => structuredClone(record));
  }
}
