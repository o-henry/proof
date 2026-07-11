import { sha256Digest } from '@nowproof/protocol/browser';
import {
  compareSourceSnapshots,
  type ChangeClass,
  type SourceSnapshot,
} from '@nowproof/source-diff';
import { fingerprintBlocks } from '@nowproof/source-fingerprint';

import type { ExtractSourceRequest, ExtractSourceResponse } from '../offscreen/offscreen.js';
import { SourceFetchCoordinator, fetchSourceText } from '../source/fetch.js';
import {
  extensionOrigin,
  normalizeSourceUrl,
  permissionPatternForOrigin,
} from '../source/source-policy.js';
import type {
  CitationReference,
  PermissionRequestDetails,
  SerializableDetectedAnswer,
  SourceCheckResult,
  SourceWatchStatus,
  WatchedAnswer,
  WatchedSource,
  WatchRunResult,
} from '../shared/types.js';
import { getWatch, latestSnapshot, saveSnapshot, saveWatch } from '../storage/vault.js';

let offscreenCreation: Promise<void> | undefined;

export class PermissionRequiredError extends Error {
  public constructor(
    public readonly origins: readonly string[],
    public readonly watchId: string,
  ) {
    super('permission_required');
    this.name = 'PermissionRequiredError';
  }
}

export async function prepareWatch(answer: SerializableDetectedAnswer): Promise<WatchedAnswer> {
  const ownOrigin = extensionOrigin();
  const sources = await normalizeCitations(answer.citations, ownOrigin);
  if (sources.length === 0) throw new Error('invalid_answer');
  const id = await sha256Digest(
    `${answer.adapterId}\n${answer.stableLocalId}\n${answer.answerTextHash}`,
  );
  const now = new Date().toISOString();
  const existing = await getWatch(id);
  const watch: WatchedAnswer = {
    id,
    adapterId: answer.adapterId,
    stableLocalId: answer.stableLocalId,
    answerTextHash: answer.answerTextHash,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    status: 'pending_permission',
    sources: mergeSources(existing?.sources ?? [], sources),
  };
  await saveWatch(watch);
  return watch;
}

export async function startWatch(answer: SerializableDetectedAnswer): Promise<WatchRunResult> {
  const watch = await prepareWatch(answer);
  const missing = await missingPermissionPatterns(watch.sources);
  if (missing.length > 0) throw new PermissionRequiredError(missing, watch.id);
  return runWatch(watch);
}

export async function recheckWatch(id: string): Promise<WatchRunResult | undefined> {
  const watch = await getWatch(id);
  if (watch === undefined) return undefined;
  const missing = await missingPermissionPatterns(watch.sources);
  if (missing.length > 0) throw new PermissionRequiredError(missing, watch.id);
  return runWatch(watch);
}

export async function getPermissionDetails(
  id: string,
): Promise<PermissionRequestDetails | undefined> {
  const watch = await getWatch(id);
  if (watch === undefined) return undefined;
  return {
    watchId: watch.id,
    origins: await missingPermissionPatterns(watch.sources),
    sources: watch.sources.map((source) => ({
      title: source.title ?? source.origin,
      origin: source.origin,
    })),
  };
}

async function runWatch(watch: WatchedAnswer): Promise<WatchRunResult> {
  const checking: WatchedAnswer = {
    ...watch,
    status: 'checking',
    updatedAt: new Date().toISOString(),
  };
  await saveWatch(checking);

  const ownOrigin = extensionOrigin();
  const coordinator = new SourceFetchCoordinator();
  const checked = await coordinator.map(
    checking.sources.map((source) => source.url),
    async (url) => {
      const source = checking.sources.find((candidate) => candidate.url === url);
      if (source === undefined) throw new Error('source_not_found');
      const previous = await latestSnapshot(checking.id, source.id);
      const fetched = await fetchSourceText(url, {
        extensionOrigin: ownOrigin,
        hasOriginPermission,
      });
      const snapshot = await sourceSnapshotFromFetch(fetched);
      const checkedAt = new Date().toISOString();
      const diff =
        previous === undefined
          ? undefined
          : compareSourceSnapshots(previous.snapshot, snapshot, {
              ...(source.citedText === undefined ? {} : { citationText: source.citedText }),
            });
      const changeClass = diff?.changeClass ?? 'baseline';
      const snapshotId = await sha256Digest(
        `${checking.id}\n${source.id}\n${checkedAt}\n${snapshot.fullHash}`,
      );
      await saveSnapshot({
        id: snapshotId,
        watchId: checking.id,
        sourceId: source.id,
        capturedAt: checkedAt,
        baseline: previous === undefined,
        changeClass,
        snapshot,
      });
      return {
        source: {
          ...source,
          latestChangeClass: changeClass,
          latestCheckedAt: checkedAt,
        } satisfies WatchedSource,
        result: {
          sourceId: source.id,
          title: source.title ?? source.origin,
          changeClass,
          checkedAt,
          addedBlocks: diff?.blocks.added.length ?? 0,
          removedBlocks: diff?.blocks.removed.length ?? 0,
        } satisfies SourceCheckResult,
      };
    },
  );

  const sources = checked.map((entry) => entry.source);
  const checks = checked.map((entry) => entry.result);
  const updated: WatchedAnswer = {
    ...checking,
    sources,
    status: overallStatus(checks.map((check) => check.changeClass)),
    updatedAt: new Date().toISOString(),
  };
  await saveWatch(updated);
  return { watch: updated, checks };
}

