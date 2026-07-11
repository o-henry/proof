import type { NetworkProbeValue } from '@nowproof/protocol';

export interface NetworkAggregateObservation {
  readonly observerKey: string;
  readonly capturedAt: string;
  readonly expiresAt: string;
  readonly countryCode?: string;
  readonly subdivisionCode?: string;
  readonly asn?: number;
  readonly outcome: NetworkProbeValue['outcome'];
  readonly attemptCount: number;
  readonly successCount: number;
  readonly medianLatencyMs?: number;
  readonly quarantined?: boolean;
}

export interface LocalProbeSummary {
  readonly outcome: NetworkProbeValue['outcome'];
  readonly attemptCount: number;
  readonly successCount: number;
  readonly medianLatencyMs?: number;
  readonly countryCode?: string;
  readonly subdivisionCode?: string;
  readonly asn?: number;
}

export interface NetworkAggregationConfig {
  readonly liveWindowSeconds: number;
  readonly recencyTauSeconds: number;
  readonly regionalFailureThreshold: number;
  readonly globalFailureThreshold: number;
  readonly normalFailureThreshold: number;
  readonly minRegionalObservers: number;
  readonly minGlobalObservers: number;
  readonly minGlobalAsns: number;
  readonly minGlobalRegions: number;
  readonly degradedLocalLatencyMs: number;
  readonly degradedPeerLatencyMs: number;
}

export const DEFAULT_NETWORK_AGGREGATION_CONFIG: NetworkAggregationConfig = {
  liveWindowSeconds: 300,
  recencyTauSeconds: 120,
  regionalFailureThreshold: 0.35,
  globalFailureThreshold: 0.3,
  normalFailureThreshold: 0.1,
  minRegionalObservers: 5,
  minGlobalObservers: 20,
  minGlobalAsns: 3,
  minGlobalRegions: 3,
  degradedLocalLatencyMs: 2_000,
  degradedPeerLatencyMs: 1_000,
};

export interface ScopeAggregate {
  readonly status: 'normal' | 'elevated_failure' | 'insufficient_evidence';
  readonly independentObservers: number;
  readonly failureEstimate: number;
  readonly sampleWindowSeconds: number;
  readonly asnCount: number;
  readonly regionCount: number;
  readonly countryCount: number;
  readonly medianLatencyMs?: number;
}

export type NetworkStatus =
  | 'reachable_local'
  | 'local_failure_only'
  | 'regional_or_isp_likely'
  | 'widespread_likely'
  | 'degraded'
  | 'insufficient_evidence'
  | 'unknown';

export interface NetworkStatusSnapshot {
  readonly status: NetworkStatus;
  readonly computedAt: string;
  readonly validUntil: string;
  readonly scopes: {
    readonly sameAsnRegion: ScopeAggregate;
    readonly otherNetworks: ScopeAggregate;
    readonly global: ScopeAggregate;
  };
  readonly disclaimer: 'Observed network signals, not a definitive outage determination.';
}

export interface PublicNetworkEvidenceSnapshot {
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
  readonly disclaimer: 'Observed network signals, not a definitive outage determination.';
}

export function recencyWeight(ageSeconds: number, tauSeconds = 120): number {
  if (ageSeconds < 0 || tauSeconds <= 0) return 0;
  return Math.exp(-ageSeconds / tauSeconds);
}

