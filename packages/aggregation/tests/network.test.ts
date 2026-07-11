import { describe, expect, it } from 'vitest';

import {
  aggregateNetworkStatus,
  recencyWeight,
  type LocalProbeSummary,
  type NetworkAggregateObservation,
} from '../src/index.js';

const now = new Date('2026-07-11T02:00:00.000Z');

const localFailure: LocalProbeSummary = {
  outcome: 'timeout',
  attemptCount: 3,
  successCount: 0,
  countryCode: 'KR',
  subdivisionCode: 'KR-11',
  asn: 64500,
};

const localSuccess: LocalProbeSummary = {
  ...localFailure,
  outcome: 'ok',
  successCount: 3,
};

function observation(
  observerKey: string,
  outcome: NetworkAggregateObservation['outcome'],
  changes: Partial<NetworkAggregateObservation> = {},
): NetworkAggregateObservation {
  return {
    observerKey,
    capturedAt: '2026-07-11T01:59:30.000Z',
    expiresAt: '2026-07-11T02:04:30.000Z',
    countryCode: 'KR',
    subdivisionCode: 'KR-11',
    asn: 64500,
    outcome,
    attemptCount: 3,
    successCount: outcome === 'ok' ? 3 : 0,
    ...changes,
  };
}

describe('network aggregation', () => {
  it('weights recent observations more heavily', () => {
    expect(recencyWeight(10)).toBeGreaterThan(recencyWeight(120));
    expect(recencyWeight(120)).toBeGreaterThan(recencyWeight(300));
  });

  it('returns the local success without pretending peer data exists', () => {
    const snapshot = aggregateNetworkStatus(localSuccess, [], now);
    expect(snapshot.status).toBe('reachable_local');
    expect(snapshot.scopes.global.status).toBe('insufficient_evidence');
  });

  it('does not call two failing observers a widespread outage', () => {
    const snapshot = aggregateNetworkStatus(
      localFailure,
      [observation('observer-a', 'timeout'), observation('observer-b', 'timeout')],
      now,
    );
    expect(snapshot.status).toBe('insufficient_evidence');
    expect(snapshot.status).not.toBe('widespread_likely');
  });

  it('caps one installation to its latest observation in the live window', () => {
    const repeated = Array.from({ length: 20 }, (_, index) =>
      observation('same-observer', 'timeout', {
        capturedAt: `2026-07-11T01:59:${String(index).padStart(2, '0')}.000Z`,
      }),
    );
    const snapshot = aggregateNetworkStatus(localFailure, repeated, now);
    expect(snapshot.scopes.global.independentObservers).toBe(1);
    expect(snapshot.status).toBe('insufficient_evidence');
  });

  it('identifies elevated failure in the same ASN-region while other networks are normal', () => {
    const sameNetwork = Array.from({ length: 5 }, (_, index) =>
      observation(`same-${index}`, 'timeout'),
    );
    const otherNetworks = Array.from({ length: 12 }, (_, index) =>
      observation(`other-${index}`, 'ok', {
        subdivisionCode: 'KR-26',
        asn: 64600 + index,
      }),
    );
    const snapshot = aggregateNetworkStatus(localFailure, [...sameNetwork, ...otherNetworks], now);
    expect(snapshot.status).toBe('regional_or_isp_likely');
    expect(snapshot.scopes.sameAsnRegion.independentObservers).toBe(5);
  });

  it('requires observer and network diversity for a widespread signal', () => {
    const peers = Array.from({ length: 20 }, (_, index) =>
      observation(`observer-${index}`, 'timeout', {
        countryCode: index < 10 ? 'KR' : 'JP',
        subdivisionCode: `KR-${10 + (index % 4)}`,
        asn: 64500 + (index % 4),
      }),
    );
    const snapshot = aggregateNetworkStatus(localFailure, peers, now);
    expect(snapshot.status).toBe('widespread_likely');
    expect(snapshot.scopes.global.asnCount).toBe(4);
  });

  it('can show degraded local latency without calling the service down', () => {
    const peers = Array.from({ length: 5 }, (_, index) =>
      observation(`observer-${index}`, 'ok', { medianLatencyMs: 400 }),
    );
    const snapshot = aggregateNetworkStatus(
      { ...localSuccess, medianLatencyMs: 2_500 },
      peers,
      now,
    );
    expect(snapshot.status).toBe('degraded');
  });

  it('excludes unknown, blocked, quarantined, and expired rows from evidence counts', () => {
    const peers = [
      observation('unknown', 'unknown'),
      observation('blocked', 'blocked'),
      observation('quarantined', 'timeout', { quarantined: true }),
      observation('expired', 'timeout', { expiresAt: '2026-07-11T01:59:59.000Z' }),
    ];
    const snapshot = aggregateNetworkStatus(localFailure, peers, now);
    expect(snapshot.scopes.global.independentObservers).toBe(0);
    expect(snapshot.status).toBe('insufficient_evidence');
  });

  it('keeps an indeterminate local browser failure unknown', () => {
    const snapshot = aggregateNetworkStatus(
      { ...localFailure, outcome: 'unknown' },
      Array.from({ length: 20 }, (_, index) => observation(`observer-${index}`, 'timeout')),
      now,
    );
    expect(snapshot.status).toBe('unknown');
  });
});
