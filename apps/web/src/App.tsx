import { useCallback, useEffect, useMemo, useState } from 'react';

import { createRandomSecret } from '@nowproof/protocol/browser';

import { AppShell, type AppRoute } from './components/AppShell.js';
import { LoadingState } from './components/PageState.js';
import { translate, type CopyKey } from './i18n.js';
import {
  getOrCreateInstallationEpochId,
  getPreferences,
  listReceipts,
  savePreferences,
  saveReceipt,
  type Language,
  type LocalPreferences,
  type ObservationReceipt,
} from '@nowproof/local-vault';
import { NearbyPage } from './pages/NearbyPage.js';
import { NetworkPage } from './pages/NetworkPage.js';
import { OverviewPage } from './pages/OverviewPage.js';
import { PrivacyPage } from './pages/PrivacyPage.js';

const VALID_ROUTES: ReadonlySet<string> = new Set(['overview', 'network', 'nearby', 'privacy']);

export function App() {
  const route = useHashRoute();
  const [preferences, setPreferences] = useState<LocalPreferences>();
  const [installationEpochId, setInstallationEpochId] = useState<string>();
  const [receipts, setReceipts] = useState<readonly ObservationReceipt[]>([]);
  const [isVaultAvailable, setIsVaultAvailable] = useState(true);

  useEffect(() => {
    let isActive = true;
    void Promise.all([getPreferences(), getOrCreateInstallationEpochId(), listReceipts()])
      .then(([nextPreferences, nextInstallationEpochId, nextReceipts]) => {
        if (!isActive) return;
        setPreferences(nextPreferences);
        setInstallationEpochId(nextInstallationEpochId);
        setReceipts(nextReceipts);
      })
      .catch(() => {
        if (!isActive) return;
        const language: Language = navigator.language.toLowerCase().startsWith('ko') ? 'ko' : 'en';
        setPreferences({ sharingEnabled: false, language });
        setInstallationEpochId(createRandomSecret(24));
        setIsVaultAvailable(false);
      });
    return () => {
      isActive = false;
    };
  }, []);

  const language = preferences?.language ?? 'ko';
  const t = useCallback((key: CopyKey) => translate(language, key), [language]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  async function updatePreferences(next: LocalPreferences): Promise<void> {
    setPreferences(next);
    if (!isVaultAvailable) return;
    try {
      await savePreferences(next);
    } catch {
      setIsVaultAvailable(false);
      setPreferences({ ...next, sharingEnabled: false });
    }
  }

  function setLanguage(nextLanguage: Language): void {
    if (preferences === undefined) return;
    void updatePreferences({ ...preferences, language: nextLanguage });
  }

  function setSharing(isEnabled: boolean): void {
    if (preferences === undefined || !isVaultAvailable) return;
    void updatePreferences({ ...preferences, sharingEnabled: isEnabled });
  }

  async function storeReceipt(receipt: ObservationReceipt): Promise<void> {
    if (!isVaultAvailable) throw new Error('local vault unavailable');
    await saveReceipt(receipt);
    setReceipts((current) => {
      const filtered = current.filter(
        (candidate) => candidate.observationId !== receipt.observationId,
      );
      return [receipt, ...filtered];
    });
  }

  async function refreshInstallationId(): Promise<void> {
    setInstallationEpochId(await getOrCreateInstallationEpochId());
  }

  async function resetLocalState(): Promise<void> {
    const next: LocalPreferences = { sharingEnabled: false, language };
    await savePreferences(next);
    const nextInstallationEpochId = await getOrCreateInstallationEpochId();
    setPreferences(next);
    setReceipts([]);
    setInstallationEpochId(nextInstallationEpochId);
    setIsVaultAvailable(true);
  }

  const page = useMemo(() => {
    if (preferences === undefined || installationEpochId === undefined) {
      return <LoadingState t={t} />;
    }
    const shared = preferences.sharingEnabled && isVaultAvailable;
    switch (route) {
      case 'overview':
        return <OverviewPage language={language} t={t} />;
      case 'network':
        return <NetworkPage language={language} t={t} />;
      case 'nearby':
        return (
          <NearbyPage
            language={language}
            installationEpochId={installationEpochId}
            isSharingEnabled={shared}
            onSharingChange={setSharing}
            onReceipt={storeReceipt}
            t={t}
          />
        );
      case 'privacy':
        return (
          <PrivacyPage
            language={language}
            isSharingEnabled={shared}
            onSharingChange={setSharing}
            receipts={receipts}
            onReceiptsChange={setReceipts}
            onLocalDataCleared={resetLocalState}
            onInstallationIdRotated={refreshInstallationId}
            t={t}
          />
        );
    }
  }, [installationEpochId, isVaultAvailable, language, preferences, receipts, route, t]);

  return (
    <AppShell route={route} language={language} onLanguageChange={setLanguage} t={t}>
      {!isVaultAvailable ? (
        <p className="vault-warning" role="alert">
          {language === 'ko'
            ? '로컬 보안 저장소를 사용할 수 없어 공유 기능을 껐습니다. 조회는 계속 사용할 수 있습니다.'
            : 'Local secure storage is unavailable, so sharing is disabled. Browsing remains available.'}
        </p>
      ) : null}
      {page}
    </AppShell>
  );
}

function useHashRoute(): AppRoute {
  const [route, setRoute] = useState<AppRoute>(() => routeFromHash(window.location.hash));
  useEffect(() => {
    const onHashChange = () => setRoute(routeFromHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  return route;
}

function routeFromHash(hash: string): AppRoute {
  const candidate = hash.replace(/^#\/?/u, '').split('/')[0] ?? '';
  return VALID_ROUTES.has(candidate) ? (candidate as AppRoute) : 'overview';
}
