import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { ObservationEnvelopeSchema } from '../src/index.js';

describe('published JSON Schema', () => {
  it('stays byte-for-byte aligned with the TypeBox source of truth', () => {
    const expected = JSON.parse(
      JSON.stringify({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        ...ObservationEnvelopeSchema,
      }),
    ) as unknown;
    const published = JSON.parse(
      readFileSync(
        new URL('../../../protocol/observation-envelope.schema.json', import.meta.url),
        'utf8',
      ),
    ) as unknown;
    expect(published).toEqual(expected);
  });
});
