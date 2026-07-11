import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

import type { Subject } from '@nowproof/protocol';

import type { PhysicalAsset, WitnessSchemaRegistryEntry } from '../registry/index.js';
import type { PersistedObservation } from '../repository/types.js';

const utcTimestamp = (name: string) =>
  timestamp(name, { mode: 'string', withTimezone: true, precision: 3 });

export const subjects = pgTable(
  'subjects',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    canonicalKey: text('canonical_key').notNull(),
    displayName: text('display_name').notNull(),
    status: text('status').notNull(),
    metadata: jsonb('metadata').$type<Subject['metadata']>().notNull(),
    createdAt: utcTimestamp('created_at').notNull(),
    updatedAt: utcTimestamp('updated_at').notNull(),
  },
  (table) => [uniqueIndex('subjects_kind_canonical_key_uq').on(table.kind, table.canonicalKey)],
);

export const observations = pgTable(
  'observations',
  {
    id: text('id').primaryKey(),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'restrict' }),
    kind: text('kind').notNull(),
    schemaVersion: text('schema_version').notNull(),
    capturedAt: utcTimestamp('captured_at').notNull(),
    expiresAt: utcTimestamp('expires_at').notNull(),
    payload: jsonb('payload').$type<PersistedObservation>().notNull(),
    observerKey: text('observer_key').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    payloadDigest: text('payload_digest').notNull(),
    deleteTokenHash: text('delete_token_hash').notNull(),
    receivedAt: utcTimestamp('received_at').notNull(),
    retractedAt: utcTimestamp('retracted_at'),
    quarantined: boolean('quarantined').notNull().default(false),
  },
  (table) => [
    uniqueIndex('observations_idempotency_key_uq').on(table.idempotencyKey),
    index('observations_subject_live_idx').on(table.subjectId, table.expiresAt, table.capturedAt),
  ],
);

export const liveSnapshots = pgTable('live_snapshots', {
  subjectId: text('subject_id')
    .primaryKey()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  snapshot: jsonb('snapshot').$type<object>().notNull(),
  computedAt: utcTimestamp('computed_at').notNull(),
  validUntil: utcTimestamp('valid_until').notNull(),
});

export const serviceRecipes = pgTable('service_recipes', {
  slug: text('slug').primaryKey(),
  subjectId: text('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  version: text('version').notNull(),
  payload: jsonb('payload').$type<object>().notNull(),
  enabled: boolean('enabled').notNull().default(true),
  updatedAt: utcTimestamp('updated_at').notNull(),
});

export const witnessSchemas = pgTable(
  'witness_schemas',
  {
    id: text('id').notNull(),
    version: text('version').notNull(),
    payload: jsonb('payload').$type<WitnessSchemaRegistryEntry>().notNull(),
    enabled: boolean('enabled').notNull().default(true),
    updatedAt: utcTimestamp('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.id, table.version] })],
);

export const physicalAssets = pgTable('physical_assets', {
  id: text('id').primaryKey(),
  subjectId: text('subject_id')
    .notNull()
    .unique()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  registryVersion: text('registry_version').notNull(),
  pilotId: text('pilot_id').notNull(),
  synthetic: boolean('synthetic').notNull(),
  payload: jsonb('payload').$type<PhysicalAsset>().notNull(),
  updatedAt: utcTimestamp('updated_at').notNull(),
});

export const observationFlags = pgTable('observation_flags', {
  id: text('id').primaryKey(),
  observationId: text('observation_id')
    .notNull()
    .references(() => observations.id, { onDelete: 'cascade' }),
  reasonCode: text('reason_code').notNull(),
  createdAt: utcTimestamp('created_at').notNull(),
  resolvedAt: utcTimestamp('resolved_at'),
});

export const softwareBuilds = pgTable('software_builds', {
  buildId: text('build_id').primaryKey(),
  softwareName: text('software_name').notNull(),
  version: text('version').notNull(),
  status: text('status').notNull(),
  minimumProtocolVersion: text('minimum_protocol_version').notNull(),
  createdAt: utcTimestamp('created_at').notNull(),
  revokedAt: utcTimestamp('revoked_at'),
  notes: text('notes'),
  retentionDays: integer('retention_days').notNull().default(30),
});
