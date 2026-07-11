import { useCallback, useEffect, useState } from 'react';

import { EvidenceLane, EvidenceLedger, Fact } from '../components/EvidenceLedger.js';
import { ErrorState, LoadingState } from '../components/PageState.js';
import { StatusLabel } from '../components/StatusLabel.js';
import type { CopyKey } from '../i18n.js';
import { getAssetRegistry, getServiceStatus } from '../lib/api.js';
import type { Language } from '@nowproof/local-vault';
import type { AssetRegistry, ServiceStatusResponse } from '../lib/models.js';
import { networkPresentation } from '../lib/presentation.js';
import { formatTimestamp } from '../lib/time.js';

export function OverviewPage({
  language,
  t,
}: {
  readonly language: Language;
  readonly t: (key: CopyKey) => string;
}) {
  const [data, setData] = useState<{
    readonly service: ServiceStatusResponse;
    readonly assets: AssetRegistry;
  }>();
  const [hasError, setHasError] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    setHasError(false);
    try {
      const [service, assets] = await Promise.all([
        getServiceStatus(signal),
        getAssetRegistry(signal),
      ]);
      setData({ service, assets });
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

  const network =
    data === undefined ? undefined : networkPresentation(data.service.snapshot.status, t);

  return (
    <div className="page">
      <header className="page-header">
        <span className="eyebrow">NOW / P0</span>
        <h1>{t('overviewTitle')}</h1>
        <p>{t('overviewIntro')}</p>
      </header>

      {hasError ? (
        <ErrorState t={t} onRetry={() => void load()} />
      ) : data === undefined || network === undefined ? (
        <LoadingState t={t} />
      ) : (
        <EvidenceLedger>
          <EvidenceLane
            eyebrow="SOURCE"
            title={t('sourceLane')}
            status={<StatusLabel tone="unknown" label={t('sourceStatus')} />}
            description={t('sourceDescription')}
          />
          <EvidenceLane
            eyebrow="NETWORK"
            title={data.service.service.displayName}
            status={<StatusLabel tone={network.tone} label={network.label} />}
            description={t('networkDisclaimer')}
            facts={
              <>
                <Fact label={t('sample')} value={data.service.snapshot.independentObservers} />
                <Fact
                  label={t('observedAt')}
                  value={
                    <time dateTime={data.service.snapshot.computedAt}>
                      {formatTimestamp(data.service.snapshot.computedAt, language)}
                    </time>
                  }
                />
                <Fact
                  label={t('validUntil')}
                  value={
                    <time dateTime={data.service.snapshot.validUntil}>
                      {formatTimestamp(data.service.snapshot.validUntil, language)}
                    </time>
                  }
                />
              </>
            }
            action={
              <a className="button button--secondary" href="#/network">
                {t('openNetwork')}
              </a>
            }
          />
          <EvidenceLane
            eyebrow="WITNESS"
            title={t('nearbyLane')}
            status={
              <StatusLabel
                tone="unknown"
                label={`${data.assets.assets.length} ${language === 'ko' ? '개 합성 자산' : 'synthetic assets'}`}
              />
            }
            description={data.assets.notice[language]}
            facts={
              <Fact
                label={language === 'ko' ? '레지스트리 버전' : 'Registry version'}
                value={<code>{data.assets.registryVersion}</code>}
              />
            }
            action={
              <a className="button button--secondary" href="#/nearby">
                {t('openNearby')}
              </a>
            }
          />
        </EvidenceLedger>
      )}
    </div>
  );
}
