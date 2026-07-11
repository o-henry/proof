import { Type, type Static } from '@sinclair/typebox';

import { OpaqueIdSchema } from '@nowproof/protocol';

const LocalizedTextSchema = Type.Object(
  {
    en: Type.String({ minLength: 1, maxLength: 240 }),
    ko: Type.String({ minLength: 1, maxLength: 240 }),
  },
  { additionalProperties: false },
);

export const WitnessStateSchema = Type.Object(
  {
    code: Type.Union([
      Type.Literal('working'),
      Type.Literal('broken'),
      Type.Literal('unable_to_verify'),
    ]),
    label: LocalizedTextSchema,
  },
  { additionalProperties: false },
);

export const WitnessSchemaRegistryEntrySchema = Type.Object(
  {
    id: Type.Literal('accessibility/elevator_status'),
    version: Type.Literal('1.0'),
    displayName: LocalizedTextSchema,
    stateCodes: Type.Array(WitnessStateSchema, {
      minItems: 3,
      maxItems: 3,
      uniqueItems: true,
    }),
    defaultTtlSeconds: Type.Literal(1800),
    allowFreeText: Type.Literal(false),
    allowMedia: Type.Literal(false),
  },
  { additionalProperties: false, $id: 'WitnessSchemaRegistryEntryV1' },
);

export const PhysicalAssetSchema = Type.Object(
  {
    id: OpaqueIdSchema,
    schemaId: Type.Literal('accessibility/elevator_status'),
    displayName: Type.String({ minLength: 1, maxLength: 160 }),
    parentPlaceName: Type.String({ minLength: 1, maxLength: 160 }),
    location: Type.Object(
      {
        latitude: Type.Number({ minimum: -90, maximum: 90 }),
        longitude: Type.Number({ minimum: -180, maximum: 180 }),
        geofenceRadiusMeters: Type.Integer({ minimum: 20, maximum: 500 }),
      },
      { additionalProperties: false },
    ),
    publicLocationPrecision: Type.Union([
      Type.Literal('exact_asset'),
      Type.Literal('building'),
      Type.Literal('station'),
    ]),
    externalRefs: Type.Optional(
      Type.Array(
        Type.Object(
          {
            type: Type.Union([
              Type.Literal('osm'),
              Type.Literal('official'),
              Type.Literal('local_registry'),
            ]),
            value: Type.String({ minLength: 1, maxLength: 2048 }),
          },
          { additionalProperties: false },
        ),
        { maxItems: 10 },
      ),
    ),
    status: Type.Union([
      Type.Literal('active'),
      Type.Literal('temporarily_disabled'),
      Type.Literal('archived'),
    ]),
    metadata: Type.Record(Type.String({ minLength: 1, maxLength: 64 }), Type.Unknown(), {
      maxProperties: 24,
    }),
  },
  { additionalProperties: false, $id: 'PhysicalAssetV1' },
);

export const AssetRegistrySchema = Type.Object(
  {
    registryVersion: Type.String({ minLength: 1, maxLength: 40 }),
    pilotId: Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,63}$' }),
    synthetic: Type.Boolean(),
    notice: LocalizedTextSchema,
    assets: Type.Array(PhysicalAssetSchema, { minItems: 1, maxItems: 20 }),
  },
  { additionalProperties: false, $id: 'PhysicalAssetRegistryV1' },
);

export type WitnessSchemaRegistryEntry = Static<typeof WitnessSchemaRegistryEntrySchema>;
export type PhysicalAsset = Static<typeof PhysicalAssetSchema>;
export type AssetRegistry = Static<typeof AssetRegistrySchema>;
