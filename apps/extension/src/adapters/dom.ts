import { sha256Digest } from '@nowproof/protocol/browser';

import { normalizeSourceUrl } from '../source/source-policy.js';
import {
  MAX_CITATIONS_PER_ANSWER,
  MAX_CITATION_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
  type CitationReference,
} from '../shared/types.js';

const MULTIPLE_WHITESPACE = /\s+/gu;

export async function hashVisibleText(element: Element): Promise<`sha256:${string}`> {
  const normalized = normalizeVisibleText(element.textContent ?? '');
  return sha256Digest(normalized);
}

export function normalizeVisibleText(value: string): string {
  return value.normalize('NFKC').replace(MULTIPLE_WHITESPACE, ' ').trim();
}

export function collectCitations(
  root: Element,
  selector: string,
  options: { readonly baseUrl: string; readonly extensionOrigin?: string },
): CitationReference[] {
  const citations: CitationReference[] = [];
  const seen = new Set<string>();
  for (const candidate of root.querySelectorAll<HTMLAnchorElement>(selector)) {
    if (citations.length >= MAX_CITATIONS_PER_ANSWER) break;
    const normalized = normalizeSourceUrl(candidate.href, options);
    if (!normalized.ok || seen.has(normalized.url)) continue;
    seen.add(normalized.url);

    const rawTitle = normalizeVisibleText(
      candidate.getAttribute('aria-label') ?? candidate.textContent ?? '',
    );
    const rawCitation = normalizeVisibleText(candidate.dataset.citedText ?? rawTitle);
    const title = truncate(rawTitle, MAX_TITLE_LENGTH);
    const citedText =
      rawCitation.length >= 4 ? truncate(rawCitation, MAX_CITATION_TEXT_LENGTH) : '';
    citations.push({
      url: normalized.url,
      ...(title.length > 0 ? { title } : {}),
      ...(citedText.length >= 4 ? { citedText } : {}),
    });
  }
  return citations;
}

export function createDebouncedObserver(document: Document, onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const observer = new MutationObserver(() => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(onChange, 350);
  });
  if (document.body !== null) {
    observer.observe(document.body, { childList: true, subtree: true });
  }
  return () => {
    observer.disconnect();
    if (timer !== undefined) clearTimeout(timer);
  };
}

export function insertAnchorAfter(answer: Element, anchorHost: HTMLElement): void {
  const parent = answer.parentElement;
  if (parent === null) return;
  answer.insertAdjacentElement('afterend', anchorHost);
}

export function stableElementId(element: Element, fallback: string): string {
  const candidates = [
    element.getAttribute('data-nowproof-answer-id'),
    element.getAttribute('data-message-id'),
    element.getAttribute('data-testid'),
    element.id,
  ];
  return (
    candidates.find((candidate) => candidate !== null && candidate.trim().length > 0) ?? fallback
  );
}

function truncate(value: string, maximum: number): string {
  return value.length <= maximum ? value : `${value.slice(0, maximum - 1)}…`;
}
