import {
  collectCitations,
  createDebouncedObserver,
  hashVisibleText,
  insertAnchorAfter,
  stableElementId,
} from './dom.js';
import type { AdapterOptions, AiSurfaceAdapter } from './types.js';
import type { DetectedAnswer } from '../shared/types.js';

export function createSyntheticAdapter(options: AdapterOptions = {}): AiSurfaceAdapter {
  return {
    id: 'synthetic-v1',
    matches(location): boolean {
      return (
        location.protocol === 'chrome-extension:' &&
        ['/fixtures/synthetic-ai.html', '/fixtures/synthetic-permission.html'].some((path) =>
          location.pathname.endsWith(path),
        )
      );
    },
    async scan(document): Promise<readonly DetectedAnswer[]> {
      if (document.documentElement.dataset.nowproofFixture !== 'synthetic-ai') return [];
      return Promise.all(
        [...document.querySelectorAll('[data-nowproof-answer]')].map(
          async (element, index): Promise<DetectedAnswer> => ({
            adapterId: 'synthetic-v1',
            stableLocalId: stableElementId(element, `synthetic-${index}`),
            element,
            answerTextHash: await hashVisibleText(element),
            citations: collectCitations(element, 'a[data-nowproof-citation][href]', {
              baseUrl: document.baseURI,
              ...(options.extensionOrigin === undefined
                ? {}
                : { extensionOrigin: options.extensionOrigin }),
            }),
          }),
        ),
      );
    },
    observe: createDebouncedObserver,
    renderAnchor(answer, anchorHost): void {
      insertAnchorAfter(answer.element, anchorHost);
    },
  };
}
