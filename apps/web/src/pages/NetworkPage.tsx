import { useCallback, useEffect, useState } from 'react';

import { EvidenceLane, EvidenceLedger, Fact } from '../components/EvidenceLedger.js';
import { ErrorState, LoadingState } from '../components/PageState.js';
import { StatusLabel } from '../components/StatusLabel.js';
import type { CopyKey } from '../i18n.js';
import { getServiceStatus } from '../lib/api.js';
import type { Language } from '@nowproof/local-vault';
import type { ServiceStatusResponse } from '../lib/models.js';
import { networkPresentation } from '../lib/presentation.js';
import { formatPercent, formatTimestamp } from '../lib/time.js';

export function NetworkPage({
  language,
  t,
}: {
  readonly language: Language;
  readonly t: (key: CopyKey) => string;
}) {
  const [data, setData] = useState<ServiceStatusResponse>();
  const [hasError, setHasError] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    setHasError(false);
    setIsRefreshing(true);
    try {
      setData(await getServiceStatus(signal));
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setHasError(true);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const presentation =
    data === undefined ? undefined : networkPresentation(data.snapshot.status, t);

  return (
    <div className="page">
      <header className="page-header page-header--with-action">
        <div>
          <span className="eyebrow">NETWORK / 5 MIN</span>
          <h1>{t('networkTitle')}</h1>
          <p>{t('networkIntro')}</p>
        </div>
        <button
          className="button button--secondary"
          type="button"
          onClick={() => void load()}
          disabled={isRefreshing}
        >
          {t('refresh')}
        </button>
      </header>

      {hasError ? (
        <ErrorState t={t} onRetry={() => void load()} />
      ) : data === undefined || presentation === undefined ? (
        <LoadingState t={t} />
      ) : (
        <EvidenceLedger>
          <EvidenceLane
            eyebrow={data.service.slug}
            title={data.service.displayName}
            status={<StatusLabel tone={presentation.tone} label={presentation.label} />}
            description={t('networkDisclaimer')}
            facts={
              <>
                <Fact label={t('sample')} value={data.snapshot.independentObservers} />
                <Fact
                  label={t('estimatedFailure')}
                  value={formatPercent(data.snapshot.failureEstimate, language)}
                />
                <Fact
                  label={t('observedAt')}
                  value={
                    <time dateTime={data.snapshot.computedAt}>
                      {formatTimestamp(data.snapshot.computedAt, language)}
                    </time>
                  }
                />
                <Fact
                  label={t('validUntil')}
                  value={
                    <time dateTime={data.snapshot.validUntil}>
                      {formatTimestamp(data.snapshot.validUntil, language)}
                    </time>
                  }
                />
              </>
            }
          />
          <EvidenceLane
            eyebrow="COVERAGE"
            title={language === 'ko' ? '관찰 범위' : 'Observed scope'}
            status={<StatusLabel tone="unknown" label={t('scope')} />}
            description={
              language === 'ko'
                ? '표본 수뿐 아니라 네트워크와 지역 다양성 기준을 모두 충족해야 강한 문구를 표시합니다.'
                : 'Stronger wording requires both sample size and network and geographic diversity.'
            }
            facts={
              <>
                <Fact label={t('networks')} value={data.snapshot.coverage.asnCount} />
                <Fact label={t('regions')} value={data.snapshot.coverage.regionCount} />
                <Fact label={t('countries')} value={data.snapshot.coverage.countryCount} />
                <Fact label={t('agreement')} value={data.snapshot.agreement} />
              </>
            }
          />
        </EvidenceLedger>
      )}
    </div>
  );
}
