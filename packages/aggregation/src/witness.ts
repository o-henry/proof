export type WitnessSnapshotStatus =
  'single_witness' | 'corroborated' | 'conflicting' | 'expired' | 'official_only' | 'unknown';

export interface WitnessAggregateObservation {
  readonly observerKey: string;
  readonly capturedAt: string;
  readonly expiresAt: string;
  readonly stateCode: string;
  readonly verificationMethod: 'device_geofence' | 'manual_place_selection' | 'official_feed';
  readonly locationAccuracyBucket: 'under_20m' | '20_to_100m' | 'over_100m' | 'unknown';
  readonly observerClass: 'human' | 'official_feed' | 'test_fixture';
  readonly quarantined?: boolean;
}

export interface WitnessStateWeight {
  readonly stateCode: string;
  readonly weight: number;
  readonly independentObservers: number;
}

export interface WitnessStatusSnapshot {
  readonly status: WitnessSnapshotStatus;
  readonly stateCode?: string;
  readonly independentObservers: number;
  readonly lastObservedAt?: string;
  readonly validUntil?: string;
  readonly agreement: 'high' | 'medium' | 'low' | 'conflicting' | 'unknown';
  readonly stateWeights: readonly WitnessStateWeight[];
  readonly official: {
    readonly stateCode: string;
    readonly observedAt: string;
    readonly validUntil: string;
  } | null;
}

export interface WitnessAggregationConfig {
  readonly halfLifeSeconds: number;
  readonly conflictWeightRatio: number;
}

export const DEFAULT_WITNESS_AGGREGATION_CONFIG: WitnessAggregationConfig = {
  halfLifeSeconds: 900,
  conflictWeightRatio: 0.35,
};

const locationWeights: Readonly<
  Record<WitnessAggregateObservation['locationAccuracyBucket'], number>
> = {
  under_20m: 1,
  '20_to_100m': 0.7,
  over_100m: 0.3,
  unknown: 0.2,
};

const verificationWeights: Readonly<
  Record<WitnessAggregateObservation['verificationMethod'], number>
> = {
  device_geofence: 1,
  manual_place_selection: 0.4,
  official_feed: 1,
};

export function witnessRecencyWeight(ageSeconds: number, halfLifeSeconds = 900): number {
  if (ageSeconds < 0 || halfLifeSeconds <= 0) return 0;
  return 2 ** (-ageSeconds / halfLifeSeconds);
}

export function aggregateWitnessStatus(
  observations: readonly WitnessAggregateObservation[],
  now: Date,
  overrides: Partial<WitnessAggregationConfig> = {},
): WitnessStatusSnapshot {
  const config = { ...DEFAULT_WITNESS_AGGREGATION_CONFIG, ...overrides };
  const nowMs = now.getTime();
  const live = observations.filter((observation) => isLiveWitness(observation, nowMs));
  const officialObservations = live
    .filter((observation) => observation.observerClass === 'official_feed')
    .sort((left, right) => right.capturedAt.localeCompare(left.capturedAt));
  const officialObservation = officialObservations[0];
  const official =
    officialObservation === undefined
      ? null
      : {
          stateCode: officialObservation.stateCode,
          observedAt: officialObservation.capturedAt,
          validUntil: officialObservation.expiresAt,
        };
  const humans = deduplicateWitnesses(
    live.filter((observation) => observation.observerClass !== 'official_feed'),
  );

  if (humans.length === 0) {
    return {
      status: official === null ? 'expired' : 'official_only',
      ...(official === null ? {} : { stateCode: official.stateCode }),
      independentObservers: 0,
      agreement: official === null ? 'unknown' : 'high',
      stateWeights: [],
      official,
    };
  }

  const byState = new Map<string, { weight: number; observers: Set<string> }>();
  for (const observation of humans) {
    const ageSeconds = (nowMs - Date.parse(observation.capturedAt)) / 1_000;
    const weight =
      witnessRecencyWeight(ageSeconds, config.halfLifeSeconds) *
      locationWeights[observation.locationAccuracyBucket] *
      verificationWeights[observation.verificationMethod];
    const state = byState.get(observation.stateCode) ?? { weight: 0, observers: new Set() };
    state.weight += weight;
    state.observers.add(observation.observerKey);
    byState.set(observation.stateCode, state);
  }

  const stateWeights = [...byState.entries()]
    .map(([stateCode, value]) => ({
      stateCode,
      weight: value.weight,
      independentObservers: value.observers.size,
    }))
    .sort(
      (left, right) => right.weight - left.weight || left.stateCode.localeCompare(right.stateCode),
    );
  const top = stateWeights[0];
  const runnerUp = stateWeights[1];
  if (top === undefined) {
    return {
      status: 'unknown',
      independentObservers: 0,
      agreement: 'unknown',
      stateWeights,
      official,
    };
  }

  const hasMaterialConflict =
    runnerUp !== undefined &&
    runnerUp.weight / Math.max(top.weight, Number.EPSILON) >= config.conflictWeightRatio;
  const status: WitnessSnapshotStatus = hasMaterialConflict
    ? 'conflicting'
    : top.independentObservers >= 2
      ? 'corroborated'
      : 'single_witness';
  const latest = humans.reduce((current, observation) =>
    observation.capturedAt > current.capturedAt ? observation : current,
  );
  const validUntil = humans.reduce(
    (latestExpiry, observation) =>
      observation.expiresAt > latestExpiry ? observation.expiresAt : latestExpiry,
    humans[0]?.expiresAt ?? now.toISOString(),
  );

  return {
    status,
    stateCode: top.stateCode,
    independentObservers: new Set(humans.map((observation) => observation.observerKey)).size,
    lastObservedAt: latest.capturedAt,
    validUntil,
    agreement: hasMaterialConflict ? 'conflicting' : top.independentObservers >= 2 ? 'high' : 'low',
    stateWeights,
    official,
  };
}

function isLiveWitness(observation: WitnessAggregateObservation, nowMs: number): boolean {
  if (observation.quarantined === true) return false;
  const capturedAt = Date.parse(observation.capturedAt);
  const expiresAt = Date.parse(observation.expiresAt);
  return (
    Number.isFinite(capturedAt) &&
    Number.isFinite(expiresAt) &&
    capturedAt <= nowMs &&
    expiresAt > nowMs
  );
}

function deduplicateWitnesses(
  observations: readonly WitnessAggregateObservation[],
): WitnessAggregateObservation[] {
  const latestByObserver = new Map<string, WitnessAggregateObservation>();
  for (const observation of observations) {
    const existing = latestByObserver.get(observation.observerKey);
    if (existing === undefined || observation.capturedAt > existing.capturedAt) {
      latestByObserver.set(observation.observerKey, observation);
    }
  }
  return [...latestByObserver.values()];
}
