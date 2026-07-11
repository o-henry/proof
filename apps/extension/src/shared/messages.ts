import {
  MAX_CITATIONS_PER_ANSWER,
  MAX_CITATION_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
  type CitationReference,
  type PermissionRequestDetails,
  type SerializableDetectedAnswer,
  type WatchRunResult,
  type WatchSummary,
} from './types.js';

export type RuntimeRequest =
  | { readonly type: 'NP_START_WATCH'; readonly answer: SerializableDetectedAnswer }
  | { readonly type: 'NP_RECHECK_WATCH'; readonly watchId: string }
  | { readonly type: 'NP_DELETE_WATCH'; readonly watchId: string }
  | { readonly type: 'NP_OPEN_PERMISSION_PAGE'; readonly watchId: string }
  | { readonly type: 'NP_GET_PERMISSION_DETAILS'; readonly watchId: string }
  | { readonly type: 'NP_LIST_WATCHES' };

export type RuntimeResponse =
  | { readonly ok: true; readonly result: WatchRunResult }
  | { readonly ok: true; readonly watches: readonly WatchSummary[] }
  | { readonly ok: true; readonly opened: true }
  | { readonly ok: true; readonly deleted: true }
  | { readonly ok: true; readonly permissionDetails: PermissionRequestDetails }
  | {
      readonly ok: false;
      readonly code: RuntimeErrorCode;
      readonly origins?: readonly string[];
      readonly watchId?: string;
    };

export type RuntimeErrorCode =
  | 'invalid_message'
  | 'invalid_answer'
  | 'permission_required'
  | 'permission_denied'
  | 'watch_not_found'
  | 'check_failed';

const SHA256 = /^sha256:[a-f0-9]{64}$/u;

export function isRuntimeRequest(value: unknown): value is RuntimeRequest {
  if (!isRecord(value) || typeof value.type !== 'string') return false;
  switch (value.type) {
    case 'NP_START_WATCH':
      return isSerializableAnswer(value.answer);
    case 'NP_RECHECK_WATCH':
    case 'NP_DELETE_WATCH':
    case 'NP_OPEN_PERMISSION_PAGE':
    case 'NP_GET_PERMISSION_DETAILS':
      return (
        typeof value.watchId === 'string' &&
        isBoundedString(value.watchId, 1, 160) &&
        Object.keys(value).every((key) => key === 'type' || key === 'watchId')
      );
    case 'NP_LIST_WATCHES':
      return Object.keys(value).every((key) => key === 'type');
    default:
      return false;
  }
}

export function isRuntimeResponse(value: unknown): value is RuntimeResponse {
  if (!isRecord(value) || typeof value.ok !== 'boolean') return false;
  if (value.ok) {
    return (
      'result' in value ||
      Array.isArray(value.watches) ||
      value.opened === true ||
      value.deleted === true ||
      isPermissionDetails(value.permissionDetails)
    );
  }
  return typeof value.code === 'string';
}

function isPermissionDetails(value: unknown): value is PermissionRequestDetails {
  if (!isRecord(value) || !isBoundedString(value.watchId, 1, 160)) return false;
  if (
    !Array.isArray(value.origins) ||
    !value.origins.every((origin) => isBoundedString(origin, 1, 300))
  ) {
    return false;
  }
  return (
    Array.isArray(value.sources) &&
    value.sources.every(
      (source) =>
        isRecord(source) &&
        isBoundedString(source.title, 1, MAX_TITLE_LENGTH) &&
        isBoundedString(source.origin, 1, 300),
    )
  );
}

function isSerializableAnswer(value: unknown): value is SerializableDetectedAnswer {
  if (!isRecord(value)) return false;
  if (
    !Object.keys(value).every((key) =>
      ['adapterId', 'stableLocalId', 'answerTextHash', 'citations'].includes(key),
    )
  ) {
    return false;
  }
  if (!isBoundedString(value.adapterId, 1, 80)) return false;
  if (!isBoundedString(value.stableLocalId, 1, 200)) return false;
  if (typeof value.answerTextHash !== 'string' || !SHA256.test(value.answerTextHash)) return false;
  if (!Array.isArray(value.citations)) return false;
  if (value.citations.length === 0 || value.citations.length > MAX_CITATIONS_PER_ANSWER) {
    return false;
  }
  return value.citations.every(isCitationReference);
}

function isCitationReference(value: unknown): value is CitationReference {
  if (!isRecord(value) || !isBoundedString(value.url, 1, 2_048)) return false;
  if (value.title !== undefined && !isBoundedString(value.title, 1, MAX_TITLE_LENGTH)) {
    return false;
  }
  if (
    value.citedText !== undefined &&
    !isBoundedString(value.citedText, 4, MAX_CITATION_TEXT_LENGTH)
  ) {
    return false;
  }
  return Object.keys(value).every((key) => ['url', 'title', 'citedText'].includes(key));
}

function isBoundedString(value: unknown, minimum: number, maximum: number): value is string {
  return typeof value === 'string' && value.length >= minimum && value.length <= maximum;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
