import { describe, expect, it } from 'vitest';

import { evaluateGeofence } from '../src/lib/geofence.js';

const asset = { latitude: 0, longitude: 0, geofenceRadiusMeters: 75 };

describe('client-only geofence', () => {
  it('accepts an overlapping accuracy circle and returns only a bucket', () => {
    const result = evaluateGeofence(0.0007, 0, 10, asset);

    expect(result).toEqual({ ok: true, accuracyBucket: 'under_20m' });
    expect(JSON.stringify(result)).not.toContain('latitude');
    expect(JSON.stringify(result)).not.toContain('longitude');
  });

  it('rejects a device outside the registered geofence', () => {
    expect(evaluateGeofence(0.01, 0, 5, asset)).toEqual({
      ok: false,
      reason: 'outside_geofence',
    });
  });

  it('rejects an accuracy circle too broad for the configured geofence', () => {
    expect(evaluateGeofence(0, 0, 151, asset)).toEqual({
      ok: false,
      reason: 'accuracy_too_low',
    });
  });
});
