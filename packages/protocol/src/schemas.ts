import { Type, type Static, type TSchema } from '@sinclair/typebox';

const OPAQUE_ID_PATTERN = '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$';
const ISO_DATE_TIME_PATTERN = '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?Z$';
const SHA256_PATTERN = '^sha256:[a-f0-9]{64}$';

export const OpaqueIdSchema = Type.String({
  minLength: 1,
  maxLength: 128,
  pattern: OPAQUE_ID_PATTERN,
});

export const IsoDateTimeSchema = Type.String({ pattern: ISO_DATE_TIME_PATTERN });
export const Sha256DigestSchema = Type.String({ pattern: SHA256_PATTERN });

export const SubjectKindSchema = Type.Union([
  Type.Literal('web_resource'),
  Type.Literal('service_endpoint'),
  Type.Literal('physical_asset'),
]);

export const SubjectSchema = Type.Object(
  {
    id: OpaqueIdSchema,
    kind: SubjectKindSchema,
    canonicalKey: Type.String({ minLength: 1, maxLength: 2048 }),
    displayName: Type.String({ minLength: 1, maxLength: 160 }),
    status: Type.Union([
      Type.Literal('active'),
      Type.Literal('disabled'),
      Type.Literal('archived'),
    ]),
    metadata: Type.Record(Type.String({ maxLength: 64 }), Type.Unknown(), { maxProperties: 32 }),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  },
  { additionalProperties: false, $id: 'SubjectV1' },
);

export const EvidenceKindSchema = Type.Union([
  Type.Literal('content_fingerprint'),
  Type.Literal('block_fingerprints'),
  Type.Literal('http_trace_summary'),
  Type.Literal('geofence_verification'),
  Type.Literal('independent_confirmation'),
  Type.Literal('official_feed_reference'),
  Type.Literal('photo'),
]);

const EvidenceMetadataValueSchema = Type.Union([
  Type.String({ maxLength: 256 }),
  Type.Number(),
  Type.Boolean(),
]);

export const EvidenceRefSchema = Type.Object(
  {
    kind: EvidenceKindSchema,
    digest: Type.Optional(Sha256DigestSchema),
    mediaType: Type.Optional(Type.String({ maxLength: 120 })),
    localRef: Type.Optional(Type.String({ minLength: 1, maxLength: 256 })),
    publicRef: Type.Optional(Type.String({ minLength: 1, maxLength: 2048 })),
    metadata: Type.Optional(
      Type.Record(Type.String({ minLength: 1, maxLength: 64 }), EvidenceMetadataValueSchema, {
        maxProperties: 20,
      }),
    ),
  },
  { additionalProperties: false, $id: 'EvidenceRefV1' },
);

export const ProvenanceSchema = Type.Object(
  {
    observerClass: Type.Union([
      Type.Literal('browser_extension'),
      Type.Literal('desktop_probe'),
      Type.Literal('human'),
      Type.Literal('official_feed'),
      Type.Literal('test_fixture'),
    ]),
    software: Type.Object(
      {
        name: Type.String({ minLength: 1, maxLength: 80 }),
        version: Type.String({ minLength: 1, maxLength: 40 }),
        buildId: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
      },
      { additionalProperties: false },
    ),
    installationEpochId: Type.Optional(Type.String({ minLength: 16, maxLength: 128 })),
    signature: Type.Optional(
      Type.Object(
        {
          algorithm: Type.Literal('ECDSA_P256_SHA256'),
          publicKeyId: Type.String({ minLength: 1, maxLength: 128 }),
          value: Type.String({ minLength: 32, maxLength: 2048 }),
        },
        { additionalProperties: false },
      ),
    ),
  },
  { additionalProperties: false, $id: 'ProvenanceV1' },
);

export const PrivacyDescriptorSchema = Type.Object(
  {
    containsConversationText: Type.Literal(false),
    containsPageContent: Type.Literal(false),
    containsExactIp: Type.Literal(false),
    containsExactLocation: Type.Literal(false),
    containsFreeText: Type.Literal(false),
    containsMedia: Type.Literal(false),
    redactionsApplied: Type.Array(Type.String({ minLength: 1, maxLength: 80 }), {
      maxItems: 32,
      uniqueItems: true,
    }),
  },
  { additionalProperties: false, $id: 'PrivacyDescriptorV1' },
);

const WebScopeSchema = Type.Object(
  {
    web: Type.Object(
      {
        canonicalUrl: Type.Optional(Type.String({ minLength: 1, maxLength: 2048 })),
        canonicalUrlHash: Type.Optional(Sha256DigestSchema),
        origin: Type.Optional(Type.String({ minLength: 1, maxLength: 512 })),
      },
      { additionalProperties: false, minProperties: 1 },
    ),
  },
  { additionalProperties: false },
);

