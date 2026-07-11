import { useCallback, useEffect, useState } from 'react';

import { ErrorState, LoadingState } from '../components/PageState.js';
import { StatusLabel } from '../components/StatusLabel.js';
import { WitnessReportPanel } from '../components/WitnessReportPanel.js';
import type { CopyKey } from '../i18n.js';
import { getAssetRegistry, getAssetStatus } from '../lib/api.js';
import type { Language, ObservationReceipt } from '@nowproof/local-vault';
import type { AssetRegistry, AssetStatusResponse, PhysicalAsset } from '../lib/models.js';
import { stateLabel, witnessPresentation } from '../lib/presentation.js';
import { formatTimestamp } from '../lib/time.js';

export function NearbyPage({
  language,
  installationEpochId,
  isSharingEnabled,
  onSharingChange,
  onReceipt,
  t,
}: {
  readonly language: Language;
  readonly installationEpochId: string;
  readonly isSharingEnabled: boolean;
  readonly onSharingChange: (enabled: boolean) => void;
  readonly onReceipt: (receipt: ObservationReceipt) => Promise<void>;
  readonly t: (key: CopyKey) => string;
}) {
  const [registry, setRegistry] = useState<AssetRegistry>();
  const [statuses, setStatuses] = useState<ReadonlyMap<string, AssetStatusResponse>>(new Map());
  const [selectedAsset, setSelectedAsset] = useState<PhysicalAsset>();
  const [hasError, setHasError] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setHasError(false);
    try {
      const nextRegistry = await getAssetRegistry(signal);
      const results = await Promise.allSettled(
        nextRegistry.assets.map(
          async (asset) => [asset.id, await getAssetStatus(asset.id, signal)] as const,
        ),
      );
      setRegistry(nextRegistry);
      setStatuses(
        new Map(results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))),
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setHasError(true);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function storeReceipt(receipt: ObservationReceipt): Promise<void> {
    await onReceipt(receipt);
  }

  async function refreshAcceptedAsset(subjectId: string): Promise<void> {
    const status = await getAssetStatus(subjectId);
    setStatuses((current) => new Map(current).set(subjectId, status));
  }

  return (
    <div className="page">
      <header className="page-header">
        <span className="eyebrow">WITNESS / 30 MIN</span>
        <h1>{t('nearbyTitle')}</h1>
        <p>{t('nearbyIntro')}</p>
      </header>

      {hasError ? (
        <ErrorState t={t} onRetry={() => void load()} />
      ) : registry === undefined ? (
        <LoadingState t={t} />
      ) : (
        <>
          <p className="synthetic-banner">{registry.notice[language] || t('syntheticNotice')}</p>
          <section className="asset-ledger" aria-label={t('nearbyTitle')}>
            {registry.assets.map((asset, index) => {
              const status = statuses.get(asset.id);
              const presentation =
                status === undefined
                  ? { label: t('witnessUnknown'), tone: 'unknown' as const }
                  : witnessPresentation(status.witness.status, t);
              return (
                <article className="asset-row" key={asset.id}>
                  <div className="asset-row__index" aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </div>
                  <div className="asset-row__main">
                    <div className="asset-row__heading">
                      <div>
                        <span className="eyebrow">{asset.parentPlaceName}</span>
                        <h2>{asset.displayName}</h2>
                      </div>
                      <StatusLabel tone={presentation.tone} label={presentation.label} />
                    </div>
                    <dl className="asset-facts">
                      <div>
                        <dt>{language === 'ko' ? '관찰 상태' : 'Observed state'}</dt>
                        <dd>{stateLabel(status?.witness.stateCode, t)}</dd>
                      </div>
                      <div>
                        <dt>{t('sample')}</dt>
                        <dd>{status?.witness.independentObservers ?? 0}</dd>
                      </div>
                      <div>
                        <dt>{t('observedAt')}</dt>
                        <dd>
                          {status?.witness.lastObservedAt === undefined ? (
                            '—'
                          ) : (
                            <time dateTime={status.witness.lastObservedAt}>
                              {formatTimestamp(status.witness.lastObservedAt, language)}
                            </time>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('validUntil')}</dt>
                        <dd>
                          {status?.witness.validUntil === undefined ? (
                            '—'
                          ) : (
                            <time dateTime={status.witness.validUntil}>
                              {formatTimestamp(status.witness.validUntil, language)}
                            </time>
                          )}
                        </dd>
                      </div>
                    </dl>
                    <button
                      className="button button--secondary"
                      type="button"
                      onClick={() => setSelectedAsset(asset)}
                    >
                      {t('reportObservation')}
                    </button>
                    {selectedAsset?.id === asset.id ? (
                      <WitnessReportPanel
                        key={asset.id}
                        asset={asset}
                        registryVersion={registry.registryVersion}
                        installationEpochId={installationEpochId}
                        isSharingEnabled={isSharingEnabled}
                        onSharingChange={onSharingChange}
                        onStoreReceipt={storeReceipt}
                        onObservationAccepted={refreshAcceptedAsset}
                        onClose={() => setSelectedAsset(undefined)}
                        t={t}
                      />
                    ) : null}
                  </div>
                </article>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
