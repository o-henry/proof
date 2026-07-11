import {
  collectCitations,
  createDebouncedObserver,
  hashVisibleText,
  insertAnchorAfter,
  stableElementId,
} from './dom.js';
import type { AdapterOptions, AiSurfaceAdapter } from './types.js';
import type { DetectedAnswer } from '../shared/types.js';

const ASSISTANT_SELECTOR = '[data-message-author-role="assistant"]';

export function createChatGptAdapter(options: AdapterOptions = {}): AiSurfaceAdapter {
  return {
    id: 'chatgpt-v1',
    matches(location): boolean {
      return location.protocol === 'https:' && location.hostname === 'chatgpt.com';
    },
    async scan(document): Promise<readonly DetectedAnswer[]> {
      const answerElements = [...document.querySelectorAll(ASSISTANT_SELECTOR)];
      const detected = await Promise.all(
        answerElements.map(async (element, index): Promise<DetectedAnswer | undefined> => {
          const citations = collectCitations(element, 'a[href]', {
            baseUrl: document.baseURI,
            ...(options.extensionOrigin === undefined
              ? {}
              : { extensionOrigin: options.extensionOrigin }),
          }).filter((citation) => {
            try {
              return new URL(citation.url).hostname !== 'chatgpt.com';
            } catch {
              return false;
            }
          });
          if (citations.length === 0) return undefined;
          const turn = element.closest<HTMLElement>('[data-testid^="conversation-turn-"]');
          return {
            adapterId: 'chatgpt-v1',
            stableLocalId: stableElementId(turn ?? element, `assistant-${index}`),
            element,
            answerTextHash: await hashVisibleText(element),
            citations,
          };
        }),
      );
      return detected.filter((answer): answer is DetectedAnswer => answer !== undefined);
    },
    observe: createDebouncedObserver,
    renderAnchor(answer, anchorHost): void {
      insertAnchorAfter(answer.element, anchorHost);
    },
  };
}
