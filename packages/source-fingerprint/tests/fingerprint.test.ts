import { describe, expect, it } from 'vitest';

import { detectVolatility, fingerprintBlocks, normalizeBlockText } from '../src/index.js';

describe('source fingerprint', () => {
  it('normalizes Unicode, zero-width characters, and whitespace deterministically', () => {
    expect(normalizeBlockText('ＡI\u200b  답변\n\t근거')).toBe('AI 답변 근거');
  });

  it('produces identical hashes for identical normalized input', async () => {
    const first = await fingerprintBlocks([{ kind: 'paragraph', text: 'Refunds are available.' }]);
    const second = await fingerprintBlocks([
      { kind: 'paragraph', text: '  Refunds   are available.  ' },
    ]);
    expect(first.contentHash).toBe(second.contentHash);
    expect(first.fullHash).toBe(second.fullHash);
    expect(first.structureHash).toBe(second.structureHash);
  });

  it('keeps prices and policy numbers stable instead of deleting them', async () => {
    const before = await fingerprintBlocks([{ kind: 'paragraph', text: 'Price: $30' }]);
    const after = await fingerprintBlocks([{ kind: 'paragraph', text: 'Price: $14' }]);
    expect(before.contentHash).not.toBe(after.contentHash);
  });

  it.each(['12:42', '3 minutes ago', '5분 전', 'Views 12,304', '© 2026 NowProof'])(
    'marks narrowly defined volatile text: %s',
    (text) => {
      expect(detectVolatility(text)).toBe('likely_volatile');
    },
  );

  it('excludes explicit volatile blocks from contentHash but not fullHash', async () => {
    const before = await fingerprintBlocks([
      { kind: 'paragraph', text: 'Policy stays the same.', volatility: 'stable' },
      { kind: 'other', text: 'Ad A', volatility: 'likely_volatile' },
    ]);
    const after = await fingerprintBlocks([
      { kind: 'paragraph', text: 'Policy stays the same.', volatility: 'stable' },
      { kind: 'other', text: 'Ad B', volatility: 'likely_volatile' },
    ]);
    expect(before.contentHash).toBe(after.contentHash);
    expect(before.fullHash).not.toBe(after.fullHash);
  });
});
