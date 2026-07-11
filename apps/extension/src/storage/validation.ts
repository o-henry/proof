import type { ChangeClass, FetchOutcome, SourceSnapshot } from '@nowproof/source-diff';
import type { FingerprintedBlock } from '@nowproof/source-fingerprint';

import type {
  SourceWatchStatus,
  StoredSourceSnapshot,
  WatchedAnswer,
  WatchedSource,
} from '../shared/types.js';

export function isWatchedAnswer(value: unknown): value is WatchedAnswer {
  if (!isRecord(value) || !isSourceWatchStatus(value.status)) return false;
  return (
    isString(value.id) &&
    isString(value.adapterId) &&
    isString(value.stableLocalId) &&
    isSha256(value.answerTextHash) &&
    isIsoDate(value.createdAt) &&
    isIsoDate(value.updatedAt) &&
    Array.isArray(value.sources) &&
    value.sources.every(isWatchedSource)
  );
}

export function isStoredSourceSnapshot(value: unknown): value is StoredSourceSnapshot {
  if (!isRecord(value) || !isRecord(value.snapshot)) return false;
  return (
    isString(value.id) &&
    isString(value.watchId) &&
    isString(value.sourceId) &&
    isIsoDate(value.capturedAt) &&
    typeof value.baseline === 'boolean' &&
    (value.metadataOnly === undefined || typeof value.metadataOnly === 'boolean') &&
    isChangeClass(value.changeClass) &&
    isSourceSnapshot(value.snapshot)
  );
}

function isWatchedSource(value: unknown): value is WatchedSource {
  if (!isRecord(value)) return false;
  return (
    isString(value.id) &&
    isString(value.url) &&
    isString(value.origin) &&
    (value.title === undefined || isString(value.title)) &&
    (value.citedText === undefined || isString(value.citedText)) &&
    (value.latestChangeClass === undefined || isChangeClass(value.latestChangeClass)) &&
    (value.latestCheckedAt === undefined || isIsoDate(value.latestCheckedAt))
  );
}

function isSourceSnapshot(value: unknown): value is SourceSnapshot {
  if (!isRecord(value)) return false;
  return (
    isFetchOutcome(value.fetchOutcome) &&
    (value.httpStatus === undefined || typeof value.httpStatus === 'number') &&
    Array.isArray(value.blocks) &&
    value.blocks.every(isFingerprintedBlock) &&
    Array.isArray(value.blockHashes) &&
    value.blockHashes.every(isSha256) &&
    isSha256(value.contentHash) &&
    isSha256(value.fullHash) &&
    isSha256(value.structureHash) &&
    typeof value.extractedLength === 'number'
  );
}

function isFingerprintedBlock(value: unknown): value is FingerprintedBlock {
  if (!isRecord(value)) return false;
  return (
    typeof value.index === 'number' &&
    ['heading', 'paragraph', 'list_item', 'table_row', 'other'].includes(String(value.kind)) &&
    isString(value.text) &&
    isString(value.normalizedText) &&
    isSha256(value.hash) &&
    ['stable', 'likely_volatile', 'unknown'].includes(String(value.volatility))
  );
}

function isChangeClass(value: unknown): value is ChangeClass {
  return [
    'baseline',
    'unchanged',
    'minor_change',
    'meaningful_change',
    'citation_anchor_changed',
    'unavailable',
    'access_changed',
    'unknown',
  ].includes(String(value));
}

function isFetchOutcome(value: unknown): value is FetchOutcome {
  return [
    'ok',
    'timeout',
    'network_error',
    'http_error',
    'blocked',
    'unsupported_content',
    'parse_error',
  ].includes(String(value));
}

function isSourceWatchStatus(value: unknown): value is SourceWatchStatus {
  return [
    'pending_permission',
    'checking',
    'baseline',
    'unchanged',
    'changed',
    'partial',
    'error',
  ].includes(String(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isSha256(value: unknown): value is `sha256:${string}` {
  return typeof value === 'string' && /^sha256:[a-f0-9]{64}$/u.test(value);
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
