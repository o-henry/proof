import { Type, type Static } from '@sinclair/typebox';

import { ProbeRecipeSchema } from '@nowproof/probe-engine';
import {
  HumanWitnessObservationSchema,
  ObservationIngestSchema as ProtocolObservationIngestSchema,
  OpaqueIdSchema,
  Sha256DigestSchema,
} from '@nowproof/protocol';

import {
  AssetRegistrySchema,
  PhysicalAssetSchema,
  WitnessSchemaRegistryEntrySchema,
} from '../registry/index.js';

const ValidationIssueSchema = Type.Object(
  {
    path: Type.String({ maxLength: 256 }),
    reason: Type.String({ maxLength: 256 }),
  },
  { additionalProperties: false },
);

export const ErrorEnvelopeSchema = Type.Object(
  {
    error: Type.Object(
      {
        code: Type.String({ pattern: '^NP_[A-Z0-9_]+$' }),
        message: Type.String({ minLength: 1, maxLength: 200 }),
        details: Type.Array(ValidationIssueSchema, { maxItems: 20 }),
        requestId: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
      },
      { additionalProperties: false },
    ),
  },
  { additionalProperties: false },
);

export const SharedObservationHeadersSchema = Type.Object(
  {
    'idempotency-key': Type.String({ minLength: 16, maxLength: 128 }),
    'x-nowproof-protocol': Type.Literal('1.0'),
  },
  { additionalProperties: true },
);

// The protocol union reuses identified child schemas in each branch. AJV treats
// repeated nested `$id` values as duplicate registrations when the union is
// embedded in a route. The protocol artifact retains its IDs; the route-local
// structural clone intentionally removes only those registration labels.
export const ObservationIngestSchema = stripNestedSchemaIds(
  ProtocolObservationIngestSchema,
) as typeof ProtocolObservationIngestSchema;

export const ObservationAcceptedSchema = Type.Object(
  {
    observationId: OpaqueIdSchema,
    subjectId: OpaqueIdSchema,
    acceptedAt: Type.String({ format: 'date-time' }),
    expiresAt: Type.String({ format: 'date-time' }),
    replayed: Type.Boolean(),
  },
  { additionalProperties: false },
);

export const HealthResponseSchema = Type.Object(
  {
    status: Type.Literal('ok'),
    service: Type.Literal('nowproof-api'),
    version: Type.Literal('0.1.0'),
    time: Type.String({ format: 'date-time' }),
  },
  { additionalProperties: false },
);

export const ServicesResponseSchema = Type.Object(
  { services: Type.Array(ProbeRecipeSchema, { maxItems: 20 }) },
  { additionalProperties: false },
);

export const WitnessSchemasResponseSchema = Type.Object(
  { witnessSchemas: Type.Array(WitnessSchemaRegistryEntrySchema, { maxItems: 20 }) },
  { additionalProperties: false },
);

export const AssetRegistryResponseSchema = AssetRegistrySchema;

export const AssetParamsSchema = Type.Object(
  { assetId: OpaqueIdSchema },
  { additionalProperties: false },
);

export const ServiceParamsSchema = Type.Object(
  { slug: Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,63}$' }) },
  { additionalProperties: false },
);

export const ObservationParamsSchema = Type.Object(
  { observationId: OpaqueIdSchema },
  { additionalProperties: false },
);

export const AssetDetailResponseSchema = Type.Object(
  {
    asset: PhysicalAssetSchema,
    registryVersion: Type.String({ minLength: 1, maxLength: 40 }),
    synthetic: Type.Boolean(),
    notice: Type.Object(
      {
        en: Type.String({ minLength: 1, maxLength: 240 }),
        ko: Type.String({ minLength: 1, maxLength: 240 }),
      },
      { additionalProperties: false },
    ),
  },
  { additionalProperties: false },
);

const WitnessStateWeightSchema = Type.Object(
  {
    stateCode: Type.String({ pattern: '^[a-z][a-z0-9_]{0,63}$' }),
    weight: Type.Number({ minimum: 0 }),
    independentObservers: Type.Integer({ minimum: 0 }),
  },
  { additionalProperties: false },
);

const OfficialWitnessSchema = Type.Object(
  {
    stateCode: Type.String({ pattern: '^[a-z][a-z0-9_]{0,63}$' }),
    observedAt: Type.String({ format: 'date-time' }),
    validUntil: Type.String({ format: 'date-time' }),
  },
  { additionalProperties: false },
);

