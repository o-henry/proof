import {
  normalizeBlockText,
  type FingerprintedBlock,
  type SourceFingerprint,
} from '@nowproof/source-fingerprint';

export type FetchOutcome =
  | 'ok'
  | 'timeout'
  | 'network_error'
  | 'http_error'
  | 'blocked'
  | 'unsupported_content'
  | 'parse_error';

export type ChangeClass =
  | 'baseline'
  | 'unchanged'
  | 'minor_change'
  | 'meaningful_change'
  | 'citation_anchor_changed'
  | 'unavailable'
  | 'access_changed'
  | 'unknown';

export interface SourceSnapshot extends SourceFingerprint {
  readonly fetchOutcome: FetchOutcome;
  readonly httpStatus?: number;
}

export interface ChangeThresholds {
  readonly minorStableJaccard: number;
  readonly minorChangedStableBlocks: number;
  readonly minorOrderedLcsRatio: number;
  readonly maxExactLcsBlocks: number;
}

export const DEFAULT_CHANGE_THRESHOLDS: ChangeThresholds = {
  minorStableJaccard: 0.97,
  minorChangedStableBlocks: 1,
  minorOrderedLcsRatio: 0.9,
  maxExactLcsBlocks: 1_000,
};

export interface ChangeFeatures {
  readonly contentHashMatch: boolean;
  readonly fullHashMatch: boolean;
  readonly structureHashMatch: boolean;
  readonly stableBlockJaccard: number;
  readonly orderedLcsRatio: number;
  readonly changedStableBlocks: number;
  readonly changedVolatileBlocks: number;
  readonly citationAnchorWasPresent: boolean;
  readonly citationAnchorPresentNow: boolean;
  readonly fetchUnavailable: boolean;
  readonly accessConditionChanged: boolean;
  readonly extractionSucceeded: boolean;
}

export interface BlockDiff {
  readonly added: readonly FingerprintedBlock[];
  readonly removed: readonly FingerprintedBlock[];
  readonly moved: readonly FingerprintedBlock[];
}

export interface SourceDiffResult {
  readonly changeClass: ChangeClass;
  readonly similarity: number;
  readonly features: ChangeFeatures;
  readonly blocks: BlockDiff;
}

export interface CompareSourceOptions {
  readonly citationText?: string;
  readonly thresholds?: Partial<ChangeThresholds>;
}

export function compareSourceSnapshots(
  previous: SourceSnapshot,
  current: SourceSnapshot,
  options: CompareSourceOptions = {},
): SourceDiffResult {
  const thresholds = { ...DEFAULT_CHANGE_THRESHOLDS, ...options.thresholds };
  const previousStable = previous.blocks.filter((block) => block.volatility !== 'likely_volatile');
  const currentStable = current.blocks.filter((block) => block.volatility !== 'likely_volatile');
  const previousVolatile = previous.blocks.filter(
    (block) => block.volatility === 'likely_volatile',
  );
  const currentVolatile = current.blocks.filter((block) => block.volatility === 'likely_volatile');
  const stableDiff = symmetricBlockCounts(previousStable, currentStable);
  const volatileDiff = symmetricBlockCounts(previousVolatile, currentVolatile);
  const citationAnchorWasPresent =
    options.citationText === undefined || hasCitationAnchor(previous.blocks, options.citationText);
  const citationAnchorPresentNow =
    options.citationText === undefined || hasCitationAnchor(current.blocks, options.citationText);

  const features: ChangeFeatures = {
    contentHashMatch: previous.contentHash === current.contentHash,
    fullHashMatch: previous.fullHash === current.fullHash,
    structureHashMatch: previous.structureHash === current.structureHash,
    stableBlockJaccard: jaccard(
      previousStable.map((block) => block.hash),
      currentStable.map((block) => block.hash),
    ),
    orderedLcsRatio: lcsRatio(
      previousStable.map((block) => block.hash),
      currentStable.map((block) => block.hash),
      thresholds.maxExactLcsBlocks,
    ),
    changedStableBlocks: Math.max(stableDiff.added, stableDiff.removed),
    changedVolatileBlocks: Math.max(volatileDiff.added, volatileDiff.removed),
    citationAnchorWasPresent,
    citationAnchorPresentNow,
    fetchUnavailable: ['timeout', 'network_error', 'http_error'].includes(current.fetchOutcome),
    accessConditionChanged: current.fetchOutcome === 'blocked',
    extractionSucceeded: current.fetchOutcome === 'ok',
  };

  return {
    changeClass: classifyChange(features, thresholds),
    similarity: Math.min(features.stableBlockJaccard, features.orderedLcsRatio),
    features,
    blocks: diffBlocks(previous.blocks, current.blocks),
  };
}