export function aggregateNetworkStatus(
  local: LocalProbeSummary,
  observations: readonly NetworkAggregateObservation[],
  now: Date,
  overrides: Partial<NetworkAggregationConfig> = {},
): NetworkStatusSnapshot {
  const config = { ...DEFAULT_NETWORK_AGGREGATION_CONFIG, ...overrides };
  const nowMs = now.getTime();
  const candidates = deduplicateNetworkObservations(
    observations.filter((observation) => isLiveObservation(observation, nowMs, config)),
  );
  const sameAsnRegion = candidates.filter((observation) => isSameAsnRegion(local, observation));
  const otherNetworks = candidates.filter((observation) => !isSameAsnRegion(local, observation));
  const sameAggregate = aggregateScope(sameAsnRegion, nowMs, config);
  const otherAggregate = aggregateScope(otherNetworks, nowMs, config);
  const globalAggregate = aggregateScope(candidates, nowMs, config);
  const localFailed = local.successCount === 0 && local.outcome !== 'unknown';
  const localOk = local.successCount === local.attemptCount && local.outcome === 'ok';

  let status: NetworkStatus = 'unknown';
  if (localOk) {
    status = isDegraded(local, globalAggregate, config) ? 'degraded' : 'reachable_local';
  } else if (localFailed) {
    const hasGlobalDiversity =
      globalAggregate.independentObservers >= config.minGlobalObservers &&
      globalAggregate.asnCount >= config.minGlobalAsns &&
      (globalAggregate.regionCount >= config.minGlobalRegions || globalAggregate.countryCount >= 2);
    if (hasGlobalDiversity && globalAggregate.failureEstimate > config.globalFailureThreshold) {
      status = 'widespread_likely';
    } else if (
      sameAggregate.independentObservers >= config.minRegionalObservers &&
      sameAggregate.failureEstimate > config.regionalFailureThreshold &&
      otherAggregate.independentObservers >= config.minRegionalObservers &&
      otherAggregate.failureEstimate < config.normalFailureThreshold
    ) {
      status = 'regional_or_isp_likely';
    } else if (globalAggregate.independentObservers < config.minRegionalObservers) {
      status = 'insufficient_evidence';
    } else {
      status = 'local_failure_only';
    }
  }

  return {
    status,
    computedAt: now.toISOString(),
    validUntil: new Date(nowMs + config.liveWindowSeconds * 1_000).toISOString(),
    scopes: {
      sameAsnRegion: sameAggregate,
      otherNetworks: otherAggregate,
      global: globalAggregate,
    },
    disclaimer: 'Observed network signals, not a definitive outage determination.',
  };
}

/**
 * Produces a public, location-independent summary. It intentionally does not
 * answer whether a particular user's connection works and fails closed to
 * `insufficient_evidence` until both sample size and network diversity gates
 * are met.
 */
export function aggregatePublicNetworkEvidence(
  observations: readonly NetworkAggregateObservation[],
  now: Date,
  overrides: Partial<NetworkAggregationConfig> = {},
): PublicNetworkEvidenceSnapshot {
  const config = { ...DEFAULT_NETWORK_AGGREGATION_CONFIG, ...overrides };
  const nowMs = now.getTime();
  const candidates = deduplicateNetworkObservations(
    observations.filter((observation) => isLiveObservation(observation, nowMs, config)),
  );
  const aggregate = aggregateScope(candidates, nowMs, config);
  const hasDiversity =
    aggregate.independentObservers >= config.minGlobalObservers &&
    aggregate.asnCount >= config.minGlobalAsns &&
    (aggregate.regionCount >= config.minGlobalRegions || aggregate.countryCount >= 2);
  const status = !hasDiversity
    ? 'insufficient_evidence'
    : aggregate.failureEstimate > config.globalFailureThreshold
      ? 'elevated_failure'
      : 'observed_normal';
  const agreement = !hasDiversity
    ? 'unknown'
    : Math.abs(aggregate.failureEstimate - 0.5) >= 0.35
      ? 'high'
      : Math.abs(aggregate.failureEstimate - 0.5) >= 0.2
        ? 'medium'
        : 'low';

  return {
    status,
    computedAt: now.toISOString(),
    validUntil: new Date(nowMs + config.liveWindowSeconds * 1_000).toISOString(),
    independentObservers: aggregate.independentObservers,
    failureEstimate: aggregate.failureEstimate,
    coverage: {
      asnCount: aggregate.asnCount,
      regionCount: aggregate.regionCount,
      countryCount: aggregate.countryCount,
    },
    agreement,
    algorithmVersion: 'network-v1',
    disclaimer: 'Observed network signals, not a definitive outage determination.',
  };
}

