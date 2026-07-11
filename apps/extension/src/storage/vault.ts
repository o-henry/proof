import type { ChangeClass } from '@nowproof/source-diff';

import type { StoredSourceSnapshot, WatchedAnswer, WatchSummary } from '../shared/types.js';
import { isStoredSourceSnapshot, isWatchedAnswer } from './validation.js';

const DATABASE_NAME = 'nowproof-extension-v1';
const DATABASE_VERSION = 1;
const WATCH_STORE = 'watches';
const SNAPSHOT_STORE = 'snapshots';
const WATCH_SOURCE_INDEX = 'watchSource';
const RECENT_SNAPSHOTS_PER_SOURCE = 5;
const CHANGED_RETENTION_MS = 30 * 24 * 60 * 60 * 1_000;
const SOFT_STORAGE_CAP_BYTES = 100 * 1024 * 1024;

export async function saveWatch(watch: WatchedAnswer): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(WATCH_STORE, 'readwrite');
    const completion = transactionComplete(transaction);
    transaction.objectStore(WATCH_STORE).put(watch);
    await completion;
  } finally {
    database.close();
  }
}

export async function getWatch(id: string): Promise<WatchedAnswer | undefined> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(WATCH_STORE, 'readonly');
    const completion = transactionComplete(transaction);
    const raw = await requestUnknown(transaction.objectStore(WATCH_STORE).get(id));
    await completion;
    return isWatchedAnswer(raw) ? raw : undefined;
  } finally {
    database.close();
  }
}

export async function listWatches(): Promise<readonly WatchedAnswer[]> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(WATCH_STORE, 'readonly');
    const completion = transactionComplete(transaction);
    const raw = await requestUnknown(transaction.objectStore(WATCH_STORE).getAll());
    await completion;
    return Array.isArray(raw)
      ? raw
          .filter(isWatchedAnswer)
          .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      : [];
  } finally {
    database.close();
  }
}

export async function deleteWatch(id: string): Promise<boolean> {
  const existing = await getWatch(id);
  if (existing === undefined) return false;
  const database = await openDatabase();
  try {
    const transaction = database.transaction([WATCH_STORE, SNAPSHOT_STORE], 'readwrite');
    const completion = transactionComplete(transaction);
    transaction.objectStore(WATCH_STORE).delete(id);
    const snapshotStore = transaction.objectStore(SNAPSHOT_STORE);
    const snapshots = await requestUnknown(snapshotStore.getAll());
    if (Array.isArray(snapshots)) {
      for (const snapshot of snapshots.filter(isStoredSourceSnapshot)) {
        if (snapshot.watchId === id) snapshotStore.delete(snapshot.id);
      }
    }
    await completion;
    return true;
  } finally {
    database.close();
  }
}

export async function saveSnapshot(record: StoredSourceSnapshot): Promise<void> {
  const persisted = compactUnchangedSnapshot(record);
  const database = await openDatabase();
  try {
    const transaction = database.transaction(SNAPSHOT_STORE, 'readwrite');
    const completion = transactionComplete(transaction);
    transaction.objectStore(SNAPSHOT_STORE).put(persisted);
    await completion;
  } finally {
    database.close();
  }
  await pruneSnapshots(record.watchId, record.sourceId);
}

export async function listSnapshots(
  watchId: string,
  sourceId: string,
): Promise<readonly StoredSourceSnapshot[]> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(SNAPSHOT_STORE, 'readonly');
    const completion = transactionComplete(transaction);
    const index = transaction.objectStore(SNAPSHOT_STORE).index(WATCH_SOURCE_INDEX);
    const raw = await requestUnknown(index.getAll(IDBKeyRange.only([watchId, sourceId])));
    await completion;
    return Array.isArray(raw)
      ? raw
          .filter(isStoredSourceSnapshot)
          .sort((left, right) => left.capturedAt.localeCompare(right.capturedAt))
      : [];
  } finally {
    database.close();
  }
}

export async function latestSnapshot(
  watchId: string,
  sourceId: string,
): Promise<StoredSourceSnapshot | undefined> {
  const snapshots = await listSnapshots(watchId, sourceId);
  return snapshots.findLast((snapshot) => snapshot.metadataOnly !== true);
}

export function summarizeWatch(watch: WatchedAnswer): WatchSummary {
  const firstTitle = watch.sources[0]?.title ?? watch.sources[0]?.origin ?? 'Source Watch';
  return {
    id: watch.id,
    title: firstTitle,
    status: watch.status,
    sourceCount: watch.sources.length,
    changedSourceCount: watch.sources.filter((source) => isChanged(source.latestChangeClass))
      .length,
    updatedAt: watch.updatedAt,
  };
}

