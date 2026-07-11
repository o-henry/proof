import { useState } from 'react';

import { ShareToggle } from '../components/ShareToggle.js';
import type { CopyKey } from '../i18n.js';
import { retractObservation } from '../lib/api.js';
import {
  clearLocalData,
  exportSafeLocalData,
  removeReceipt,
  rotateInstallationEpochId,
  type Language,
  type ObservationReceipt,
} from '@nowproof/local-vault';
import { formatTimestamp } from '../lib/time.js';

export function PrivacyPage({
  language,
  isSharingEnabled,
  onSharingChange,
  receipts,
  onReceiptsChange,
  onLocalDataCleared,
  onInstallationIdRotated,
  t,
}: {
  readonly language: Language;
  readonly isSharingEnabled: boolean;
  readonly onSharingChange: (enabled: boolean) => void;
  readonly receipts: readonly ObservationReceipt[];
  readonly onReceiptsChange: (receipts: readonly ObservationReceipt[]) => void;
  readonly onLocalDataCleared: () => Promise<void>;
  readonly onInstallationIdRotated: () => Promise<void>;
  readonly t: (key: CopyKey) => string;
}) {
  const [message, setMessage] = useState('');
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [retractingId, setRetractingId] = useState<string>();

  async function exportData(): Promise<void> {
    try {
      const source = JSON.stringify(await exportSafeLocalData(), null, 2);
      const url = URL.createObjectURL(new Blob([source], { type: 'application/json' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `nowproof-local-export-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      setMessage(t('exportNote'));
    } catch {
      setMessage(t('actionError'));
    }
  }

  async function rotateId(): Promise<void> {
    try {
      await rotateInstallationEpochId();
      await onInstallationIdRotated();
      setMessage(t('rotateSuccess'));
    } catch {
      setMessage(t('actionError'));
    }
  }

  async function deleteLocalData(): Promise<void> {
    try {
      await clearLocalData();
      await onLocalDataCleared();
      setIsConfirmingDelete(false);
      setMessage(t('deleteSuccess'));
    } catch {
      setMessage(t('actionError'));
    }
  }

  async function retract(receipt: ObservationReceipt): Promise<void> {
    setRetractingId(receipt.observationId);
    setMessage('');
    try {
      await retractObservation(receipt.observationId, receipt.deleteToken);
      await removeReceipt(receipt.observationId);
      onReceiptsChange(
        receipts.filter((candidate) => candidate.observationId !== receipt.observationId),
      );
      setMessage(t('retractSuccess'));
    } catch {
      setMessage(t('actionError'));
    } finally {
      setRetractingId(undefined);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <span className="eyebrow">LOCAL FIRST / ZERO ANALYTICS</span>
        <h1>{t('privacyTitle')}</h1>
        <p>{t('privacyIntro')}</p>
      </header>

      <section className="privacy-section">
        <ShareToggle isEnabled={isSharingEnabled} onChange={onSharingChange} t={t} />
      </section>

      <section className="privacy-section privacy-grid">
        <div>
          <span className="eyebrow">DEVICE</span>
          <h2>{t('storedLocally')}</h2>
          <p>{t('localList')}</p>
        </div>
        <div>
          <span className="eyebrow">SERVER</span>
          <h2>{t('serverNeverStores')}</h2>
          <p>{t('serverNeverList')}</p>
        </div>
      </section>

      <section className="privacy-section action-list">
        <div className="action-list__row">
          <div>
            <h2>{t('rotateId')}</h2>
            <p>
              {language === 'ko'
                ? '기존 삭제 영수증은 유지됩니다.'
                : 'Existing deletion receipts remain available.'}
            </p>
          </div>
          <button
            className="button button--secondary"
            type="button"
            onClick={() => void rotateId()}
          >
            {t('rotateId')}
          </button>
        </div>
        <div className="action-list__row">
          <div>
            <h2>{t('exportData')}</h2>
            <p>{t('exportNote')}</p>
          </div>
          <button
            className="button button--secondary"
            type="button"
            onClick={() => void exportData()}
          >
            {t('exportData')}
          </button>
        </div>
        <div className="action-list__row action-list__row--danger">
          <div>
            <h2>{t('deleteLocal')}</h2>
            <p>
              {language === 'ko'
                ? '삭제 토큰도 사라지므로 서버 관찰을 나중에 철회할 수 없게 됩니다.'
                : 'Deletion tokens are removed, so server observations cannot be retracted later.'}
            </p>
          </div>
          {isConfirmingDelete ? (
            <div className="button-group">
              <button
                className="button button--danger"
                type="button"
                onClick={() => void deleteLocalData()}
              >
                {t('confirmDelete')}
              </button>
              <button
                className="button button--quiet"
                type="button"
                onClick={() => setIsConfirmingDelete(false)}
              >
                {t('cancel')}
              </button>
            </div>
          ) : (
            <button
              className="button button--danger"
              type="button"
              onClick={() => setIsConfirmingDelete(true)}
            >
              {t('deleteLocal')}
            </button>
          )}
        </div>
      </section>

      <section className="privacy-section receipts-section">
        <header>
          <span className="eyebrow">DELETE TOKENS / LOCAL ONLY</span>
          <h2>{t('receipts')}</h2>
        </header>
        {receipts.length === 0 ? (
          <p>{t('noReceipts')}</p>
        ) : (
          <ul className="receipt-list">
            {receipts.map((receipt) => (
              <li key={receipt.observationId}>
                <div>
                  <code>{receipt.observationId}</code>
                  <p>
                    <time dateTime={receipt.capturedAt}>
                      {formatTimestamp(receipt.capturedAt, language)}
                    </time>{' '}
                    · {receipt.deliveryState === 'accepted' ? t('fresh') : t('unknown')}
                  </p>
                </div>
                <button
                  className="button button--secondary"
                  type="button"
                  onClick={() => void retract(receipt)}
                  disabled={retractingId === receipt.observationId}
                >
                  {retractingId === receipt.observationId ? t('retracting') : t('retract')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="global-message" aria-live="polite">
        {message}
      </p>
    </div>
  );
}
