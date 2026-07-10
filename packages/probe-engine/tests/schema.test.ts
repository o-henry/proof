import { describe, expect, it } from 'vitest';

import { validateProbeRecipe, validateServiceRegistry } from '../src/index.js';
import { validRecipe } from './fixtures.js';

function primaryEndpoint(recipe: ReturnType<typeof validRecipe>) {
  const endpoint = recipe.endpoints.at(0);
  if (endpoint === undefined) throw new Error('Test recipe has no endpoint.');
  return endpoint;
}

describe('probe recipe validation', () => {
  it('accepts a reviewed public HTTPS endpoint', () => {
    expect(validateProbeRecipe(validRecipe()).ok).toBe(true);
  });

  it.each(['http://127.0.0.1/', 'https://10.0.0.4/', 'file:///etc/passwd', 'http://example.com/'])(
    'rejects unsafe or non-HTTPS endpoint %s',
    (url) => {
      const recipe = validRecipe();
      recipe.endpoints[0] = { ...primaryEndpoint(recipe), url };
      expect(validateProbeRecipe(recipe).ok).toBe(false);
    },
  );

  it('rejects body expectations on HEAD and dangerous regular expressions', () => {
    const head = validRecipe();
    head.endpoints[0] = { ...primaryEndpoint(head), method: 'HEAD' };
    expect(validateProbeRecipe(head).ok).toBe(false);

    const regex = validRecipe();
    regex.endpoints[0] = {
      ...primaryEndpoint(regex),
      contentExpectation: { type: 'regex', value: '(a+)+$' },
    };
    expect(validateProbeRecipe(regex).ok).toBe(false);
  });

  it('rejects duplicate endpoints and duplicate service slugs', () => {
    const duplicateEndpoint = validRecipe();
    duplicateEndpoint.endpoints.push({ ...primaryEndpoint(duplicateEndpoint) });
    expect(validateProbeRecipe(duplicateEndpoint).ok).toBe(false);

    expect(validateServiceRegistry([validRecipe(), validRecipe()]).ok).toBe(false);
  });
});