export function retainedSnapshotIds(
  snapshots: readonly StoredSourceSnapshot[],
  now = Date.now(),
): ReadonlySet<string> {
  const ordered = [...snapshots].sort((left, right) =>
    left.capturedAt.localeCompare(right.capturedAt),
  );
  const retained = new Set<string>();
  const baseline = ordered.find((snapshot) => snapshot.baseline) ?? ordered[0];
  if (baseline !== undefined) retained.add(baseline.id);

  for (const snapshot of ordered
    .filter((candidate) => candidate.id !== baseline?.id)
    .slice(-RECENT_SNAPSHOTS_PER_SOURCE)) {
    retained.add(snapshot.id);
  }
  for (const snapshot of ordered) {
    const capturedAt = Date.parse(snapshot.capturedAt);
    if (
      isChanged(snapshot.changeClass) &&
      Number.isFinite(capturedAt) &&
      now - capturedAt <= CHANGED_RETENTION_MS
    ) {
      retained.add(snapshot.id);
    }
  }
  return retained;
}

async function pruneSnapshots(watchId: string, sourceId: string): Promise<void> {
  const snapshots = await listSnapshots(watchId, sourceId);
  const retained = retainedSnapshotIds(snapshots);
  const removable = snapshots.filter((snapshot) => !retained.has(snapshot.id));
  if (removable.length > 0) await deleteSnapshots(removable.map((snapshot) => snapshot.id));
  await enforceSoftCap();
}

async function enforceSoftCap(): Promise<void> {
  const snapshots = await listAllSnapshots();
  let estimatedBytes = snapshots.reduce((total, snapshot) => total + estimateBytes(snapshot), 0);
  if (estimatedBytes <= SOFT_STORAGE_CAP_BYTES) return;

  const candidates = snapshots
    .filter(
      (snapshot) =>
        !snapshot.baseline &&
        (snapshot.changeClass === 'unchanged' || snapshot.changeClass === 'minor_change'),
    )
    .sort((left, right) => left.capturedAt.localeCompare(right.capturedAt));
  const deletionIds: string[] = [];
  for (const candidate of candidates) {
    if (estimatedBytes <= SOFT_STORAGE_CAP_BYTES) break;
    estimatedBytes -= estimateBytes(candidate);
    deletionIds.push(candidate.id);
  }
  if (deletionIds.length > 0) await deleteSnapshots(deletionIds);
}

async function listAllSnapshots(): Promise<readonly StoredSourceSnapshot[]> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(SNAPSHOT_STORE, 'readonly');
    const completion = transactionComplete(transaction);
    const raw = await requestUnknown(transaction.objectStore(SNAPSHOT_STORE).getAll());
    await completion;
    return Array.isArray(raw) ? raw.filter(isStoredSourceSnapshot) : [];
  } finally {
    database.close();
  }
}

async function deleteSnapshots(ids: readonly string[]): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(SNAPSHOT_STORE, 'readwrite');
    const completion = transactionComplete(transaction);
    const store = transaction.objectStore(SNAPSHOT_STORE);
    for (const id of ids) store.delete(id);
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
      if (!database.objectStoreNames.contains(WATCH_STORE)) {
        database.createObjectStore(WATCH_STORE, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(SNAPSHOT_STORE)) {
        const store = database.createObjectStore(SNAPSHOT_STORE, { keyPath: 'id' });
        store.createIndex(WATCH_SOURCE_INDEX, ['watchId', 'sourceId']);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new ExtensionVaultError('open_failed'));
    request.onblocked = () => reject(new ExtensionVaultError('open_blocked'));
  });
}

function requestUnknown(request: IDBRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new ExtensionVaultError('request_failed'));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new ExtensionVaultError('transaction_failed'));
    transaction.onabort = () => reject(new ExtensionVaultError('transaction_aborted'));
  });
}

function estimateBytes(value: unknown): number {
  return JSON.stringify(value).length * 2;
}

function compactUnchangedSnapshot(record: StoredSourceSnapshot): StoredSourceSnapshot {
  if (record.changeClass !== 'unchanged') return { ...record, metadataOnly: false };
  return {
    ...record,
    metadataOnly: true,
    snapshot: {
      ...record.snapshot,
      blocks: [],
      blockHashes: [],
    },
  };
}

function isChanged(value: ChangeClass | undefined): boolean {
  return (
    value === 'meaningful_change' ||
    value === 'citation_anchor_changed' ||
    value === 'access_changed'
  );
}

export class ExtensionVaultError extends Error {
  public constructor(code: string) {
    super(code);
    this.name = 'ExtensionVaultError';
  }
}
