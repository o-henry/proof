import type { ChangeClass, SourceSnapshot } from '@nowproof/source-diff';

export const MAX_CITATIONS_PER_ANSWER = 10;
export const MAX_TITLE_LENGTH = 160;
export const MAX_CITATION_TEXT_LENGTH = 500;

export interface CitationReference {
  readonly url: string;
  readonly title?: string;
  readonly citedText?: string;
}

export interface DetectedAnswer {
  readonly adapterId: string;
  readonly stableLocalId: string;
  readonly element: Element;
  readonly answerTextHash: `sha256:${string}`;
  readonly citations: readonly CitationReference[];
}

export interface SerializableDetectedAnswer {
  readonly adapterId: string;
  readonly stableLocalId: string;
  readonly answerTextHash: `sha256:${string}`;
  readonly citations: readonly CitationReference[];
}

export type SourceWatchStatus =
  'pending_permission' | 'checking' | 'baseline' | 'unchanged' | 'changed' | 'partial' | 'error';

export interface WatchedSource {
  readonly id: string;
  readonly url: string;
  readonly origin: string;
  readonly title?: string;
  readonly citedText?: string;
  readonly latestChangeClass?: ChangeClass;
  readonly latestCheckedAt?: string;
}

export interface WatchedAnswer {
  readonly id: string;
  readonly adapterId: string;
  readonly stableLocalId: string;
  readonly answerTextHash: `sha256:${string}`;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly status: SourceWatchStatus;
  readonly sources: readonly WatchedSource[];
}

export interface StoredSourceSnapshot {
  readonly id: string;
  readonly watchId: string;
  readonly sourceId: string;
  readonly capturedAt: string;
  readonly baseline: boolean;
  readonly metadataOnly?: boolean;
  readonly changeClass: ChangeClass;
  readonly snapshot: SourceSnapshot;
}

export interface WatchSummary {
  readonly id: string;
  readonly title: string;
  readonly status: SourceWatchStatus;
  readonly sourceCount: number;
  readonly changedSourceCount: number;
  readonly updatedAt: string;
}

export interface SourceCheckResult {
  readonly sourceId: string;
  readonly title: string;
  readonly changeClass: ChangeClass;
  readonly checkedAt: string;
  readonly addedBlocks: number;
  readonly removedBlocks: number;
}

export interface WatchRunResult {
  readonly watch: WatchedAnswer;
  readonly checks: readonly SourceCheckResult[];
}

export interface PermissionRequestDetails {
  readonly watchId: string;
  readonly origins: readonly string[];
  readonly sources: readonly { readonly title: string; readonly origin: string }[];
}
