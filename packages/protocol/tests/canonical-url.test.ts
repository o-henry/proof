import { describe, expect, it } from 'vitest';

import { canonicalizePublicUrl, isPrivateHostname } from '../src/index.js';

describe('canonicalizePublicUrl', () => {
  it('removes fragments and known tracking parameters without dropping meaningful local query', () => {
    expect(
      canonicalizePublicUrl(
        'https://EXAMPLE.com:443/policy?plan=pro&utm_source=newsletter#refunds',
        { mode: 'local' },
      ),
    ).toEqual({
      ok: true,
      canonicalUrl: 'https://example.com/policy?plan=pro',
      origin: 'https://example.com',
      removedQueryKeys: ['utm_source'],
    });
  });

  it('removes all non-sensitive query values in shared mode', () => {
    expect(
      canonicalizePublicUrl('https://example.com/policy?plan=pro#refunds', { mode: 'shared' }),
    ).toMatchObject({ ok: true, canonicalUrl: 'https://example.com/policy' });
  });

  it.each([
    'http://127.0.0.1/private',
    'https://10.0.0.3/',
    'https://router.local/',
    'https://[::1]/',
  ])('rejects private target %s', (input) => {
    expect(canonicalizePublicUrl(input, { mode: 'local' })).toEqual({
      ok: false,
      reason: 'private_target',
    });
  });

  it('rejects script schemes, URL credentials, and sensitive shared query values', () => {
    expect(canonicalizePublicUrl('javascript:alert(1)', { mode: 'local' })).toMatchObject({
      ok: false,
      reason: 'unsafe_scheme',
    });
    expect(
      canonicalizePublicUrl('https://user:pass@example.com/', { mode: 'local' }),
    ).toMatchObject({
      ok: false,
      reason: 'credentials_present',
    });
    expect(
      canonicalizePublicUrl('https://example.com/?access_token=secret', { mode: 'shared' }),
    ).toMatchObject({
      ok: false,
      reason: 'sensitive_query',
    });
  });

  it('only permits a fixed loopback demo origin when explicitly supplied', () => {
    expect(
      canonicalizePublicUrl('http://localhost:4173/demo/source/policy', {
        mode: 'local',
        allowFixedDemoOrigin: 'http://localhost:4173',
      }).ok,
    ).toBe(true);
  });
});

describe('isPrivateHostname', () => {
  it('recognizes reserved IPv4 ranges without classifying public documentation hosts', () => {
    expect(isPrivateHostname('169.254.10.1')).toBe(true);
    expect(isPrivateHostname('172.31.255.254')).toBe(true);
    expect(isPrivateHostname('192.168.1.1')).toBe(true);
    expect(isPrivateHostname('example.com')).toBe(false);
  });
});
