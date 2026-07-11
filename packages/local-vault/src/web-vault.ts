import { createRandomSecret } from '@nowproof/protocol/browser';

// Browser storage is treated as an untrusted persistence boundary. Every
// record is narrowed again when read, even though this package wrote it.

const DATABASE_NAME = 'nowproof-web-v1';
const DATABASE_VERSION = 1;
const SETTINGS_STORE = 'settings';
const RECEIPTS_STORE = 'receipts';

export type Language = 'ko' | 'en';

export interface LocalPreferences {
  readonly sharingEnabled: boolean;
  readonly language: Language;
}

export interface ObservationReceipt {
  readonly observationId: string;
  readonly subjectId: string;
  readonly capturedAt: string;
  readonly expiresAt: string;
  readonly deleteToken: string;
  readonly deliveryState: 'accepted' | 'unknown';
}

interface SettingRecord {
  readonly key: string;
  readonly value: unknown;
}

const DEFAULT_PREFERENCES: LocalPreferences = {
  sharingEnabled: false,
  language: preferredLanguage(),
};

export async function getPreferences(): Promise<LocalPreferences> {
  const stored = await getSetting('preferences');
  return isPreferences(stored) ? stored : DEFAULT_PREFERENCES;
}

export async function savePreferences(preferences: LocalPreferences): Promise<void> {
  await setSetting('preferences', preferences);
}

export async function getOrCreateInstallationEpochId(): Promise<string> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(SETTINGS_STORE, 'readwrite');
    const completion = transactionComplete(transaction);
    const store = transaction.objectStore(SETTINGS_STORE);
    const rawExisting = await requestUnknown(store.get('installationEpochId'));
    const existing = isSettingRecord(rawExisting) ? rawExisting : undefined;
    if (typeof existing?.value === 'string' && existing.value.length >= 16) {
      await completion;
      return existing.value;
    }
    const value = createRandomSecret(24);
    store.put({ key: 'installationEpochId', value } satisfies SettingRecord);
    await completion;
    return value;
  } finally {
    database.close();
  }
}

export async function rotateInstallationEpochId(): Promise<void> {
  await setSetting('installationEpochId', createRandomSecret(24));
}

export async function saveReceipt(receipt: ObservationReceipt): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(RECEIPTS_STORE, 'readwrite');
    const completion = transactionComplete(transaction);
    transaction.objectStore(RECEIPTS_STORE).put(receipt);
    await completion;
  } finally {
    database.close();
  }
}

export async function listReceipts(): Promise<readonly ObservationReceipt[]> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(RECEIPTS_STORE, 'readonly');
    const completion = transactionComplete(transaction);
    const rawReceipts = await requestUnknown(transaction.objectStore(RECEIPTS_STORE).getAll());
    const receipts = Array.isArray(rawReceipts) ? rawReceipts.filter(isObservationReceipt) : [];
    await completion;
    return receipts.sort((left, right) => right.capturedAt.localeCompare(left.capturedAt));
  } finally {
    database.close();
  }
}

export async function removeReceipt(observationId: string): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(RECEIPTS_STORE, 'readwrite');
    const completion = transactionComplete(transaction);
    transaction.objectStore(RECEIPTS_STORE).delete(observationId);
    await completion;
  } finally {
    database.close();
  }
}

export async function exportSafeLocalData(): Promise<object> {
  const [preferences, receipts] = await Promise.all([getPreferences(), listReceipts()]);
  return {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    preferences,
    receipts: receipts.map(({ deleteToken, ...safeReceipt }) => {
      void deleteToken;
      return safeReceipt;
    }),
    exclusions: ['installationEpochId', 'deleteToken'],
  };
}

export async function clearLocalData(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(new LocalVaultError('delete_failed'));
    request.onblocked = () => reject(new LocalVaultError('delete_blocked'));
  });
}

async function getSetting(key: string): Promise<unknown> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(SETTINGS_STORE, 'readonly');
    const completion = transactionComplete(transaction);
    const rawResult = await requestUnknown(transaction.objectStore(SETTINGS_STORE).get(key));
    const result = isSettingRecord(rawResult) ? rawResult : undefined;
    await completion;
    return result?.value;
  } finally {
    database.close();
  }
}

async function setSetting(key: string, value: unknown): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(SETTINGS_STORE, 'readwrite');
    const completion = transactionComplete(transaction);
    transaction.objectStore(SETTINGS_STORE).put({ key, value } satisfies SettingRecord);
    await completion;
  } finally {
    database.close();
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(SETTINGS_STORE)) {
        database.createObjectStore(SETTINGS_STORE, { keyPath: 'key' });
      }
      if (!database.objectStoreNames.contains(RECEIPTS_STORE)) {
        database.createObjectStore(RECEIPTS_STORE, { keyPath: 'observationId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new LocalVaultError('open_failed'));
    request.onblocked = () => reject(new LocalVaultError('open_blocked'));
  });
}

function requestUnknown(request: IDBRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new LocalVaultError('request_failed'));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new LocalVaultError('transaction_failed'));
    transaction.onabort = () => reject(new LocalVaultError('transaction_aborted'));
  });
}

function preferredLanguage(): Language {
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('ko')
    ? 'ko'
    : 'en';
}

function isPreferences(value: unknown): value is LocalPreferences {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.sharingEnabled === 'boolean' &&
    (record.language === 'ko' || record.language === 'en')
  );
}

function isSettingRecord(value: unknown): value is SettingRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return typeof record.key === 'string' && 'value' in record;
}

function isObservationReceipt(value: unknown): value is ObservationReceipt {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.observationId === 'string' &&
    typeof record.subjectId === 'string' &&
    typeof record.capturedAt === 'string' &&
    typeof record.expiresAt === 'string' &&
    typeof record.deleteToken === 'string' &&
    (record.deliveryState === 'accepted' || record.deliveryState === 'unknown')
  );
}

export class LocalVaultError extends Error {
  public constructor(code: string) {
    super(code);
    this.name = 'LocalVaultError';
  }
}
