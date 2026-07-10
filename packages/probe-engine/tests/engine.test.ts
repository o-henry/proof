import { describe, expect, it, vi } from 'vitest';

import { runLocalOriginProbe, runProbe, type ProbeRecipe } from '../src/index.js';
import { validRecipe } from './fixtures.js';

const noSleep = (): Promise<void> => Promise.resolve();

type ProbeEndpoint = ProbeRecipe['endpoints'][number];
type EndpointChanges = Omit<Partial<ProbeEndpoint>, 'contentExpectation'> & {
  contentExpectation?: ProbeEndpoint['contentExpectation'] | null;
};

function withEndpoint(recipe: ProbeRecipe, changes: EndpointChanges): ProbeRecipe {
  const { contentExpectation, ...otherChanges } = changes;
  const original = recipe.endpoints.at(0);
  if (original === undefined) throw new Error('Test recipe has no endpoint.');
  const endpoint: ProbeEndpoint = { ...original, ...otherChanges };
  if (contentExpectation === null) delete endpoint.contentExpectation;
  if (contentExpectation !== undefined && contentExpectation !== null) {
    endpoint.contentExpectation = contentExpectation;
  }
  return {
    ...recipe,
    endpoints: [endpoint],
  };
}

function fixedClock(): () => number {
  let value = 0;
  return () => {
    value += 25;
    return value;
  };
}

