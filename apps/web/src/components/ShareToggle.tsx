import type { CopyKey } from '../i18n.js';

export function ShareToggle({
  isEnabled,
  onChange,
  t,
}: {
  readonly isEnabled: boolean;
  readonly onChange: (next: boolean) => void;
  readonly t: (key: CopyKey) => string;
}) {
  return (
    <div className="share-control">
      <div>
        <strong>{t('sharingTitle')}</strong>
        <p>{isEnabled ? t('sharingOn') : t('sharingOff')}</p>
      </div>
      <label className="switch-control">
        <span className="sr-only">{t('sharingTitle')}</span>
        <input
          type="checkbox"
          checked={isEnabled}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
        <span aria-hidden="true" className="switch-control__track">
          <span className="switch-control__thumb" />
        </span>
      </label>
    </div>
  );
}
