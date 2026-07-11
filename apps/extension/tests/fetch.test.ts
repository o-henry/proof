import { describe, expect, it, vi } from 'vitest';

import { SourceFetchCoordinator, fetchSourceText } from '../src/source/fetch.js';

describe('safe source fetching', () => {
  it('omits credentials, disables caching, and accepts bounded HTML', async () => {
    const fetchImplementation = vi.fn<typeof fetch>((_input, init) => {
      expect(init).toMatchObject({
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'manual',
        referrerPolicy: 'no-referrer',
      });
      return Promise.resolve(
        new Response('<main><p>Policy</p></main>', {
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
      );
    });
    await expect(
      fetchSourceText('https://example.com/policy', {
        fetchImplementation,
        hasOriginPermission: () => Promise.resolve(true),
      }),
    ).resolves.toMatchObject({
      outcome: 'ok',
      contentType: 'text/html',
      text: '<main><p>Policy</p></main>',
    });
    expect(fetchImplementation).toHaveBeenCalledTimes(1);
  });

  it('blocks private targets before issuing any network request', async () => {
    const fetchImplementation = vi.fn<typeof fetch>();
    await expect(
      fetchSourceText('https://127.0.0.1/admin', { fetchImplementation }),
    ).resolves.toEqual({ outcome: 'blocked', url: 'https://127.0.0.1/admin' });
    expect(fetchImplementation).not.toHaveBeenCalled();
  });

  it('does not follow a redirect into a private network', async () => {
    const fetchImplementation = vi.fn<typeof fetch>(async () =>
      Promise.resolve(
        new Response(null, {
          status: 302,
          headers: { location: 'https://192.168.1.1/admin' },
        }),
      ),
    );
    await expect(
      fetchSourceText('https://example.com/redirect', {
        fetchImplementation,
        hasOriginPermission: () => Promise.resolve(true),
      }),
    ).resolves.toMatchObject({ outcome: 'blocked' });
    expect(fetchImplementation).toHaveBeenCalledTimes(1);
  });

  it('rejects unsupported content types without reading a body as source text', async () => {
    await expect(
      fetchSourceText('https://example.com/archive.zip', {
        fetchImplementation: () =>
          Promise.resolve(
            new Response(new Uint8Array([1, 2, 3]), {
              headers: { 'content-type': 'application/zip' },
            }),
          ),
        hasOriginPermission: () => Promise.resolve(true),
      }),
    ).resolves.toMatchObject({ outcome: 'unsupported_content' });
  });

  it('never exceeds three concurrent source tasks', async () => {
    const coordinator = new SourceFetchCoordinator({ minimumOriginIntervalMs: 0 });
    let active = 0;
    let maximum = 0;
    await coordinator.map(
      Array.from({ length: 8 }, (_, index) => `https://source-${index}.example/policy`),
      async () => {
        active += 1;
        maximum = Math.max(maximum, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active -= 1;
        return true;
      },
    );
    expect(maximum).toBe(3);
  });
});
