import { useState, type SyntheticEvent } from 'react';

import type { CopyKey } from '../i18n.js';
import { submitWitness } from '../lib/api.js';
import { verifyCurrentPosition, type GeofenceResult } from '../lib/geofence.js';
import type { ObservationReceipt } from '@nowproof/local-vault';
import type { PhysicalAsset } from '../lib/models.js';
import {
  prepareWitnessSubmission,
  type PreparedWitnessSubmission,
  type WitnessStateCode,
} from '../lib/observations.js';
import { PayloadPreview } from './PayloadPreview.js';
import { ShareToggle } from './ShareToggle.js';

type LocationState =
  | { readonly status: 'idle' }
  | { readonly status: 'checking' }
  | { readonly status: 'complete'; readonly result: GeofenceResult };

export function WitnessReportPanel({
  asset,
  registryVersion,
  installationEpochId,
  isSharingEnabled,
  onSharingChange,
  onStoreReceipt,
  onObservationAccepted,
  onClose,
  t,
}: {
  readonly asset: PhysicalAsset;
  readonly registryVersion: string;
  readonly installationEpochId: string;
  readonly isSharingEnabled: boolean;
  readonly onSharingChange: (enabled: boolean) => void;
  readonly onStoreReceipt: (receipt: ObservationReceipt) => Promise<void>;
  readonly onObservationAccepted: (subjectId: string) => Promise<void>;
  readonly onClose: () => void;
  readonly t: (key: CopyKey) => string;
}) {
  const [stateCode, setStateCode] = useState<WitnessStateCode>();
  const [location, setLocation] = useState<LocationState>({ status: 'idle' });
  const [prepared, setPrepared] = useState<PreparedWitnessSubmission>();
  const [submissionState, setSubmissionState] = useState<
    'idle' | 'submitting' | 'success' | 'error' | 'unknown'
  >('idle');

  async function checkLocation(): Promise<void> {
    setPrepared(undefined);
    setSubmissionState('idle');
    if (navigator.geolocation === undefined) {
      setLocation({
        status: 'complete',
        result: { ok: false, reason: 'position_unavailable' },
      });
      return;
    }
    setLocation({ status: 'checking' });
    setLocation({ status: 'complete', result: await verifyCurrentPosition(asset) });
  }

  async function preparePreview(): Promise<void> {
    if (stateCode === undefined || location.status !== 'complete' || !location.result.ok) return;
    setSubmissionState('idle');
    setPrepared(
      await prepareWitnessSubmission({
        asset,
        assetRegistryVersion: registryVersion,
        stateCode,
        accuracyBucket: location.result.accuracyBucket,
        installationEpochId,
      }),
    );
  }

  async function submit(event: SyntheticEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!isSharingEnabled || prepared === undefined || submissionState === 'submitting') return;
    setSubmissionState('submitting');
    const localReceipt: ObservationReceipt = {
      observationId: prepared.body.observation.observationId,
      subjectId: prepared.body.observation.subjectId,
      capturedAt: prepared.body.observation.capturedAt,
      expiresAt: prepared.body.observation.expiresAt,
      deleteToken: prepared.deleteToken,
      deliveryState: 'unknown',
    };
    try {
      // Persist the deletion capability before the network request. If the
      // response is lost after server acceptance, the user can still retract.
      await onStoreReceipt(localReceipt);
    } catch {
      setSubmissionState('error');
      return;
    }
    try {
      const accepted = await submitWitness(
        asset.id,
        prepared.body,
        prepared.headers['Idempotency-Key'],
      );
      await onStoreReceipt({
        observationId: accepted.observationId,
        subjectId: accepted.subjectId,
        capturedAt: prepared.body.observation.capturedAt,
        expiresAt: prepared.body.observation.expiresAt,
        deleteToken: prepared.deleteToken,
        deliveryState: 'accepted',
      });
      await onObservationAccepted(accepted.subjectId);
      setSubmissionState('success');
    } catch {
      setSubmissionState('unknown');
    }
  }

  return (
    <section className="report-panel" aria-labelledby={`report-title-${asset.id}`}>
      <header>
        <div>
          <span className="eyebrow">STRUCTURED / 30 MIN TTL</span>
          <h3 id={`report-title-${asset.id}`}>{asset.displayName}</h3>
        </div>
        <button className="button button--quiet" type="button" onClick={onClose}>
          {t('closeReport')}
        </button>
      </header>

      <form onSubmit={(event) => void submit(event)}>
        <fieldset>
          <legend>{t('reportStepState')}</legend>
          <div className="state-options">
            {(
              [
                ['working', 'working'],
                ['broken', 'broken'],
                ['unable_to_verify', 'unableToVerify'],
              ] as const
            ).map(([value, copyKey]) => (
              <label key={value}>
                <input
                  type="radio"
                  name={`state-${asset.id}`}
                  value={value}
                  checked={stateCode === value}
                  onChange={() => {
                    setStateCode(value);
                    setPrepared(undefined);
                    setSubmissionState('idle');
                  }}
                />
                <span>{t(copyKey)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="report-step">
          <h4>{t('reportStepLocation')}</h4>
          <button
            className="button button--secondary"
            type="button"
            onClick={() => void checkLocation()}
            disabled={location.status === 'checking'}
          >
            {location.status === 'checking' ? t('checkingLocation') : t('checkLocation')}
          </button>
          {location.status === 'complete' ? (
            <p className={`inline-notice ${location.result.ok ? 'inline-notice--success' : ''}`}>
              {locationMessage(location.result, t)}
            </p>
          ) : null}
        </div>

        <div className="report-step">
          <h4>{t('reportStepPreview')}</h4>
          <button
            className="button button--secondary"
            type="button"
            onClick={() => void preparePreview()}
            disabled={
              stateCode === undefined || location.status !== 'complete' || !location.result.ok
            }
          >
            {t('preparePreview')}
          </button>
          {prepared === undefined ? null : (
            <PayloadPreview
              title={t('payloadPreview')}
              note={t('payloadExcluded')}
              payload={prepared.preview}
            />
          )}
        </div>

        <ShareToggle isEnabled={isSharingEnabled} onChange={onSharingChange} t={t} />

        <div className="submit-row">
          <button
            className="button button--primary"
            type="submit"
            disabled={
              prepared === undefined || !isSharingEnabled || submissionState === 'submitting'
            }
          >
            {submissionState === 'submitting' ? t('submitting') : t('submitWitness')}
          </button>
          <p className="submit-status" aria-live="polite">
            {submissionState === 'success'
              ? t('submitSuccess')
              : submissionState === 'unknown'
                ? t('submitUnknown')
                : submissionState === 'error'
                  ? t('submitError')
                  : ''}
          </p>
        </div>
      </form>
    </section>
  );
}

function locationMessage(result: GeofenceResult, t: (key: CopyKey) => string): string {
  if (result.ok) return t('locationVerified');
  switch (result.reason) {
    case 'permission_denied':
      return t('locationPermissionDenied');
    case 'outside_geofence':
      return t('locationOutside');
    case 'accuracy_too_low':
      return t('locationAccuracyLow');
    case 'position_unavailable':
    case 'timeout':
      return t('locationUnavailable');
  }
}
