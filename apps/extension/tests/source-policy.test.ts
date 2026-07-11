import { describe, expect, it } from 'vitest';

import { normalizeSourceUrl, permissionPatternForOrigin } from '../src/source/source-policy.js';

describe('source URL policy', () => {
  it('accepts public HTTPS and strips tracking fragments', () => {
    expect(normalizeSourceUrl('https://EXAMPLE.com/policy?plan=pro&utm_source=test#terms')).toEqual(
      {
        ok: true,
        url: 'https://example.com/policy?plan=pro',
        origin: 'https://example.com',
        internal: false,
      },
    );
  });

  it.each([
    'http://example.com/',
    'https://127.0.0.1/',
    'https://router.local/',
    'https://user:pass@example.com/',
    'javascript:alert(1)',
  ])('rejects unsafe citation %s', (input) => {
    expect(normalizeSourceUrl(input).ok).toBe(false);
  });

  it('rejects sensitive query material before it can reach local storage', () => {
    expect(normalizeSourceUrl('https://example.com/policy?access_token=secret')).toEqual({
      ok: false,
      reason: 'sensitive_query',
    });
  });

  it('allows only the running extension origin for reproducible fixtures', () => {
    expect(
      normalizeSourceUrl('chrome-extension://fixture/fixtures/source.html?secret=drop', {
        extensionOrigin: 'chrome-extension://fixture',
      }),
    ).toEqual({
      ok: true,
      url: 'chrome-extension://fixture/fixtures/source.html',
      origin: 'chrome-extension://fixture',
      internal: true,
    });
    expect(
      normalizeSourceUrl('chrome-extension://other/fixtures/source.html', {
        extensionOrigin: 'chrome-extension://fixture',
      }).ok,
    ).toBe(false);
  });

  it('creates exact-origin optional permission patterns', () => {
    expect(permissionPatternForOrigin('https://docs.example.com')).toBe(
      'https://docs.example.com/*',
    );
    expect(permissionPatternForOrigin('https://127.0.0.1')).toBeUndefined();
  });
});
