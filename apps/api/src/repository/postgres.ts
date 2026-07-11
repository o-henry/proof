import { and, eq, gt, isNull, lt, lte, or } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import type { Subject } from '@nowproof/protocol';

import * as schema from '../db/schema.js';
import type { RegistryBundle } from '../registry/index.js';
import type {
  ObservationInsert,
  ObservationInsertResult,
  ObservationRepository,
  RetractionResult,
  SnapshotRecord,
  StoredObservation,
} from './types.js';

export class PostgresObservationRepository implements ObservationRepository {
  readonly #pool: Pool;
  readonly #database: NodePgDatabase<typeof schema>;

  public constructor(databaseUrl: string) {
    this.#pool = new Pool({
      connectionString: databaseUrl,
      application_name: 'nowproof-api',
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
    this.#database = drizzle(this.#pool, { schema });
  }

  public async ping(): Promise<void> {
    await this.#pool.query('SELECT 1');
  }

  public async syncRegistries(registries: RegistryBundle): Promise<void> {
    const updatedAt = new Date().toISOString();
    await this.#database.transaction(async (transaction) => {
      for (const subject of registries.subjects) {
        await transaction
          .insert(schema.subjects)
          .values(subject)
          .onConflictDoUpdate({
            target: schema.subjects.id,
            set: {
              canonicalKey: subject.canonicalKey,
              displayName: subject.displayName,
              status: subject.status,
              metadata: subject.metadata,
              updatedAt,
            },
          });
      }

      for (const service of registries.services) {
        await transaction
          .insert(schema.serviceRecipes)
          .values({
            slug: service.slug,
            subjectId: `service:${service.slug}`,
            version: service.version,
            payload: service,
            enabled: true,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: schema.serviceRecipes.slug,
            set: {
              subjectId: `service:${service.slug}`,
              version: service.version,
              payload: service,
              enabled: true,
              updatedAt,
            },
          });
      }

      for (const witnessSchema of registries.witnessSchemas) {
        await transaction
          .insert(schema.witnessSchemas)
          .values({
            id: witnessSchema.id,
            version: witnessSchema.version,
            payload: witnessSchema,
            enabled: true,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: [schema.witnessSchemas.id, schema.witnessSchemas.version],
            set: { payload: witnessSchema, enabled: true, updatedAt },
          });
      }

      for (const asset of registries.assetRegistry.assets) {
        await transaction
          .insert(schema.physicalAssets)
          .values({
            id: asset.id,
            subjectId: asset.id,
            registryVersion: registries.assetRegistry.registryVersion,
            pilotId: registries.assetRegistry.pilotId,
            synthetic: registries.assetRegistry.synthetic,
            payload: asset,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: schema.physicalAssets.id,
            set: {
              registryVersion: registries.assetRegistry.registryVersion,
              pilotId: registries.assetRegistry.pilotId,
              synthetic: registries.assetRegistry.synthetic,
              payload: asset,
              updatedAt,
            },
          });
      }
    });
  }

  public async getSubject(subjectId: string): Promise<Subject | undefined> {
    const rows = await this.#database
      .select()
      .from(schema.subjects)
      .where(eq(schema.subjects.id, subjectId))
      .limit(1);
    const row = rows[0];
    return row === undefined
      ? undefined
      : {
          id: row.id,
          kind: row.kind as Subject['kind'],
          canonicalKey: row.canonicalKey,
          displayName: row.displayName,
          status: row.status as Subject['status'],
          metadata: row.metadata,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        };
  }

  public async insertObservation(input: ObservationInsert): Promise<ObservationInsertResult> {
    const inserted = await this.#database
      .insert(schema.observations)
      .values({
        id: input.observation.observationId,
        subjectId: input.observation.subjectId,
        kind: input.observation.kind,
        schemaVersion: input.observation.schemaVersion,
        capturedAt: input.observation.capturedAt,
        expiresAt: input.observation.expiresAt,
        payload: input.observation,
        observerKey: input.observerKey,
        idempotencyKey: input.idempotencyKey,
        payloadDigest: input.payloadDigest,
        deleteTokenHash: input.deleteTokenHash,
        receivedAt: input.receivedAt,
        quarantined: false,
      })
      .onConflictDoNothing()
      .returning();
    const insertedRow = inserted[0];
    if (insertedRow !== undefined) {
      return { status: 'created', record: rowToStoredObservation(insertedRow) };
    }

    const existing = await this.#database
      .select()
      .from(schema.observations)
      .where(
        or(
          eq(schema.observations.id, input.observation.observationId),
          eq(schema.observations.idempotencyKey, input.idempotencyKey),
        ),
      )
      .limit(1);
    const existingRow = existing[0];
    if (existingRow === undefined) return { status: 'conflict' };
    const record = rowToStoredObservation(existingRow);
    return record.idempotencyKey === input.idempotencyKey &&
      record.payloadDigest === input.payloadDigest &&
      record.deleteTokenHash === input.deleteTokenHash
      ? { status: 'replayed', record }
      : { status: 'conflict' };
  }

  public async getObservation(observationId: string): Promise<StoredObservation | undefined> {
    const rows = await this.#database
      .select()
      .from(schema.observations)
      .where(eq(schema.observations.id, observationId))
      .limit(1);
    const row = rows[0];
    return row === undefined ? undefined : rowToStoredObservation(row);
  }

  public async listLiveObservations(
    subjectId: string,
    now: Date,
  ): Promise<readonly StoredObservation[]> {
    const nowIso = now.toISOString();
    const rows = await this.#database
      .select()
      .from(schema.observations)
      .where(
        and(
          eq(schema.observations.subjectId, subjectId),
          isNull(schema.observations.retractedAt),
          eq(schema.observations.quarantined, false),
          lte(schema.observations.capturedAt, nowIso),
          gt(schema.observations.expiresAt, nowIso),
        ),
      );
    return rows.map(rowToStoredObservation);
  }

  public async pruneObservations(before: Date): Promise<number> {
    const deleted = await this.#database
      .delete(schema.observations)
      .where(lt(schema.observations.receivedAt, before.toISOString()))
      .returning({ id: schema.observations.id });
    return deleted.length;
  }

  public async retractObservation(
    observationId: string,
    deleteTokenHash: `sha256:${string}`,
    retractedAt: string,
  ): Promise<RetractionResult> {
    const updated = await this.#database
      .update(schema.observations)
      .set({ retractedAt })
      .where(
        and(
          eq(schema.observations.id, observationId),
          eq(schema.observations.deleteTokenHash, deleteTokenHash),
          isNull(schema.observations.retractedAt),
        ),
      )
      .returning({ id: schema.observations.id });
    if (updated.length === 1) return 'retracted';

    const rows = await this.#database
      .select({
        deleteTokenHash: schema.observations.deleteTokenHash,
        retractedAt: schema.observations.retractedAt,
      })
      .from(schema.observations)
      .where(eq(schema.observations.id, observationId))
      .limit(1);
    const row = rows[0];
    if (row === undefined) return 'not_found';
    if (row.deleteTokenHash !== deleteTokenHash) return 'denied';
    return row.retractedAt === null ? 'denied' : 'already_retracted';
  }

  public async saveSnapshot(record: SnapshotRecord): Promise<void> {
    await this.#database
      .insert(schema.liveSnapshots)
      .values(record)
      .onConflictDoUpdate({
        target: schema.liveSnapshots.subjectId,
        set: {
          snapshot: record.snapshot,
          computedAt: record.computedAt,
          validUntil: record.validUntil,
        },
      });
  }

  public async close(): Promise<void> {
    await this.#pool.end();
  }
}

function rowToStoredObservation(row: typeof schema.observations.$inferSelect): StoredObservation {
  return {
    observation: row.payload,
    observerKey: asDigest(row.observerKey),
    idempotencyKey: asDigest(row.idempotencyKey),
    payloadDigest: asDigest(row.payloadDigest),
    deleteTokenHash: asDigest(row.deleteTokenHash),
    receivedAt: row.receivedAt,
    ...(row.retractedAt === null ? {} : { retractedAt: row.retractedAt }),
    quarantined: row.quarantined,
  };
}

function asDigest(value: string): `sha256:${string}` {
  return value as `sha256:${string}`;
}
