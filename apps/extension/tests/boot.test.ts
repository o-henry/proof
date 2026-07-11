import { describe, expect, it, vi } from 'vitest';

import { createSyntheticAdapter } from '../src/adapters/synthetic.js';
import type { AiSurfaceAdapter } from '../src/adapters/types.js';
import { bootContentScript } from '../src/content/boot.js';
import { installDom } from './dom.js';

describe('content-script coordinator', () => {
  it('detects dynamic answers once without duplicate anchors', async () => {
    installDom(
      '<!doctype html><html data-nowproof-fixture="synthetic-ai"><body></body></html>',
      'chrome-extension://fixture/fixtures/synthetic-ai.html',
    );
    const first = answerElement('answer-1');
    document.body.append(first);
    const stop = bootContentScript([
      createSyntheticAdapter({ extensionOrigin: 'chrome-extension://fixture' }),
    ]);
    await vi.waitFor(() =>
      expect(document.querySelectorAll('[data-nowproof-anchor-host]')).toHaveLength(1),
    );

    document.body.append(answerElement('answer-2'));
    await vi.waitFor(
      () => expect(document.querySelectorAll('[data-nowproof-anchor-host]')).toHaveLength(2),
      { timeout: 1_500 },
    );
    document.body.append(document.createTextNode('unrelated host mutation'));
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(document.querySelectorAll('[data-nowproof-anchor-host]')).toHaveLength(2);
    stop();
  });

  it('fails quietly when an upstream adapter selector breaks', async () => {
    installDom('<!doctype html><body><main>Host page remains available</main></body>');
    const failingAdapter: AiSurfaceAdapter = {
      id: 'failing-fixture',
      matches: () => true,
      scan: () => Promise.reject(new Error('selector_changed')),
      observe: () => () => undefined,
      renderAnchor: () => undefined,
    };
    bootContentScript([failingAdapter]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.querySelector('main')?.textContent).toBe('Host page remains available');
    expect(document.querySelector('[data-nowproof-anchor-host]')).toBeNull();
  });
});

function answerElement(id: string): HTMLElement {
  const article = document.createElement('article');
  article.dataset.nowproofAnswer = '';
  article.dataset.nowproofAnswerId = id;
  article.append(document.createTextNode(`Synthetic answer ${id} `));
  const citation = document.createElement('a');
  citation.dataset.nowproofCitation = '';
  citation.dataset.citedText = 'Public interval is 14 days';
  citation.href = 'source.html';
  citation.textContent = 'Rule';
  article.append(citation);
  return article;
}
