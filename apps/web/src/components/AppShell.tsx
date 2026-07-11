import type { ReactNode } from 'react';

import type { CopyKey } from '../i18n.js';
import type { Language } from '@nowproof/local-vault';

export type AppRoute = 'overview' | 'network' | 'nearby' | 'privacy';

const routes: readonly {
  readonly id: AppRoute;
  readonly copyKey: CopyKey;
  readonly marker: string;
}[] = [
  { id: 'overview', copyKey: 'overview', marker: '01' },
  { id: 'network', copyKey: 'network', marker: '02' },
  { id: 'nearby', copyKey: 'nearby', marker: '03' },
  { id: 'privacy', copyKey: 'privacy', marker: '04' },
];

export function AppShell({
  route,
  language,
  onLanguageChange,
  t,
  children,
}: {
  readonly route: AppRoute;
  readonly language: Language;
  readonly onLanguageChange: (language: Language) => void;
  readonly t: (key: CopyKey) => string;
  readonly children: ReactNode;
}) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        {language === 'ko' ? '본문으로 건너뛰기' : 'Skip to content'}
      </a>
      <aside className="app-rail">
        <header className="brand-lockup">
          <a href="#/overview" aria-label="NowProof home">
            <span className="brand-mark" aria-hidden="true">
              NP
            </span>
            <span>
              <strong>NowProof</strong>
              <small>{t('productTagline')}</small>
            </span>
          </a>
          <span className="preview-label">{t('developerPreview')}</span>
        </header>

        <nav aria-label={language === 'ko' ? '주요 메뉴' : 'Primary'}>
          <ul>
            {routes.map((item) => (
              <li key={item.id}>
                <a href={`#/${item.id}`} aria-current={route === item.id ? 'page' : undefined}>
                  <span aria-hidden="true">{item.marker}</span>
                  {t(item.copyKey)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="rail-meta">
          <label htmlFor="language-select">{t('language')}</label>
          <select
            id="language-select"
            value={language}
            onChange={(event) => onLanguageChange(event.currentTarget.value as Language)}
          >
            <option value="ko">{t('korean')}</option>
            <option value="en">{t('english')}</option>
          </select>
          <p>{t('evidenceWarning')}</p>
        </div>
      </aside>

      <main id="main-content" tabIndex={-1}>
        {children}
        <footer className="site-footer">
          <p>{t('evidenceWarning')}</p>
          <p>{t('workingTitleNotice')}</p>
        </footer>
      </main>
    </div>
  );
}
