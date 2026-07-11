import type { CopyKey } from '../i18n.js';

export function LoadingState({ t }: { readonly t: (key: CopyKey) => string }) {
  return (
    <div className="page-state" role="status">
      <span className="loading-mark" aria-hidden="true" />
      <p>{t('loading')}</p>
    </div>
  );
}

export function ErrorState({
  t,
  onRetry,
}: {
  readonly t: (key: CopyKey) => string;
  readonly onRetry: () => void;
}) {
  return (
    <div className="page-state page-state--error" role="alert">
      <p>{t('unavailable')}</p>
      <button className="button button--secondary" type="button" onClick={onRetry}>
        {t('retry')}
      </button>
    </div>
  );
}
