import { describe, expect, it } from 'vitest';

import { isRuntimeRequest } from '../src/shared/messages.js';

const validAnswer = {
  adapterId: 'synthetic-v1',
  stableLocalId: 'answer-1',
  answerTextHash: `sha256:${'a'.repeat(64)}`,
  citations: [{ url: 'https://example.com/policy', title: 'Policy' }],
};

describe('extension message boundary', () => {
  it('accepts the narrow source-watch request shape', () => {
    expect(isRuntimeRequest({ type: 'NP_START_WATCH', answer: validAnswer })).toBe(true);
  });

  it('rejects raw answer text, oversized citation lists, and unknown operations', () => {
    expect(
      isRuntimeRequest({
        type: 'NP_START_WATCH',
        answer: { ...validAnswer, answerText: 'must not cross the runtime boundary' },
      }),
    ).toBe(false);
    expect(
      isRuntimeRequest({
        type: 'NP_START_WATCH',
        answer: {
          ...validAnswer,
          citations: Array.from({ length: 11 }, () => validAnswer.citations[0]),
        },
      }),
    ).toBe(false);
    expect(isRuntimeRequest({ type: 'NP_FETCH_ARBITRARY_URL', url: 'https://example.com' })).toBe(
      false,
    );
  });
});