describe('runProbe', () => {
  it.each([200, 204])('classifies expected HTTP %s as reachable', async (status) => {
    const recipe = withEndpoint(validRecipe(), {
      method: 'HEAD',
      successStatus: [status],
      contentExpectation: null,
    });
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response(null, { status })));
    const result = await runProbe(recipe, {
      fetchFn,
      sleep: noSleep,
      nowMilliseconds: fixedClock(),
    });

    expect(result.value).toMatchObject({ attemptCount: 3, successCount: 3, outcome: 'ok' });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('omits credentials, cache, referrer, and automatic redirects', async () => {
    const recipe = withEndpoint(validRecipe(), { contentExpectation: null });
    const calls: RequestInit[] = [];
    const fetchFn: typeof fetch = (_input, init) => {
      calls.push(init ?? {});
      return Promise.resolve(new Response(null, { status: 200 }));
    };
    await runProbe(recipe, { fetchFn, sleep: noSleep, nowMilliseconds: fixedClock() });
    expect(calls).toHaveLength(3);
    expect(calls[0]).toMatchObject({
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'manual',
      referrerPolicy: 'no-referrer',
    });
  });

  it('follows reviewed public redirects and counts them', async () => {
    const recipe = withEndpoint(validRecipe(), { contentExpectation: null });
    const fetchFn: typeof fetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      return Promise.resolve(
        url.includes('/next')
          ? new Response(null, { status: 200 })
          : new Response(null, {
              status: 302,
              headers: { Location: 'https://example.com/next' },
            }),
      );
    };
    const result = await runProbe(recipe, {
      fetchFn,
      sleep: noSleep,
      nowMilliseconds: fixedClock(),
    });
    expect(result.value).toMatchObject({ outcome: 'ok', redirectCount: 1 });
  });

  it('blocks a redirect into a private network', async () => {
    const fetchFn: typeof fetch = () =>
      Promise.resolve(
        new Response(null, {
          status: 302,
          headers: { Location: 'http://127.0.0.1/admin' },
        }),
      );
    const result = await runProbe(validRecipe(), {
      fetchFn,
      sleep: noSleep,
      nowMilliseconds: fixedClock(),
    });
    expect(result.value).toMatchObject({ successCount: 0, outcome: 'blocked' });
  });

  it('does not follow redirects when the recipe forbids them', async () => {
    const recipe = withEndpoint(validRecipe(), { allowRedirects: false });
    const fetchFn: typeof fetch = () =>
      Promise.resolve(
        new Response(null, {
          status: 302,
          headers: { Location: 'https://example.com/next' },
        }),
      );
    const result = await runProbe(recipe, {
      fetchFn,
      sleep: noSleep,
      nowMilliseconds: fixedClock(),
    });
    expect(result.value).toMatchObject({ successCount: 0, outcome: 'http_error' });
  });

  it.each([404, 500])('classifies unexpected HTTP %s without reading a body', async (status) => {
    const fetchFn: typeof fetch = () => Promise.resolve(new Response('do not retain', { status }));
    const result = await runProbe(validRecipe(), {
      fetchFn,
      sleep: noSleep,
      nowMilliseconds: fixedClock(),
    });
    expect(result.value).toMatchObject({
      successCount: 0,
      outcome: 'http_error',
      statusCode: status,
    });
  });

  it('distinguishes content mismatch from reachability failure', async () => {
    const fetchFn: typeof fetch = () =>
      Promise.resolve(new Response('Different page', { status: 200 }));
    const result = await runProbe(validRecipe(), {
      fetchFn,
      sleep: noSleep,
      nowMilliseconds: fixedClock(),
    });
    expect(result.value).toMatchObject({ successCount: 0, outcome: 'content_mismatch' });
  });

  it('aborts classification when the reviewed response-byte ceiling is crossed', async () => {
    const recipe = withEndpoint(validRecipe(), { maxResponseBytes: 4 });
    const fetchFn: typeof fetch = () =>
      Promise.resolve(new Response('More than four bytes', { status: 200 }));
    const result = await runProbe(recipe, {
      fetchFn,
      sleep: noSleep,
      nowMilliseconds: fixedClock(),
    });
    expect(result.value).toMatchObject({ successCount: 0, outcome: 'blocked' });
  });

  it('maps browser-indistinguishable transport failures to unknown', async () => {
    const fetchFn: typeof fetch = () => Promise.reject(new TypeError('Failed to fetch'));
    const result = await runProbe(validRecipe(), {
      fetchFn,
      sleep: noSleep,
      nowMilliseconds: fixedClock(),
    });
    expect(result.value).toMatchObject({ successCount: 0, outcome: 'unknown' });
  });

  it('maps abort failures to timeout without inventing DNS or TLS stages', async () => {
    const fetchFn: typeof fetch = () => Promise.reject(new DOMException('Aborted', 'AbortError'));
    const result = await runProbe(validRecipe(), {
      fetchFn,
      sleep: noSleep,
      nowMilliseconds: fixedClock(),
    });
    expect(result.value).toMatchObject({ successCount: 0, outcome: 'timeout' });
  });

  it('keeps a flaky mixed result unknown', async () => {
    let attempt = 0;
    const fetchFn: typeof fetch = () => {
      attempt += 1;
      return Promise.resolve(
        new Response(attempt === 2 ? 'Different page' : 'Example Domain', { status: 200 }),
      );
    };
    const result = await runProbe(validRecipe(), {
      fetchFn,
      sleep: noSleep,
      nowMilliseconds: fixedClock(),
    });
    expect(result.value).toMatchObject({ attemptCount: 3, successCount: 2, outcome: 'unknown' });
  });

  it('checks only the origin root and falls back from HEAD to a small GET', async () => {
    const calls: { method: string | undefined; url: string }[] = [];
    const fetchFn: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      calls.push({ method: init?.method, url });
      return Promise.resolve(
        init?.method === 'HEAD'
          ? new Response(null, { status: 405 })
          : new Response('ignored body', { status: 200 }),
      );
    };
    const result = await runLocalOriginProbe('https://example.com/private/path?token=local#part', {
      fetchFn,
      sleep: noSleep,
      nowMilliseconds: fixedClock(),
    });
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(6);
    expect(calls.every((call) => call.url === 'https://example.com/')).toBe(true);
    expect(calls.slice(0, 3).every((call) => call.method === 'HEAD')).toBe(true);
    expect(calls.slice(3).every((call) => call.method === 'GET')).toBe(true);
  });

  it('rejects local and private current-origin checks before fetch', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const result = await runLocalOriginProbe('http://127.0.0.1/admin', { fetchFn });
    expect(result).toEqual({ ok: false, reason: 'unsafe_target' });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
