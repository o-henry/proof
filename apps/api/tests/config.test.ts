import { describe, expect, it } from 'vitest';

import { ConfigurationError, loadConfig } from '../src/config.js';

describe('API configuration', () => {
  it('requires a database and explicit CORS origins in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(ConfigurationError);
    expect(() =>
      loadConfig({ NODE_ENV: 'production', DATABASE_URL: 'postgres://localhost/nowproof' }),
    ).toThrow('CORS_ALLOWED_ORIGINS');
  });

  it('rejects wildcard and path-bearing CORS entries', () => {
    expect(() => loadConfig({ NODE_ENV: 'test', CORS_ALLOWED_ORIGINS: '*' })).toThrow('Wildcard');
    expect(() =>
      loadConfig({ NODE_ENV: 'test', CORS_ALLOWED_ORIGINS: 'https://example.com/path' }),
    ).toThrow('without paths');
  });

  it('normalizes an explicit Chrome extension origin without a wildcard', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      CORS_ALLOWED_ORIGINS: 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    });

    expect(config.corsAllowedOrigins).toContain(
      'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    );
  });

  it('trusts no proxy by default and bounds an explicit proxy hop count', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).trustProxyHops).toBe(0);
    expect(loadConfig({ NODE_ENV: 'test', TRUST_PROXY_HOPS: '1' }).trustProxyHops).toBe(1);
    expect(() => loadConfig({ NODE_ENV: 'test', TRUST_PROXY_HOPS: '4' })).toThrow(
      'TRUST_PROXY_HOPS',
    );
  });
});
