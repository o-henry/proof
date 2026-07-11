export interface PhysicalAsset {
  readonly id: string;
  readonly schemaId: 'accessibility/elevator_status';
  readonly displayName: string;
  readonly parentPlaceName: string;
  readonly location: {
    readonly latitude: number;
    readonly longitude: number;
    readonly geofenceRadiusMeters: number;
  };
  readonly publicLocationPrecision: 'exact_asset' | 'building' | 'station';
  readonly externalRefs?: readonly {
    readonly type: 'osm' | 'official' | 'local_registry';
    readonly value: string;
  }[];
  readonly status: 'active' | 'temporarily_disabled' | 'archived';
  readonly metadata: Readonly<Record<string, unknown>>;
}

export interface AssetRegistry {
  readonly registryVersion: string;
  readonly pilotId: string;
  readonly synthetic: boolean;
  readonly notice: { readonly en: string; readonly ko: string };
  readonly assets: readonly PhysicalAsset[];
}

export interface WitnessSnapshot {
  readonly status:
    'single_witness' | 'corroborated' | 'conflicting' | 'expired' | 'official_only' | 'unknown';
  readonly stateCode?: string;
  readonly independentObservers: number;
  readonly lastObservedAt?: string;
  readonly validUntil?: string;
  readonly agreement: 'high' | 'medium' | 'low' | 'conflicting' | 'unknown';
  readonly stateWeights: readonly {
    readonly stateCode: string;
    readonly weight: number;
    readonly independentObservers: number;
  }[];
  readonly official: {
    readonly stateCode: string;
    readonly observedAt: string;
    readonly validUntil: string;
  } | null;
}

export interface AssetStatusResponse {
  readonly asset: {
    readonly id: string;
    readonly displayName: string;
    readonly parentPlaceName: string;
    readonly synthetic: boolean;
  };
  readonly witness: WitnessSnapshot;
  readonly disclaimer: string;
}

export interface ServiceStatusResponse {
  readonly service: {
    readonly slug: string;
    readonly displayName: string;
    readonly recipeVersion: string;
  };
  readonly snapshot: {
    readonly status: 'observed_normal' | 'elevated_failure' | 'insufficient_evidence';
    readonly computedAt: string;
    readonly validUntil: string;
    readonly independentObservers: number;
    readonly failureEstimate: number;
    readonly coverage: {
      readonly asnCount: number;
      readonly regionCount: number;
      readonly countryCount: number;
    };
    readonly agreement: 'high' | 'medium' | 'low' | 'unknown';
    readonly algorithmVersion: 'network-v1';
    readonly disclaimer: string;
  };
}

export interface ObservationAccepted {
  readonly observationId: string;
  readonly subjectId: string;
  readonly acceptedAt: string;
  readonly expiresAt: string;
  readonly replayed: boolean;
}

interface ErrorEnvelope {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details: readonly { readonly path: string; readonly reason: string }[];
    readonly requestId?: string;
  };
}

export function isAssetRegistry(value: unknown): value is AssetRegistry {
  if (!isExactRecord(value, ['registryVersion', 'pilotId', 'synthetic', 'notice', 'assets'])) {
    return false;
  }
  return (
    isBoundedString(value.registryVersion, 40) &&
    isBoundedString(value.pilotId, 64) &&
    typeof value.synthetic === 'boolean' &&
    isLocalizedText(value.notice) &&
    Array.isArray(value.assets) &&
    value.assets.length >= 1 &&
    value.assets.length <= 20 &&
    value.assets.every(isPhysicalAsset)
  );
}

export function isAssetStatusResponse(value: unknown): value is AssetStatusResponse {
  if (!isExactRecord(value, ['asset', 'witness', 'disclaimer'])) return false;
  return (
    isAssetSummary(value.asset) &&
    isWitnessSnapshot(value.witness) &&
    isBoundedString(value.disclaimer, 200)
  );
}

