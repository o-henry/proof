import { extractBlocksFromHtml, extractBlocksFromPlainText } from './extract.js';

export interface ExtractSourceRequest {
  readonly type: 'NP_EXTRACT_SOURCE';
  readonly contentType: 'text/html' | 'text/plain';
  readonly text: string;
}

export type ExtractSourceResponse =
  | { readonly ok: true; readonly blocks: ReturnType<typeof extractBlocksFromHtml> }
  | { readonly ok: false; readonly code: 'invalid_extract_request' | 'parse_error' };

const MAX_INPUT_CHARACTERS = 5_250_000;

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!isExtractSourceRequest(message)) return false;
  try {
    const blocks =
      message.contentType === 'text/html'
        ? extractBlocksFromHtml(message.text)
        : extractBlocksFromPlainText(message.text);
    sendResponse({ ok: true, blocks } satisfies ExtractSourceResponse);
  } catch {
    sendResponse({ ok: false, code: 'parse_error' } satisfies ExtractSourceResponse);
  }
  return false;
});

function isExtractSourceRequest(value: unknown): value is ExtractSourceRequest {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    record.type === 'NP_EXTRACT_SOURCE' &&
    (record.contentType === 'text/html' || record.contentType === 'text/plain') &&
    typeof record.text === 'string' &&
    record.text.length <= MAX_INPUT_CHARACTERS &&
    Object.keys(record).every((key) => ['type', 'contentType', 'text'].includes(key))
  );
}
