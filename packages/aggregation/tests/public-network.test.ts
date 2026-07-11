import { describe, expect, it } from 'vitest';

import { aggregatePublicNetworkEvidence, type NetworkAggregateObservation } from '../src/index.js';

const now = new Date('2026-07-11T04:00:00.000Z');

function observation(
  index: number,
  outcome: NetworkAggregateObservation['outcome'],
): NetworkAggregateObservation {
  return {
    observerKey: `observer-${index}`,
    capturedAt: '2026-07-11T03:59:30.000Z',
    expiresAt: '2026-07-11T04:04:30.000Z',
    countryCode: index % 2 === 0 ? 'KR' : 'JP',
    subdivisionCode: index % 3 === 0 ? 'KR-11' : index % 3 === 1 ? 'JP-13' : 'KR-26',
    asn: 64_500 + (index % 3),
    outcome,
    attemptCount: 3,
    successCount: outcome === 'ok' ? 3 : 0,
  };
}

describe('aggregatePublicNetworkEvidence', () => {
  it('does not infer a broad status from one observer', () => {
    const result = aggregatePublicNetworkEvidence([observation(1, 'timeout')], now);

    expect(result.status).toBe('insufficient_evidence');
    expect(result.independentObservers).toBe(1);
  });

  it('reports elevated failure only after sample and diversity gates pass', () => {
    const observations = Array.from({ length: 20 }, (_, index) =>
      observation(index, index < 15 ? 'timeout' : 'ok'),
    );
    const result = aggregatePublicNetworkEvidence(observations, now);

    expect(result.status).toBe('elevated_failure');
    expect(result.coverage.asnCount).toBe(3);
    expect(result.coverage.regionCount).toBe(3);
  });

  it('deduplicates the observer before applying evidence gates', () => {
    const duplicates = Array.from({ length: 30 }, (_, index) => ({
      ...observation(index, 'timeout'),
      observerKey: 'same-observer',
    }));
    const result = aggregatePublicNetworkEvidence(duplicates, now);

    expect(result.status).toBe('insufficient_evidence');
    expect(result.independentObservers).toBe(1);
  });
});