export function isServiceStatusResponse(value: unknown): value is ServiceStatusResponse {
  if (!isExactRecord(value, ['service', 'snapshot'])) return false;
  if (!isExactRecord(value.service, ['slug', 'displayName', 'recipeVersion'])) return false;
  if (
    !isBoundedString(value.service.slug, 64) ||
    !isBoundedString(value.service.displayName, 80) ||
    !isBoundedString(value.service.recipeVersion, 32)
  ) {
    return false;
  }
  const snapshot = value.snapshot;
  if (
    !isExactRecord(snapshot, [
      'status',
      'computedAt',
      'validUntil',
      'independentObservers',
      'failureEstimate',
      'coverage',
      'agreement',
      'algorithmVersion',
      'disclaimer',
    ])
  ) {
    return false;
  }
  return (
    ['observed_normal', 'elevated_failure', 'insufficient_evidence'].includes(
      asString(snapshot.status),
    ) &&
    isTimestamp(snapshot.computedAt) &&
    isTimestamp(snapshot.validUntil) &&
    isNonNegativeInteger(snapshot.independentObservers) &&
    isUnitNumber(snapshot.failureEstimate) &&
    isCoverage(snapshot.coverage) &&
    ['high', 'medium', 'low', 'unknown'].includes(asString(snapshot.agreement)) &&
    snapshot.algorithmVersion === 'network-v1' &&
    isBoundedString(snapshot.disclaimer, 200)
  );
}

export function isObservationAccepted(value: unknown): value is ObservationAccepted {
  if (
    !isExactRecord(value, ['observationId', 'subjectId', 'acceptedAt', 'expiresAt', 'replayed'])
  ) {
    return false;
  }
  return (
    isBoundedString(value.observationId, 128) &&
    isBoundedString(value.subjectId, 128) &&
    isTimestamp(value.acceptedAt) &&
    isTimestamp(value.expiresAt) &&
    typeof value.replayed === 'boolean'
  );
}

export function isRetractionResponse(
  value: unknown,
): value is { readonly observationId: string; readonly retracted: true } {
  return (
    isExactRecord(value, ['observationId', 'retracted']) &&
    isBoundedString(value.observationId, 128) &&
    value.retracted === true
  );
}

export function isErrorEnvelope(value: unknown): value is ErrorEnvelope {
  if (!isExactRecord(value, ['error']) || !isRecord(value.error)) return false;
  const error = value.error;
  const allowedKeys = ['code', 'message', 'details', 'requestId'];
  if (!hasOnlyKeys(error, allowedKeys)) return false;
  return (
    typeof error.code === 'string' &&
    /^NP_[A-Z0-9_]+$/u.test(error.code) &&
    isBoundedString(error.message, 200) &&
    Array.isArray(error.details) &&
    error.details.length <= 20 &&
    error.details.every(isValidationIssue) &&
    (error.requestId === undefined || isBoundedString(error.requestId, 128))
  );
}

function isPhysicalAsset(value: unknown): value is PhysicalAsset {
  if (!isRecord(value)) return false;
  const requiredKeys = [
    'id',
    'schemaId',
    'displayName',
    'parentPlaceName',
    'location',
    'publicLocationPrecision',
    'status',
    'metadata',
  ];
  if (!requiredKeys.every((key) => key in value)) return false;
  if (!hasOnlyKeys(value, [...requiredKeys, 'externalRefs'])) return false;
  return (
    isBoundedString(value.id, 128) &&
    value.schemaId === 'accessibility/elevator_status' &&
    isBoundedString(value.displayName, 160) &&
    isBoundedString(value.parentPlaceName, 160) &&
    isAssetLocation(value.location) &&
    ['exact_asset', 'building', 'station'].includes(asString(value.publicLocationPrecision)) &&
    ['active', 'temporarily_disabled', 'archived'].includes(asString(value.status)) &&
    isRecord(value.metadata) &&
    Object.keys(value.metadata).length <= 24 &&
    (value.externalRefs === undefined ||
      (Array.isArray(value.externalRefs) && value.externalRefs.every(isExternalRef)))
  );
}

function isAssetLocation(value: unknown): value is PhysicalAsset['location'] {
  return (
    isExactRecord(value, ['latitude', 'longitude', 'geofenceRadiusMeters']) &&
    isNumberBetween(value.latitude, -90, 90) &&
    isNumberBetween(value.longitude, -180, 180) &&
    isIntegerBetween(value.geofenceRadiusMeters, 20, 500)
  );
}

