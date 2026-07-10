import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { ProbeRecipeSchema } from '../src/index.js';

describe('published service recipe schema', () => {
  it('stays aligned with the TypeBox source of truth', () => {
    const expected = JSON.parse(
      JSON.stringify({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        ...ProbeRecipeSchema,
      }),
    ) as unknown;
    const published = JSON.parse(
      readFileSync(new URL('../../../registries/services/schema.json', import.meta.url), 'utf8'),
    ) as unknown;
    expect(published).toEqual(expected);
  });
});
