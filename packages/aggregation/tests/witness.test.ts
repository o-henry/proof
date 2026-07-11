import { describe, expect, it } from 'vitest';

import {
  aggregateWitnessStatus,
  witnessRecencyWeight,
  type WitnessAggregateObservation,
} from '../src/index.js';

const now = new Date('2026-07-11T02:00:00.000Z');

function report(
  observerKey: string,
  stateCode: string,
  changes: Partial<WitnessAggregateObservation> = {},
): WitnessAggregateObservation {
  return {
    observerKey,
    capturedAt: '2026-07-11T01:56:00.000Z',
    expiresAt: '2026-07-11T02:26:00.000Z',
    stateCode,
    verificationMethod: 'device_geofence',
    locationAccuracyBucket: 'under_20m',
    observerClass: 'human',
    ...changes,
  };
}

describe('witness aggregation', () => {
  it('weights newer reports more than older reports', () => {
    expect(witnessRecencyWeight(60)).toBeGreaterThan(witnessRecencyWeight(600));
  });

  it('marks one independent report as single_witness', () => {
    const snapshot = aggregateWitnessStatus([report('observer-a', 'working')], now);
    expect(snapshot).toMatchObject({
      status: 'single_witness',
      stateCode: 'working',
      independentObservers: 1,
      agreement: 'low',
    });
  });

  it('corroborates two independent matching reports', () => {
    const snapshot = aggregateWitnessStatus(
      [report('observer-a', 'broken'), report('observer-b', 'broken')],
      now,
    );
    expect(snapshot).toMatchObject({
      status: 'corroborated',
      stateCode: 'broken',
      independentObservers: 2,
      agreement: 'high',
    });
  });

  it('does not let one installation corroborate itself', () => {
    const snapshot = aggregateWitnessStatus(
      [
        report('observer-a', 'broken', { capturedAt: '2026-07-11T01:55:00.000Z' }),
        report('observer-a', 'broken', { capturedAt: '2026-07-11T01:59:00.000Z' }),
      ],
      now,
    );
    expect(snapshot.status).toBe('single_witness');
    expect(snapshot.independentObservers).toBe(1);
  });

  it('shows equally weighted opposing reports as conflicting', () => {
    const snapshot = aggregateWitnessStatus(
      [report('observer-a', 'working'), report('observer-b', 'broken')],
      now,
    );
    expect(snapshot.status).toBe('conflicting');
    expect(snapshot.agreement).toBe('conflicting');
  });

  it('lets a recent precise consensus outweigh one old imprecise report', () => {
    const snapshot = aggregateWitnessStatus(
      [
        report('observer-a', 'working'),
        report('observer-b', 'working'),
        report('observer-c', 'broken', {
          capturedAt: '2026-07-11T01:35:00.000Z',
          locationAccuracyBucket: 'over_100m',
        }),
      ],
      now,
    );
    expect(snapshot).toMatchObject({ status: 'corroborated', stateCode: 'working' });
  });

  it('expires all reports at their explicit TTL', () => {
    const snapshot = aggregateWitnessStatus(
      [report('observer-a', 'broken', { expiresAt: '2026-07-11T02:00:00.000Z' })],
      now,
    );
    expect(snapshot).toMatchObject({ status: 'expired', independentObservers: 0 });
  });

  it('keeps an official feed in a separate lane', () => {
    const official = report('official-feed', 'working', {
      observerClass: 'official_feed',
      verificationMethod: 'official_feed',
    });
    const snapshot = aggregateWitnessStatus([official], now);
    expect(snapshot).toMatchObject({ status: 'official_only', stateCode: 'working' });
    expect(snapshot.official).toMatchObject({ stateCode: 'working' });
  });

  it('does not let official data overwrite conflicting human evidence', () => {
    const official = report('official-feed', 'working', {
      observerClass: 'official_feed',
      verificationMethod: 'official_feed',
    });
    const snapshot = aggregateWitnessStatus(
      [official, report('observer-a', 'broken'), report('observer-b', 'broken')],
      now,
    );
    expect(snapshot).toMatchObject({ status: 'corroborated', stateCode: 'broken' });
    expect(snapshot.official).toMatchObject({ stateCode: 'working' });
  });

  it('excludes quarantined reports', () => {
    const snapshot = aggregateWitnessStatus(
      [report('observer-a', 'broken', { quarantined: true })],
      now,
    );
    expect(snapshot.status).toBe('expired');
  });
});
