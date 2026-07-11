import type { PhysicalAsset } from './models.js';

const EARTH_RADIUS_METERS = 6_371_000;

export type LocationAccuracyBucket = 'under_20m' | '20_to_100m' | 'over_100m';

export type GeofenceResult =
  | { readonly ok: true; readonly accuracyBucket: LocationAccuracyBucket }
  | {
      readonly ok: false;
      readonly reason:
        | 'permission_denied'
        | 'position_unavailable'
        | 'timeout'
        | 'outside_geofence'
        | 'accuracy_too_low';
    };

export interface PublicAssetLocation {
  readonly latitude: number;
  readonly longitude: number;
  readonly geofenceRadiusMeters: number;
}

export function evaluateGeofence(
  userLatitude: number,
  userLongitude: number,
  accuracyMeters: number,
  asset: PublicAssetLocation,
): GeofenceResult {
  if (
    !Number.isFinite(userLatitude) ||
    !Number.isFinite(userLongitude) ||
    !Number.isFinite(accuracyMeters) ||
    accuracyMeters < 0
  ) {
    return { ok: false, reason: 'position_unavailable' };
  }
  const maximumUsableAccuracy = Math.max(100, asset.geofenceRadiusMeters * 2);
  if (accuracyMeters > maximumUsableAccuracy) {
    return { ok: false, reason: 'accuracy_too_low' };
  }
  const distanceMeters = haversineDistanceMeters(
    userLatitude,
    userLongitude,
    asset.latitude,
    asset.longitude,
  );
  if (distanceMeters > asset.geofenceRadiusMeters + accuracyMeters) {
    return { ok: false, reason: 'outside_geofence' };
  }
  return { ok: true, accuracyBucket: accuracyBucket(accuracyMeters) };
}

export function verifyCurrentPosition(
  asset: PhysicalAsset,
  geolocation: Geolocation = navigator.geolocation,
): Promise<GeofenceResult> {
  return new Promise((resolve) => {
    geolocation.getCurrentPosition(
      (position) => {
        // Exact coordinates exist only inside this callback and are reduced to
        // a bucket before resolving. They never enter app state or storage.
        resolve(
          evaluateGeofence(
            position.coords.latitude,
            position.coords.longitude,
            position.coords.accuracy,
            asset.location,
          ),
        );
      },
      (error) => {
        const reason =
          error.code === error.PERMISSION_DENIED
            ? 'permission_denied'
            : error.code === error.TIMEOUT
              ? 'timeout'
              : 'position_unavailable';
        resolve({ ok: false, reason });
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 10_000,
      },
    );
  });
}

function accuracyBucket(accuracyMeters: number): LocationAccuracyBucket {
  if (accuracyMeters < 20) return 'under_20m';
  if (accuracyMeters <= 100) return '20_to_100m';
  return 'over_100m';
}

function haversineDistanceMeters(
  firstLatitude: number,
  firstLongitude: number,
  secondLatitude: number,
  secondLongitude: number,
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(secondLatitude - firstLatitude);
  const longitudeDelta = toRadians(secondLongitude - firstLongitude);
  const firstLatitudeRadians = toRadians(firstLatitude);
  const secondLatitudeRadians = toRadians(secondLatitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitudeRadians) *
      Math.cos(secondLatitudeRadians) *
      Math.sin(longitudeDelta / 2) ** 2;
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