export function classifyChange(
  features: ChangeFeatures,
  thresholds: ChangeThresholds = DEFAULT_CHANGE_THRESHOLDS,
): ChangeClass {
  if (features.fetchUnavailable) return 'unavailable';
  if (features.accessConditionChanged) return 'access_changed';
  if (!features.extractionSucceeded) return 'unknown';
  if (features.contentHashMatch && features.fullHashMatch) return 'unchanged';
  if (features.citationAnchorWasPresent && !features.citationAnchorPresentNow) {
    return 'citation_anchor_changed';
  }
  if (features.contentHashMatch && !features.fullHashMatch) return 'minor_change';
  if (
    features.stableBlockJaccard >= thresholds.minorStableJaccard &&
    features.changedStableBlocks <= thresholds.minorChangedStableBlocks &&
    (features.changedVolatileBlocks > 0 ||
      features.orderedLcsRatio >= thresholds.minorOrderedLcsRatio)
  ) {
    return 'minor_change';
  }
  return 'meaningful_change';
}

export function hasCitationAnchor(
  blocks: readonly FingerprintedBlock[],
  citedText: string,
): boolean {
  const normalizedCitation = normalizeBlockText(citedText).toLocaleLowerCase();
  if (normalizedCitation.length < 4) return false;

  const citationTokens = tokenize(normalizedCitation);
  return blocks.some((block) => {
    const normalizedBlock = block.normalizedText.toLocaleLowerCase();
    if (normalizedBlock.includes(normalizedCitation)) return true;
    const blockTokens = tokenize(normalizedBlock);
    if (citationTokens.length < 5) {
      return containsTokenSequence(blockTokens, citationTokens);
    }
    const citationNgrams = ngrams(citationTokens, 5);
    const blockNgrams = new Set(ngrams(blockTokens, 5));
    const overlap = citationNgrams.filter((gram) => blockNgrams.has(gram)).length;
    return citationNgrams.length > 0 && overlap / citationNgrams.length >= 0.6;
  });
}

function tokenize(value: string): string[] {
  return value.split(/[^\p{L}\p{N}]+/u).filter((token) => token.length > 0);
}

function ngrams(tokens: readonly string[], size: number): string[] {
  if (tokens.length < size) return [];
  return Array.from({ length: tokens.length - size + 1 }, (_, index) =>
    tokens.slice(index, index + size).join(' '),
  );
}

function containsTokenSequence(haystack: readonly string[], needle: readonly string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  return haystack.some((_, start) =>
    needle.every((token, offset) => haystack[start + offset] === token),
  );
}

function symmetricBlockCounts(
  previous: readonly FingerprintedBlock[],
  current: readonly FingerprintedBlock[],
): { added: number; removed: number } {
  const previousCounts = countHashes(previous);
  const currentCounts = countHashes(current);
  const hashes = new Set([...previousCounts.keys(), ...currentCounts.keys()]);
  let added = 0;
  let removed = 0;
  for (const hash of hashes) {
    const delta = (currentCounts.get(hash) ?? 0) - (previousCounts.get(hash) ?? 0);
    if (delta > 0) added += delta;
    if (delta < 0) removed -= delta;
  }
  return { added, removed };
}

function countHashes(blocks: readonly FingerprintedBlock[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const block of blocks) counts.set(block.hash, (counts.get(block.hash) ?? 0) + 1);
  return counts;
}

function jaccard(previous: readonly string[], current: readonly string[]): number {
  const left = new Set(previous);
  const right = new Set(current);
  const union = new Set([...left, ...right]);
  if (union.size === 0) return 1;
  let intersection = 0;
  for (const value of left) if (right.has(value)) intersection += 1;
  return intersection / union.size;
}

function lcsRatio(previous: readonly string[], current: readonly string[], cap: number): number {
  if (previous.length === 0 && current.length === 0) return 1;
  const left = sampleSequence(previous, cap);
  const right = sampleSequence(current, cap);
  const row = new Uint32Array(right.length + 1);
  for (const leftValue of left) {
    let diagonal = 0;
    for (let index = 1; index <= right.length; index += 1) {
      const prior = row[index] ?? 0;
      row[index] =
        leftValue === right[index - 1] ? diagonal + 1 : Math.max(row[index - 1] ?? 0, prior);
      diagonal = prior;
    }
  }
  return (row[right.length] ?? 0) / Math.max(left.length, right.length, 1);
}

function sampleSequence(values: readonly string[], cap: number): readonly string[] {
  if (values.length <= cap) return values;
  return Array.from(
    { length: cap },
    (_, index) => values[Math.floor((index * values.length) / cap)] ?? '',
  );
}

function diffBlocks(
  previous: readonly FingerprintedBlock[],
  current: readonly FingerprintedBlock[],
): BlockDiff {
  const previousCounts = countHashes(previous);
  const currentCounts = countHashes(current);
  const added = selectDelta(current, previousCounts);
  const removed = selectDelta(previous, currentCounts);
  const previousIndex = new Map(previous.map((block, index) => [block.hash, index]));
  const moved = current.filter((block, index) => {
    const oldIndex = previousIndex.get(block.hash);
    return oldIndex !== undefined && oldIndex !== index;
  });
  return { added, removed, moved };
}

function selectDelta(
  candidates: readonly FingerprintedBlock[],
  opposingCounts: ReadonlyMap<string, number>,
): FingerprintedBlock[] {
  const used = new Map<string, number>();
  return candidates.filter((block) => {
    const occurrence = (used.get(block.hash) ?? 0) + 1;
    used.set(block.hash, occurrence);
    return occurrence > (opposingCounts.get(block.hash) ?? 0);
  });
}