export const WitnessSnapshotSchema = Type.Object(
  {
    status: Type.Union([
      Type.Literal('single_witness'),
      Type.Literal('corroborated'),
      Type.Literal('conflicting'),
      Type.Literal('expired'),
      Type.Literal('official_only'),
      Type.Literal('unknown'),
    ]),
    stateCode: Type.Optional(Type.String({ pattern: '^[a-z][a-z0-9_]{0,63}$' })),
    independentObservers: Type.Integer({ minimum: 0 }),
    lastObservedAt: Type.Optional(Type.String({ format: 'date-time' })),
    validUntil: Type.Optional(Type.String({ format: 'date-time' })),
    agreement: Type.Union([
      Type.Literal('high'),
      Type.Literal('medium'),
      Type.Literal('low'),
      Type.Literal('conflicting'),
      Type.Literal('unknown'),
    ]),
    stateWeights: Type.Array(WitnessStateWeightSchema, { maxItems: 20 }),
    official: Type.Union([OfficialWitnessSchema, Type.Null()]),
  },
  { additionalProperties: false },
);

export const AssetStatusResponseSchema = Type.Object(
  {
    asset: Type.Object(
      {
        id: OpaqueIdSchema,
        displayName: Type.String({ minLength: 1, maxLength: 160 }),
        parentPlaceName: Type.String({ minLength: 1, maxLength: 160 }),
        synthetic: Type.Boolean(),
      },
      { additionalProperties: false },
    ),
    witness: WitnessSnapshotSchema,
    disclaimer: Type.Literal(
      'Expiring witness reports are observational evidence, not a safety guarantee.',
    ),
  },
  { additionalProperties: false },
);

export const PublicNetworkSnapshotSchema = Type.Object(
  {
    status: Type.Union([
      Type.Literal('observed_normal'),
      Type.Literal('elevated_failure'),
      Type.Literal('insufficient_evidence'),
    ]),
    computedAt: Type.String({ format: 'date-time' }),
    validUntil: Type.String({ format: 'date-time' }),
    independentObservers: Type.Integer({ minimum: 0 }),
    failureEstimate: Type.Number({ minimum: 0, maximum: 1 }),
    coverage: Type.Object(
      {
        asnCount: Type.Integer({ minimum: 0 }),
        regionCount: Type.Integer({ minimum: 0 }),
        countryCount: Type.Integer({ minimum: 0 }),
      },
      { additionalProperties: false },
    ),
    agreement: Type.Union([
      Type.Literal('high'),
      Type.Literal('medium'),
      Type.Literal('low'),
      Type.Literal('unknown'),
    ]),
    algorithmVersion: Type.Literal('network-v1'),
    disclaimer: Type.Literal('Observed network signals, not a definitive outage determination.'),
  },
  { additionalProperties: false },
);

export const ServiceStatusResponseSchema = Type.Object(
  {
    service: Type.Object(
      {
        slug: Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,63}$' }),
        displayName: Type.String({ minLength: 1, maxLength: 80 }),
        recipeVersion: Type.String({ minLength: 1, maxLength: 32 }),
      },
      { additionalProperties: false },
    ),
    snapshot: PublicNetworkSnapshotSchema,
  },
  { additionalProperties: false },
);

export const WitnessIngestSchema = Type.Object(
  {
    observation: HumanWitnessObservationSchema,
    deleteTokenHash: Sha256DigestSchema,
    clientGeofenceAttestation: Type.Object(
      {
        method: Type.Literal('client_distance_check_v1'),
        assetRegistryVersion: Type.String({ minLength: 1, maxLength: 40 }),
      },
      { additionalProperties: false },
    ),
  },
  { additionalProperties: false },
);

export const RetractionRequestSchema = Type.Object(
  { deleteToken: Type.String({ minLength: 16, maxLength: 128 }) },
  { additionalProperties: false },
);

export const RetractionResponseSchema = Type.Object(
  {
    observationId: OpaqueIdSchema,
    retracted: Type.Literal(true),
  },
  { additionalProperties: false },
);

export type SharedObservationHeaders = Static<typeof SharedObservationHeadersSchema>;
export type ObservationIngestBody = Static<typeof ObservationIngestSchema>;
export type WitnessIngestBody = Static<typeof WitnessIngestSchema>;
export type AssetParams = Static<typeof AssetParamsSchema>;
export type ServiceParams = Static<typeof ServiceParamsSchema>;
export type ObservationParams = Static<typeof ObservationParamsSchema>;
export type RetractionRequestBody = Static<typeof RetractionRequestSchema>;

function stripNestedSchemaIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNestedSchemaIds);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key !== '$id')
      .map(([key, entryValue]) => [key, stripNestedSchemaIds(entryValue)]),
  );
}