async function sourceSnapshotFromFetch(
  fetched: Awaited<ReturnType<typeof fetchSourceText>>,
): Promise<SourceSnapshot> {
  if (fetched.outcome !== 'ok') {
    const empty = await fingerprintBlocks([]);
    return {
      ...empty,
      fetchOutcome: fetched.outcome,
      ...(fetched.httpStatus === undefined ? {} : { httpStatus: fetched.httpStatus }),
    };
  }
  try {
    const blocks = await extractSource(fetched.contentType, fetched.text);
    const fingerprint = await fingerprintBlocks(blocks);
    return { ...fingerprint, fetchOutcome: 'ok', httpStatus: fetched.httpStatus };
  } catch {
    const empty = await fingerprintBlocks([]);
    return { ...empty, fetchOutcome: 'parse_error', httpStatus: fetched.httpStatus };
  }
}

async function extractSource(
  contentType: 'text/html' | 'text/plain',
  text: string,
): Promise<readonly Parameters<typeof fingerprintBlocks>[0][number][]> {
  await ensureOffscreenDocument();
  const request: ExtractSourceRequest = { type: 'NP_EXTRACT_SOURCE', contentType, text };
  const response: unknown = await chrome.runtime.sendMessage(request);
  if (!isExtractResponse(response) || !response.ok) throw new Error('parse_error');
  return response.blocks;
}

async function ensureOffscreenDocument(): Promise<void> {
  if (await chrome.offscreen.hasDocument()) return;
  offscreenCreation ??= chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: [chrome.offscreen.Reason.DOM_PARSER],
      justification: 'Extract plain text blocks from user-selected public source pages.',
    })
    .finally(() => {
      offscreenCreation = undefined;
    });
  await offscreenCreation;
}

async function normalizeCitations(
  citations: readonly CitationReference[],
  ownOrigin: string,
): Promise<readonly WatchedSource[]> {
  const normalized: WatchedSource[] = [];
  const seen = new Set<string>();
  for (const citation of citations) {
    const result = normalizeSourceUrl(citation.url, { extensionOrigin: ownOrigin });
    if (!result.ok || seen.has(result.url)) continue;
    seen.add(result.url);
    normalized.push({
      id: await sha256Digest(result.url),
      url: result.url,
      origin: result.origin,
      ...(citation.title === undefined ? {} : { title: citation.title }),
      ...(citation.citedText === undefined ? {} : { citedText: citation.citedText }),
    });
  }
  return normalized;
}

function mergeSources(
  existing: readonly WatchedSource[],
  current: readonly WatchedSource[],
): readonly WatchedSource[] {
  const prior = new Map(existing.map((source) => [source.id, source]));
  return current.map((source) => ({ ...prior.get(source.id), ...source }));
}

async function missingPermissionPatterns(
  sources: readonly WatchedSource[],
): Promise<readonly string[]> {
  const patterns = new Set<string>();
  for (const source of sources) {
    if (source.url.startsWith('chrome-extension:')) continue;
    const pattern = permissionPatternForOrigin(source.origin);
    if (pattern !== undefined && !(await chrome.permissions.contains({ origins: [pattern] }))) {
      patterns.add(pattern);
    }
  }
  return [...patterns];
}

async function hasOriginPermission(origin: string): Promise<boolean> {
  const pattern = permissionPatternForOrigin(origin);
  return pattern !== undefined && chrome.permissions.contains({ origins: [pattern] });
}

function overallStatus(changeClasses: readonly ChangeClass[]): SourceWatchStatus {
  if (changeClasses.length === 0) return 'error';
  if (changeClasses.some(isChanged)) return 'changed';
  const unsuccessful = changeClasses.filter((value) =>
    ['unavailable', 'access_changed', 'unknown'].includes(value),
  ).length;
  if (unsuccessful === changeClasses.length) return 'error';
  if (unsuccessful > 0) return 'partial';
  if (changeClasses.every((value) => value === 'baseline')) return 'baseline';
  return 'unchanged';
}

function isChanged(value: ChangeClass): boolean {
  return (
    value === 'meaningful_change' ||
    value === 'citation_anchor_changed' ||
    value === 'access_changed'
  );
}

function isExtractResponse(value: unknown): value is ExtractSourceResponse {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const response = value as Record<string, unknown>;
  return (
    response.ok === false ||
    (response.ok === true &&
      Array.isArray(response.blocks) &&
      response.blocks.every((block) => {
        if (typeof block !== 'object' || block === null || Array.isArray(block)) return false;
        const record = block as Record<string, unknown>;
        return (
          ['heading', 'paragraph', 'list_item', 'table_row', 'other'].includes(
            String(record.kind),
          ) && typeof record.text === 'string'
        );
      }))
  );
}