function isLiveObservation(
  observation: NetworkAggregateObservation,
  nowMs: number,
  config: NetworkAggregationConfig,
): boolean {
  if (observation.quarantined === true) return false;
  const capturedAt = Date.parse(observation.capturedAt);
  const expiresAt = Date.parse(observation.expiresAt);
  return (
    Number.isFinite(capturedAt) &&
    Number.isFinite(expiresAt) &&
    capturedAt <= nowMs &&
    expiresAt > nowMs &&
    capturedAt >= nowMs - config.liveWindowSeconds * 1_000
  );
}

function deduplicateNetworkObservations(
  observations: readonly NetworkAggregateObservation[],
): NetworkAggregateObservation[] {
  const latestByObserver = new Map<string, NetworkAggregateObservation>();
  for (const observation of observations) {
    const existing = latestByObserver.get(observation.observerKey);
    if (existing === undefined || observation.capturedAt > existing.capturedAt) {
      latestByObserver.set(observation.observerKey, observation);
    }
  }
  return [...latestByObserver.values()];
}

function isSameAsnRegion(
  local: LocalProbeSummary,
  observation: NetworkAggregateObservation,
): boolean {
  return (
    local.asn !== undefined &&
    local.subdivisionCode !== undefined &&
    observation.asn === local.asn &&
    observation.subdivisionCode === local.subdivisionCode
  );
}

function aggregateScope(
  observations: readonly NetworkAggregateObservation[],
  nowMs: number,
  config: NetworkAggregationConfig,
): ScopeAggregate {
  let weightedSuccess = 0;
  let weightedFailure = 0;
  const observerKeys = new Set<string>();
  const asns = new Set<number>();
  const regions = new Set<string>();
  const countries = new Set<string>();
  const latencies: number[] = [];

  for (const observation of observations) {
    const ageSeconds = (nowMs - Date.parse(observation.capturedAt)) / 1_000;
    const weight = recencyWeight(ageSeconds, config.recencyTauSeconds);
    if (observation.outcome === 'ok') weightedSuccess += weight;
    else if (!['unknown', 'blocked'].includes(observation.outcome)) weightedFailure += weight;
    else continue;

    observerKeys.add(observation.observerKey);
    if (observation.asn !== undefined) asns.add(observation.asn);
    if (observation.subdivisionCode !== undefined) regions.add(observation.subdivisionCode);
    if (observation.countryCode !== undefined) countries.add(observation.countryCode);
    if (observation.medianLatencyMs !== undefined) latencies.push(observation.medianLatencyMs);
  }

  const failureEstimate = (1 + weightedFailure) / (2 + weightedSuccess + weightedFailure);
  const independentObservers = observerKeys.size;
  const enoughForStatus = independentObservers >= config.minRegionalObservers;
  return {
    status: !enoughForStatus
      ? 'insufficient_evidence'
      : failureEstimate > config.regionalFailureThreshold
        ? 'elevated_failure'
        : 'normal',
    independentObservers,
    failureEstimate,
    sampleWindowSeconds: config.liveWindowSeconds,
    asnCount: asns.size,
    regionCount: regions.size,
    countryCount: countries.size,
    ...(latencies.length === 0 ? {} : { medianLatencyMs: median(latencies) }),
  };
}

function isDegraded(
  local: LocalProbeSummary,
  globalAggregate: ScopeAggregate,
  config: NetworkAggregationConfig,
): boolean {
  return (
    local.medianLatencyMs !== undefined &&
    local.medianLatencyMs >= config.degradedLocalLatencyMs &&
    globalAggregate.independentObservers >= config.minRegionalObservers &&
    globalAggregate.medianLatencyMs !== undefined &&
    globalAggregate.medianLatencyMs <= config.degradedPeerLatencyMs
  );
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}
