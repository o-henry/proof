import { describe, expect, it } from 'vitest';

import { prepareWitnessSubmission } from '../src/lib/observations.js';
import type { PhysicalAsset } from '../src/lib/models.js';

const asset: PhysicalAsset = {
  id: 'pilot:demo-campus:elevator-a',
  schemaId: 'accessibility/elevator_status',
  displayName: 'Demo Elevator A',
  parentPlaceName: 'Synthetic Demo Campus',
  location: { latitude: 0, longitude: 0, geofenceRadiusMeters: 75 },
  publicLocationPrecision: 'building',
  status: 'active',
  metadata: { synthetic: true },
};

describe('witness payload preparation', () => {
  it('builds a 30-minute structured envelope without exact location or free text', async () => {
    const prepared = await prepareWitnessSubmission({
      asset,
      assetRegistryVersion: '2026-07-11.p0',
      stateCode: 'working',
      accuracyBucket: 'under_20m',
      installationEpochId: 'test-installation-epoch-0001',
      now: new Date('2026-07-11T04:00:00.000Z'),
    });

    expect(prepared.body.observation.expiresAt).toBe('2026-07-11T04:30:00.000Z');
    expect(prepared.body.observation.scope.physical).toEqual({
      assetId: asset.id,
      geofenceId: asset.id,
      locationAccuracyBucket: 'under_20m',
    });
    expect(prepared.body.observation.privacy).toMatchObject({
      containsExactLocation: false,
      containsFreeText: false,
      containsMedia: false,
    });
    expect(prepared.preview).not.toContain('"latitude"');
    expect(prepared.preview).not.toContain('"longitude"');
    expect(prepared.preview).not.toContain(prepared.deleteToken);
    expect(prepared.preview).toContain('deleteTokenHash');
  });
});
