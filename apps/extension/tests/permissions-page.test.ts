import { beforeEach, describe, expect, it, vi } from 'vitest';

import { installDom } from './dom.js';

describe('optional permission page', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('does not request host access until the visible grant button is clicked', async () => {
    const watchId = `sha256:${'c'.repeat(64)}`;
    installDom(
      `<!doctype html><body><main>
        <output id="domain-count"></output>
        <ul id="domain-list"></ul>
        <ul id="source-list"></ul>
        <button id="grant" disabled>도메인 접근 허용</button>
        <p id="status"></p>
      </main></body>`,
      `chrome-extension://fixture/permissions.html?watchId=${watchId}`,
    );
    const requestPermission = vi.fn(() => new Promise<boolean>(() => undefined));
    const sendMessage = vi.fn((request: unknown) => {
      if (
        typeof request === 'object' &&
        request !== null &&
        'type' in request &&
        request.type === 'NP_GET_PERMISSION_DETAILS'
      ) {
        return Promise.resolve({
          ok: true,
          permissionDetails: {
            watchId,
            origins: ['https://example.com/*'],
            sources: [{ title: 'Example source', origin: 'https://example.com' }],
          },
        });
      }
      return Promise.resolve({ ok: false, code: 'check_failed' });
    });
    Object.assign(globalThis, {
      chrome: {
        permissions: { request: requestPermission },
        runtime: { sendMessage },
      },
    });

    await import('../src/permissions/permissions.js');
    const button = document.getElementById('grant');
    if (!(button instanceof HTMLButtonElement)) throw new Error('missing_button');
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(requestPermission).not.toHaveBeenCalled();

    button.click();
    expect(requestPermission).toHaveBeenCalledWith({ origins: ['https://example.com/*'] });
    expect(button.disabled).toBe(true);
  });

  it('keeps the extension usable and starts no recheck when access is denied', async () => {
    const watchId = `sha256:${'d'.repeat(64)}`;
    installPermissionDom(watchId);
    const requestPermission = vi.fn(() => Promise.resolve(false));
    const sendMessage = vi.fn((request: unknown) =>
      Promise.resolve(permissionResponse(request, watchId)),
    );
    Object.assign(globalThis, {
      chrome: {
        permissions: { request: requestPermission },
        runtime: { sendMessage },
      },
    });

    await import('../src/permissions/permissions.js');
    const button = document.getElementById('grant');
    if (!(button instanceof HTMLButtonElement)) throw new Error('missing_button');
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    button.click();
    await vi.waitFor(() =>
      expect(document.getElementById('status')?.textContent).toContain(
        '어떤 출처 요청도 시작하지 않았습니다',
      ),
    );
    expect(
      sendMessage.mock.calls.some(
        ([request]) =>
          typeof request === 'object' &&
          request !== null &&
          'type' in request &&
          request.type === 'NP_RECHECK_WATCH',
      ),
    ).toBe(false);
  });
});

function installPermissionDom(watchId: string): void {
  installDom(
    `<!doctype html><body><main>
      <output id="domain-count"></output>
      <ul id="domain-list"></ul>
      <ul id="source-list"></ul>
      <button id="grant" disabled>도메인 접근 허용</button>
      <p id="status"></p>
    </main></body>`,
    `chrome-extension://fixture/permissions.html?watchId=${watchId}`,
  );
}

function permissionResponse(request: unknown, watchId: string): unknown {
  if (
    typeof request === 'object' &&
    request !== null &&
    'type' in request &&
    request.type === 'NP_GET_PERMISSION_DETAILS'
  ) {
    return {
      ok: true,
      permissionDetails: {
        watchId,
        origins: ['https://example.com/*'],
        sources: [{ title: 'Example source', origin: 'https://example.com' }],
      },
    };
  }
  return { ok: false, code: 'check_failed' };
}
