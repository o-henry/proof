import { sha256Digest } from '@nowproof/protocol';

export type ExtractedBlockKind = 'heading' | 'paragraph' | 'list_item' | 'table_row' | 'other';
export type BlockVolatility = 'stable' | 'likely_volatile' | 'unknown';

export interface ExtractedBlockInput {
  readonly kind: ExtractedBlockKind;
  readonly text: string;
  readonly volatility?: BlockVolatility;
}

export interface FingerprintedBlock {
  readonly index: number;
  readonly kind: ExtractedBlockKind;
  readonly text: string;
  readonly normalizedText: string;
  readonly hash: `sha256:${string}`;
  readonly volatility: BlockVolatility;
}

export interface SourceFingerprint {
  readonly blocks: readonly FingerprintedBlock[];
  readonly blockHashes: readonly `sha256:${string}`[];
  readonly contentHash: `sha256:${string}`;
  readonly fullHash: `sha256:${string}`;
  readonly structureHash: `sha256:${string}`;
  readonly extractedLength: number;
}

const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/gu;
const MULTIPLE_WHITESPACE = /\s+/gu;
const CLOCK_ONLY = /^(?:\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?|(?:오전|오후)\s*\d{1,2}:\d{2})$/iu;
const RELATIVE_TIME =
  /^(?:\d+\s*(?:seconds?|minutes?|hours?|days?)\s+ago|\d+\s*(?:초|분|시간|일)\s*전)$/iu;
const SOCIAL_COUNT =
  /^(?:(?:views?|likes?|shares?)\s*[:·]?\s*[\d,.k만]+|[\d,.k만]+\s*(?:회\s*조회|좋아요|공유))$/iu;
const COPYRIGHT_YEAR = /^(?:©|copyright)\s*\d{4}(?:\s+[^\d]{1,80})?$/iu;
const SESSION_NONCE = /^(?:nonce|session)[:=_-]?[A-Za-z0-9_-]{12,}$/u;

export function normalizeBlockText(value: string): string {
  return value.normalize('NFKC').replace(ZERO_WIDTH, '').replace(MULTIPLE_WHITESPACE, ' ').trim();
}

export function detectVolatility(normalizedText: string): BlockVolatility {
  if (
    CLOCK_ONLY.test(normalizedText) ||
    RELATIVE_TIME.test(normalizedText) ||
    SOCIAL_COUNT.test(normalizedText) ||
    COPYRIGHT_YEAR.test(normalizedText) ||
    SESSION_NONCE.test(normalizedText)
  ) {
    return 'likely_volatile';
  }
  return 'unknown';
}

export async function fingerprintBlocks(
  inputs: readonly ExtractedBlockInput[],
): Promise<SourceFingerprint> {
  const prepared = inputs
    .map((input) => ({
      kind: input.kind,
      text: input.text,
      normalizedText: normalizeBlockText(input.text),
      volatility: input.volatility,
    }))
    .filter((input) => input.normalizedText.length >= 2);

  const blocks = await Promise.all(
    prepared.map(async (input, index): Promise<FingerprintedBlock> => {
      const volatility = input.volatility ?? detectVolatility(input.normalizedText);
      return {
        index,
        kind: input.kind,
        text: input.text,
        normalizedText: input.normalizedText,
        hash: await sha256Digest(`${input.kind}\n${input.normalizedText}`),
        volatility,
      };
    }),
  );

  const stableBlocks = blocks.filter((block) => block.volatility !== 'likely_volatile');
  const contentMaterial = stableBlocks.map((block) => block.hash).join('\n');
  const fullMaterial = blocks.map((block) => block.hash).join('\n');
  const structureMaterial = blocks.map((block) => block.kind).join('\n');

  return {
    blocks,
    blockHashes: blocks.map((block) => block.hash),
    contentHash: await sha256Digest(contentMaterial),
    fullHash: await sha256Digest(fullMaterial),
    structureHash: await sha256Digest(structureMaterial),
    extractedLength: blocks.reduce((sum, block) => sum + block.normalizedText.length, 0),
  };
}
