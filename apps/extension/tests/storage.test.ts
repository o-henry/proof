import 'fake-indexeddb/auto';

import { fingerprintBlocks } from '@nowproof/source-fingerprint';
import { beforeEach, describe, expect, it } from 'vitest';

import type { StoredSourceSnapshot, WatchedAnswer } from '../src/shared/types.js';
import {
  deleteWatch,
  getWatch,
  latestSnapshot,
  listSnapshots,
  retainedSnapshotIds,
  saveSnapshot,
  saveWatch,
} from '../src/storage/vault.js';

describe('extension local vault', () => {
  beforeEach(async () => {
    await deleteDatabase('nowproof-extension-v1');
  });

  it('round-trips a locally watched answer without an answer excerpt', async () => {
    const watch = watchedAnswer();
    await saveWatch(watch);
    await expect(getWatch(watch.id)).resolves.toEqual(watch);
    expect(await getWatch(watch.id)).not.toHaveProperty('answerText');
  });

  it('retains the baseline plus five recent snapshots', async () => {
    const records = await Promise.all(
      Array.from({ length: 8 }, (_, index) => snapshotRecord(index, index === 0)),
    );
    const retained = retainedSnapshotIds(records, Date.parse('2026-07-11T00:00:00.000Z'));
    expect([...retained]).toEqual([
      'snapshot-0',
      'snapshot-3',
      'snapshot-4',
      'snapshot-5',
      'snapshot-6',
      'snapshot-7',
    ]);

    for (const record of records) await saveSnapshot(record);
    await expect(listSnapshots('watch-1', 'source-1')).resolves.toHaveLength(6);
  });

  it('keeps meaningful changes for 30 days even beyond the recent window', async () => {
    const records = await Promise.all(
      Array.from({ length: 8 }, async (_, index) => ({
        ...(await snapshotRecord(index, index === 0)),
        changeClass: index === 1 ? ('meaningful_change' as const) : ('unchanged' as const),
      })),
    );
    const retained = retainedSnapshotIds(records, Date.parse('2026-07-11T00:00:00.000Z'));
    expect(retained.has('snapshot-1')).toBe(true);
  });

  it('collapses unchanged block text to metadata and compares from the last full snapshot', async () => {
    const baseline = await snapshotRecord(0, true);
    const unchanged = { ...(await snapshotRecord(1, false)), changeClass: 'unchanged' as const };
    await saveSnapshot(baseline);
    await saveSnapshot(unchanged);
    const stored = await listSnapshots('watch-1', 'source-1');
    expect(stored[1]).toMatchObject({ metadataOnly: true, snapshot: { blocks: [] } });
    await expect(latestSnapshot('watch-1', 'source-1')).resolves.toMatchObject({
      id: 'snapshot-0',
      metadataOnly: false,
    });
  });

  it('deletes a watch and every local source snapshot together', async () => {
    const watch = watchedAnswer();
    await saveWatch(watch);
    await saveSnapshot(await snapshotRecord(0, true));
    await expect(deleteWatch(watch.id)).resolves.toBe(true);
    await expect(getWatch(watch.id)).resolves.toBeUndefined();
    await expect(listSnapshots(watch.id, 'source-1')).resolves.toEqual([]);
  });
});

function watchedAnswer(): WatchedAnswer {
  return {
    id: 'watch-1',
    adapterId: 'synthetic-v1',
    stableLocalId: 'answer-1',
    answerTextHash: `sha256:${'a'.repeat(64)}`,
    createdAt: '2026-07-11T00:00:00.000Z',
    updatedAt: '2026-07-11T00:00:00.000Z',
    status: 'baseline',
    sources: [
      {
        id: 'source-1',
        url: 'https://example.com/policy',
        origin: 'https://example.com',
      },
    ],
  };
}

async function snapshotRecord(index: number, baseline: boolean): Promise<StoredSourceSnapshot> {
  const fingerprint = await fingerprintBlocks([
    { kind: 'paragraph', text: `Stable source block ${index}`, volatility: 'stable' },
  ]);
  const capturedAt = new Date(
    Date.parse('2026-07-01T00:00:00.000Z') + index * 60_000,
  ).toISOString();
  return {
    id: `snapshot-${index}`,
    watchId: 'watch-1',
    sourceId: 'source-1',
    capturedAt,
    baseline,
    changeClass: baseline ? 'baseline' : 'unchanged',
    snapshot: { ...fingerprint, fetchOutcome: 'ok' },
  };
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('delete_failed'));
    request.onblocked = () => reject(new Error('delete_blocked'));
  });
}
