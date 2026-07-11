import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DetectedAnswer } from '../src/shared/types.js';
import { createSourceWatchAnchor } from '../src/ui/source-watch-anchor.js';
import { installDom } from './dom.js';

describe('Source Watch anchor UI', () => {
  beforeEach(() => {
    installDom('<!doctype html><body></body>');
  });

  it('renders untrusted labels as text inside an isolated shadow root', () => {
    installChromeMock(() => Promise.resolve({ ok: false, code: 'check_failed' }));
    const host = createSourceWatchAnchor(answer('<img src=x onerror=alert(1)>'));
    document.body.append(host);
    expect(host.shadowRoot?.querySelector('img')).toBeNull();
    expect(host.shadowRoot?.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('asks for explicit origin permission before starting a public fetch', async () => {
    const sendMessage = installChromeMock(() =>
      Promise.resolve({
        ok: false,
        code: 'permission_required',
        origins: ['https://example.com/*'],
        watchId: `sha256:${'b'.repeat(64)}`,
      }),
    );
    const host = createSourceWatchAnchor(answer('Policy'));
    document.body.append(host);
    const buttons = host.shadowRoot?.querySelectorAll('button');
    buttons?.[0]?.click();
    buttons?.[1]?.click();
    await vi.waitFor(() =>
      expect(host.shadowRoot?.textContent).toContain('출처 권한 설정 열기 · 1개'),
    );
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0]?.[0]).toMatchObject({ type: 'NP_START_WATCH' });
  });
});

function answer(title: string): DetectedAnswer {
  return {
    adapterId: 'synthetic-v1',
    stableLocalId: 'answer-1',
    element: document.createElement('article'),
    answerTextHash: `sha256:${'a'.repeat(64)}`,
    citations: [{ url: 'https://example.com/policy', title, citedText: 'Policy text' }],
  };
}

function installChromeMock(
  response: (request: unknown) => Promise<unknown>,
): ReturnType<typeof vi.fn> {
  const sendMessage = vi.fn(response);
  Object.assign(globalThis, { chrome: { runtime: { sendMessage } } });
  return sendMessage;
}