const NetworkScopeValueSchema = Type.Object(
  {
    countryCode: Type.Optional(Type.String({ pattern: '^[A-Z]{2}$' })),
    subdivisionCode: Type.Optional(Type.String({ pattern: '^[A-Z0-9]{1,3}-[A-Z0-9]{1,4}$' })),
    asn: Type.Optional(Type.Integer({ minimum: 1, maximum: 4_294_967_295 })),
    ispBucket: Type.Optional(Type.String({ minLength: 1, maxLength: 64 })),
    transport: Type.Optional(
      Type.Union([
        Type.Literal('wifi'),
        Type.Literal('cellular'),
        Type.Literal('wired'),
        Type.Literal('unknown'),
      ]),
    ),
  },
  { additionalProperties: false },
);

const NetworkScopeSchema = Type.Object(
  { network: NetworkScopeValueSchema },
  { additionalProperties: false },
);

const PhysicalScopeSchema = Type.Object(
  {
    physical: Type.Object(
      {
        assetId: OpaqueIdSchema,
        geofenceId: Type.Optional(OpaqueIdSchema),
        locationAccuracyBucket: Type.Optional(
          Type.Union([
            Type.Literal('under_20m'),
            Type.Literal('20_to_100m'),
            Type.Literal('over_100m'),
            Type.Literal('unknown'),
          ]),
        ),
      },
      { additionalProperties: false },
    ),
  },
  { additionalProperties: false },
);

export const WebSnapshotValueSchema = Type.Object(
  {
    fetchOutcome: Type.Union([
      Type.Literal('ok'),
      Type.Literal('timeout'),
      Type.Literal('network_error'),
      Type.Literal('http_error'),
      Type.Literal('blocked'),
      Type.Literal('unsupported_content'),
      Type.Literal('parse_error'),
    ]),
    httpStatus: Type.Optional(Type.Integer({ minimum: 100, maximum: 599 })),
    finalUrlHash: Type.Optional(Sha256DigestSchema),
    contentType: Type.Optional(Type.String({ maxLength: 120 })),
    titleHash: Type.Optional(Sha256DigestSchema),
    contentHash: Type.Optional(Sha256DigestSchema),
    structureHash: Type.Optional(Sha256DigestSchema),
    extractedLength: Type.Optional(Type.Integer({ minimum: 0, maximum: 5_000_000 })),
    blockHashes: Type.Optional(Type.Array(Sha256DigestSchema, { maxItems: 20_000 })),
    citationAnchorHash: Type.Optional(Sha256DigestSchema),
    changeClass: Type.Optional(
      Type.Union([
        Type.Literal('baseline'),
        Type.Literal('unchanged'),
        Type.Literal('minor_change'),
        Type.Literal('meaningful_change'),
        Type.Literal('citation_anchor_changed'),
        Type.Literal('unavailable'),
        Type.Literal('access_changed'),
        Type.Literal('unknown'),
      ]),
    ),
    similarity: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
  },
  { additionalProperties: false, $id: 'WebSnapshotValueV1' },
);

export const NetworkProbeValueSchema = Type.Object(
  {
    targetSlug: Type.String({ pattern: '^[a-z0-9][a-z0-9-]{0,63}$' }),
    recipeVersion: Type.String({ minLength: 1, maxLength: 32 }),
    attemptCount: Type.Integer({ minimum: 1, maximum: 5 }),
    successCount: Type.Integer({ minimum: 0, maximum: 5 }),
    outcome: Type.Union([
      Type.Literal('ok'),
      Type.Literal('timeout'),
      Type.Literal('dns_error'),
      Type.Literal('tcp_error'),
      Type.Literal('tls_error'),
      Type.Literal('http_error'),
      Type.Literal('content_mismatch'),
      Type.Literal('blocked'),
      Type.Literal('unknown'),
    ]),
    statusCode: Type.Optional(Type.Integer({ minimum: 100, maximum: 599 })),
    latencyMs: Type.Optional(
      Type.Object(
        {
          min: Type.Number({ minimum: 0, maximum: 120_000 }),
          median: Type.Number({ minimum: 0, maximum: 120_000 }),
          max: Type.Number({ minimum: 0, maximum: 120_000 }),
        },
        { additionalProperties: false },
      ),
    ),
    redirectCount: Type.Optional(Type.Integer({ minimum: 0, maximum: 5 })),
    responseClass: Type.Optional(
      Type.Union([
        Type.Literal('2xx'),
        Type.Literal('3xx'),
        Type.Literal('4xx'),
        Type.Literal('5xx'),
        Type.Literal('none'),
      ]),
    ),
  },
  { additionalProperties: false, $id: 'NetworkProbeValueV1' },
);

export const HumanWitnessValueSchema = Type.Object(
  {
    schemaId: Type.String({ pattern: '^[a-z0-9][a-z0-9_/-]{0,127}$' }),
    schemaVersion: Type.String({ minLength: 1, maxLength: 32 }),
    assetId: OpaqueIdSchema,
    stateCode: Type.String({ pattern: '^[a-z][a-z0-9_]{0,63}$' }),
    verificationMethod: Type.Union([
      Type.Literal('device_geofence'),
      Type.Literal('manual_place_selection'),
      Type.Literal('official_feed'),
    ]),
    confidenceSelfReport: Type.Optional(
      Type.Union([Type.Literal('high'), Type.Literal('medium'), Type.Literal('low')]),
    ),
  },
  { additionalProperties: false, $id: 'HumanWitnessValueV1' },
);

