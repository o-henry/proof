import { describe, expect, it } from 'vitest';

import { resolveApiBaseUrl } from '../src/lib/config.js';

describe('web API configuration', () => {
  it('allows local HTTP development and production HTTPS', () => {
    expect(resolveApiBaseUrl('http://127.0.0.1:8787', 'http://127.0.0.1:5173/', false).origin).toBe(
      'http://127.0.0.1:8787',
    );
    expect(
      resolveApiBaseUrl('https://api.example.test', 'https://app.example.test', true).origin,
    ).toBe('https://api.example.test');
  });

  it('rejects credentials, query strings, and non-local insecure endpoints', () => {
    expect(() =>
      resolveApiBaseUrl('https://user:pass@example.test', 'https://app.example.test', true),
    ).toThrow('credentials');
    expect(() =>
      resolveApiBaseUrl('https://api.example.test?token=secret', 'https://app.example.test', true),
    ).toThrow('query');
    expect(() =>
      resolveApiBaseUrl('https://api.example.test/v1', 'https://app.example.test', true),
    ).toThrow('path');
    expect(() =>
      resolveApiBaseUrl('http://api.example.test', 'https://app.example.test', true),
    ).toThrow('HTTPS');
  });
});
