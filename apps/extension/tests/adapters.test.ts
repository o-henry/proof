import { describe, expect, it } from 'vitest';

import { createChatGptAdapter } from '../src/adapters/chatgpt.js';
import { createSyntheticAdapter } from '../src/adapters/synthetic.js';
import { installDom } from './dom.js';

describe('AI surface adapters', () => {
  it('detects the synthetic fixture with a stable id and local citations', async () => {
    const dom = installDom(
      `<!doctype html><html data-nowproof-fixture="synthetic-ai"><body>
        <article data-nowproof-answer data-nowproof-answer-id="answer-1">
          Synthetic answer
          <a data-nowproof-citation data-cited-text="Public interval is 14 days" href="source.html">Rule</a>
        </article>
      </body></html>`,
      'chrome-extension://fixture/fixtures/synthetic-ai.html',
    );
    const adapter = createSyntheticAdapter({ extensionOrigin: 'chrome-extension://fixture' });
    expect(adapter.matches(dom.window.location)).toBe(true);
    const answers = await adapter.scan(dom.window.document);
    expect(answers).toHaveLength(1);
    expect(answers[0]).toMatchObject({
      adapterId: 'synthetic-v1',
      stableLocalId: 'answer-1',
      citations: [
        {
          url: 'chrome-extension://fixture/fixtures/source.html',
          title: 'Rule',
          citedText: 'Public interval is 14 days',
        },
      ],
    });
    expect(answers[0]?.answerTextHash).toMatch(/^sha256:[a-f0-9]{64}$/u);
  });

  it('detects cited ChatGPT assistant turns without capturing the answer text', async () => {
    const dom = installDom(`<!doctype html><body>
      <article data-testid="conversation-turn-7">
        <div data-message-author-role="assistant" data-message-id="message-7">
          Answer body that remains local.
          <a href="https://docs.example.com/policy#section">Policy source</a>
          <a href="https://chatgpt.com/share/example">Internal action</a>
        </div>
      </article>
    </body>`);
    const adapter = createChatGptAdapter();
    expect(adapter.matches(dom.window.location)).toBe(true);
    const answers = await adapter.scan(dom.window.document);
    expect(answers).toHaveLength(1);
    expect(answers[0]?.stableLocalId).toBe('conversation-turn-7');
    expect(answers[0]?.citations).toEqual([
      {
        url: 'https://docs.example.com/policy',
        title: 'Policy source',
        citedText: 'Policy source',
      },
    ]);
    expect(answers[0]).not.toHaveProperty('answerText');
  });
});
