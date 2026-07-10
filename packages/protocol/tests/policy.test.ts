import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  type NetworkProbeObservation,
  validateObservation,
  type HumanWitnessObservation,
} from '../src/index.js';

const now = new Date('2026-07-11T02:01:00.000Z');

function readFixture(name: string): unknown {
  return JSON.parse(
    readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'),
  ) as unknown;
}

function validNetwork(): NetworkProbeObservation {
  return structuredClone(readFixture('valid-network.json')) as NetworkProbeObservation;
}

function validWitness(): HumanWitnessObservation {
  return {
    schemaVersion: '1.0',
    observationId: 'fixture-witness-0001',
    subjectId: 'subject:elevator-a',
    kind: 'human_witness',
    capturedAt: '2026-07-11T02:00:00.000Z',
    expiresAt: '2026-07-11T02:30:00.000Z',
    scope: {
      physical: {
        assetId: 'pilot:station-a:elevator-1',
        geofenceId: 'station-a-elevator-1',
        locationAccuracyBucket: 'under_20m',
      },
    },
    value: {
      schemaId: 'accessibility/elevator_status',
      schemaVersion: '1.0',
      assetId: 'pilot:station-a:elevator-1',
      stateCode: 'working',
      verificationMethod: 'device_geofence',
    },
    evidence: [{ kind: 'geofence_verification' }],
    provenance: {
      observerClass: 'human',
      software: { name: 'nowproof-web', version: '0.1.0' },
      installationEpochId: 'fixture-install-witness-01',
    },
    privacy: {
      containsConversationText: false,
      containsPageContent: false,
      containsExactIp: false,
      containsExactLocation: false,
      containsFreeText: false,
      containsMedia: false,
      redactionsApplied: ['exact_location_discarded'],
    },
    visibility: 'aggregate',
    clientNonce: 'fixture-witness-nonce-01',
  };
}

describe('validateObservation', () => {
  it('accepts a valid minimal shared network observation', () => {
    expect(validateObservation(validNetwork(), { now })).toEqual({
      ok: true,
      value: validNetwork(),
    });
  });

  it('rejects exact IP fields and a dishonest privacy descriptor', () => {
    const result = validateObservation(readFixture('invalid-privacy.json'), { now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('NP_INVALID_OBSERVATION');
  });

  it('rejects kind/value mismatches at the runtime schema boundary', () => {
    const observation = validNetwork() as unknown as Record<string, unknown>;
    observation.kind = 'human_witness';
    const result = validateObservation(observation, { now });
    expect(result.ok).toBe(false);
  });

  it('rejects future observations beyond the clock-skew budget', () => {
    const observation = validNetwork();
    observation.capturedAt = '2026-07-11T02:04:01.000Z';
    observation.expiresAt = '2026-07-11T02:09:01.000Z';
    const result = validateObservation(observation, { now });
    expect(result).toMatchObject({ ok: false, code: 'NP_INVALID_OBSERVATION' });
  });

  it('rejects observations that expired before ingest', () => {
    const observation = validNetwork();
    observation.capturedAt = '2026-07-11T01:50:00.000Z';
    observation.expiresAt = '2026-07-11T01:55:00.000Z';
    expect(validateObservation(observation, { now })).toMatchObject({
      ok: false,
      code: 'NP_OBSERVATION_EXPIRED',
    });
  });

  it('allows expired observations when validating local history', () => {
    const observation = validNetwork();
    observation.visibility = 'local';
    delete observation.clientNonce;
    delete observation.provenance.installationEpochId;
    observation.capturedAt = '2026-07-11T01:50:00.000Z';
    observation.expiresAt = '2026-07-11T01:55:00.000Z';
    expect(validateObservation(observation, { now, context: 'local' }).ok).toBe(true);
  });

  it('enforces network TTL and attempt invariants', () => {
    const observation = validNetwork();
    observation.expiresAt = '2026-07-11T02:20:00.000Z';
    expect(validateObservation(observation, { now }).ok).toBe(false);

    const impossibleCounts = validNetwork();
    impossibleCounts.value.successCount = 4;
    expect(validateObservation(impossibleCounts, { now }).ok).toBe(false);
  });

  it('accepts a structured geofenced witness and rejects an unregistered state', () => {
    expect(validateObservation(validWitness(), { now }).ok).toBe(true);
    const observation = validWitness();
    observation.value.stateCode = 'maybe';
    expect(validateObservation(observation, { now }).ok).toBe(false);
  });

  it('does not expose an individual human report as public', () => {
    const observation = validWitness();
    observation.visibility = 'public';
    expect(validateObservation(observation, { now }).ok).toBe(false);
  });
});