function isExternalRef(value: unknown): boolean {
  return (
    isExactRecord(value, ['type', 'value']) &&
    ['osm', 'official', 'local_registry'].includes(asString(value.type)) &&
    isBoundedString(value.value, 2048)
  );
}

function isAssetSummary(value: unknown): boolean {
  return (
    isExactRecord(value, ['id', 'displayName', 'parentPlaceName', 'synthetic']) &&
    isBoundedString(value.id, 128) &&
    isBoundedString(value.displayName, 160) &&
    isBoundedString(value.parentPlaceName, 160) &&
    typeof value.synthetic === 'boolean'
  );
}

function isWitnessSnapshot(value: unknown): value is WitnessSnapshot {
  if (!isRecord(value)) return false;
  const required = ['status', 'independentObservers', 'agreement', 'stateWeights', 'official'];
  if (!required.every((key) => key in value)) return false;
  if (!hasOnlyKeys(value, [...required, 'stateCode', 'lastObservedAt', 'validUntil'])) return false;
  return (
    [
      'single_witness',
      'corroborated',
      'conflicting',
      'expired',
      'official_only',
      'unknown',
    ].includes(asString(value.status)) &&
    isNonNegativeInteger(value.independentObservers) &&
    ['high', 'medium', 'low', 'conflicting', 'unknown'].includes(asString(value.agreement)) &&
    Array.isArray(value.stateWeights) &&
    value.stateWeights.length <= 20 &&
    value.stateWeights.every(isStateWeight) &&
    (value.stateCode === undefined || isBoundedString(value.stateCode, 64)) &&
    (value.lastObservedAt === undefined || isTimestamp(value.lastObservedAt)) &&
    (value.validUntil === undefined || isTimestamp(value.validUntil)) &&
    (value.official === null || isOfficialWitness(value.official))
  );
}

function isStateWeight(value: unknown): boolean {
  return (
    isExactRecord(value, ['stateCode', 'weight', 'independentObservers']) &&
    isBoundedString(value.stateCode, 64) &&
    typeof value.weight === 'number' &&
    Number.isFinite(value.weight) &&
    value.weight >= 0 &&
    isNonNegativeInteger(value.independentObservers)
  );
}

function isOfficialWitness(value: unknown): boolean {
  return (
    isExactRecord(value, ['stateCode', 'observedAt', 'validUntil']) &&
    isBoundedString(value.stateCode, 64) &&
    isTimestamp(value.observedAt) &&
    isTimestamp(value.validUntil)
  );
}

function isCoverage(value: unknown): boolean {
  return (
    isExactRecord(value, ['asnCount', 'regionCount', 'countryCount']) &&
    isNonNegativeInteger(value.asnCount) &&
    isNonNegativeInteger(value.regionCount) &&
    isNonNegativeInteger(value.countryCount)
  );
}

function isValidationIssue(value: unknown): boolean {
  return (
    isExactRecord(value, ['path', 'reason']) &&
    typeof value.path === 'string' &&
    value.path.length <= 256 &&
    typeof value.reason === 'string' &&
    value.reason.length <= 256
  );
}

function isLocalizedText(value: unknown): value is { readonly en: string; readonly ko: string } {
  return (
    isExactRecord(value, ['en', 'ko']) &&
    isBoundedString(value.en, 240) &&
    isBoundedString(value.ko, 240)
  );
}

function isExactRecord(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isRecord(value) && keys.every((key) => key in value) && hasOnlyKeys(value, keys);
}

function hasOnlyKeys(value: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean {
  const allowed = new Set(keys);
  return Object.keys(value).every((key) => allowed.has(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBoundedString(value: unknown, maximumLength: number): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= maximumLength;
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === 'number' && value >= 0;
}

function isUnitNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function isNumberBetween(value: unknown, minimum: number, maximum: number): value is number {
  return (
    typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum
  );
}

function isIntegerBetween(value: unknown, minimum: number, maximum: number): value is number {
  return Number.isSafeInteger(value) && isNumberBetween(value, minimum, maximum);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
