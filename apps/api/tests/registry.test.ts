import { describe, expect, it } from 'vitest';

import { loadRegistries } from '../src/registry/index.js';

describe('committed registries', () => {
  it('loads one reviewed service and exactly five clearly synthetic assets', async () => {
    const registries = await loadRegistries();

    expect(registries.services).toHaveLength(1);
    expect(registries.services[0]?.slug).toBe('example-web');
    expect(registries.assetRegistry.synthetic).toBe(true);
    expect(registries.assetRegistry.assets).toHaveLength(5);
    expect(
      registries.assetRegistry.assets.every((asset) => asset.metadata.synthetic === true),
    ).toBe(true);
  });
});