function createEnvelopeSchema<
  TKind extends TSchema,
  TScope extends TSchema,
  TValue extends TSchema,
>(kind: TKind, scope: TScope, value: TValue, visibility: TSchema, id: string) {
  return Type.Object(
    {
      schemaVersion: Type.Literal('1.0'),
      observationId: OpaqueIdSchema,
      subjectId: OpaqueIdSchema,
      kind,
      capturedAt: IsoDateTimeSchema,
      expiresAt: IsoDateTimeSchema,
      scope,
      value,
      evidence: Type.Array(EvidenceRefSchema, { maxItems: 20 }),
      provenance: ProvenanceSchema,
      privacy: PrivacyDescriptorSchema,
      visibility,
      clientNonce: Type.Optional(Type.String({ minLength: 16, maxLength: 128 })),
    },
    { additionalProperties: false, $id: id },
  );
}

export const WebSnapshotObservationSchema = createEnvelopeSchema(
  Type.Literal('web_snapshot'),
  WebScopeSchema,
  WebSnapshotValueSchema,
  Type.Literal('local'),
  'WebSnapshotObservationV1',
);

export const NetworkProbeObservationSchema = createEnvelopeSchema(
  Type.Literal('network_probe'),
  NetworkScopeSchema,
  NetworkProbeValueSchema,
  Type.Union([Type.Literal('local'), Type.Literal('aggregate')]),
  'NetworkProbeObservationV1',
);

export const HumanWitnessObservationSchema = createEnvelopeSchema(
  Type.Literal('human_witness'),
  PhysicalScopeSchema,
  HumanWitnessValueSchema,
  Type.Union([Type.Literal('local'), Type.Literal('aggregate'), Type.Literal('public')]),
  'HumanWitnessObservationV1',
);

export const ObservationEnvelopeSchema = Type.Union(
  [WebSnapshotObservationSchema, NetworkProbeObservationSchema, HumanWitnessObservationSchema],
  { $id: 'ObservationEnvelopeV1' },
);

export const LiveSnapshotSchema = Type.Object(
  {
    subjectId: OpaqueIdSchema,
    computedAt: IsoDateTimeSchema,
    validUntil: IsoDateTimeSchema,
    statusCode: Type.String({ minLength: 1, maxLength: 64 }),
    freshness: Type.Union([
      Type.Literal('fresh'),
      Type.Literal('aging'),
      Type.Literal('expired'),
      Type.Literal('unknown'),
    ]),
    coverage: Type.Object(
      {
        observationCount: Type.Integer({ minimum: 0 }),
        independentObserverCount: Type.Integer({ minimum: 0 }),
        countryCount: Type.Optional(Type.Integer({ minimum: 0 })),
        asnCount: Type.Optional(Type.Integer({ minimum: 0 })),
      },
      { additionalProperties: false },
    ),
    agreement: Type.Union([
      Type.Literal('high'),
      Type.Literal('medium'),
      Type.Literal('low'),
      Type.Literal('conflicting'),
      Type.Literal('unknown'),
    ]),
    provenanceMix: Type.Record(Type.String({ maxLength: 64 }), Type.Integer({ minimum: 0 }), {
      maxProperties: 16,
    }),
    evidenceSummary: Type.Record(Type.String({ maxLength: 64 }), Type.Unknown(), {
      maxProperties: 32,
    }),
    algorithmVersion: Type.String({ minLength: 1, maxLength: 32 }),
  },
  { additionalProperties: false, $id: 'LiveSnapshotV1' },
);

export const ObservationIngestSchema = Type.Object(
  {
    observation: ObservationEnvelopeSchema,
    deleteTokenHash: Sha256DigestSchema,
  },
  { additionalProperties: false, $id: 'ObservationIngestV1' },
);

export type Subject = Static<typeof SubjectSchema>;
export type EvidenceRef = Static<typeof EvidenceRefSchema>;
export type Provenance = Static<typeof ProvenanceSchema>;
export type PrivacyDescriptor = Static<typeof PrivacyDescriptorSchema>;
export type WebSnapshotValue = Static<typeof WebSnapshotValueSchema>;
export type NetworkProbeValue = Static<typeof NetworkProbeValueSchema>;
export type HumanWitnessValue = Static<typeof HumanWitnessValueSchema>;
export type WebSnapshotObservation = Static<typeof WebSnapshotObservationSchema>;
export type NetworkProbeObservation = Static<typeof NetworkProbeObservationSchema>;
export type HumanWitnessObservation = Static<typeof HumanWitnessObservationSchema>;
export type ObservationEnvelope = Static<typeof ObservationEnvelopeSchema>;
export type LiveSnapshot = Static<typeof LiveSnapshotSchema>;
export type ObservationIngest = Static<typeof ObservationIngestSchema>;
