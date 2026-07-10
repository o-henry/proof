import type { ProbeRecipe } from '../src/index.js';

export function validRecipe(): ProbeRecipe {
  return {
    slug: 'example-web',
    version: '1.0',
    displayName: 'Example Domain (demo)',
    category: 'other',
    endpoints: [
      {
        url: 'https://example.com/',
        method: 'GET',
        timeoutMs: 5_000,
        successStatus: [200],
        allowRedirects: true,
        maxResponseBytes: 4_096,
        contentExpectation: { type: 'substring', value: 'Example Domain' },
      },
    ],
    ttlSeconds: 300,
    expectedAvailability: 'public',
    privacyNotes: 'Reserved example domain used only for a user-triggered developer-preview probe.',
    rateBudgetPerHour: 60,
  };
}
