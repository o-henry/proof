import type { ExtractedBlockInput, ExtractedBlockKind } from '@nowproof/source-fingerprint';

const MAX_BLOCKS = 2_500;
const MAX_EXTRACTED_CHARACTERS = 500_000;
const REMOVE_SELECTOR = [
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'canvas',
  'nav',
  'footer',
  '[role="banner"]',
  '[role="navigation"]',
  '[role="toolbar"]',
  '[aria-hidden="true"]',
].join(',');
const BLOCK_SELECTOR = 'h1,h2,h3,h4,h5,h6,p,li,tr,blockquote,pre,dt,dd';

export function extractBlocksFromHtml(html: string): readonly ExtractedBlockInput[] {
  // DOMParser is used only as a detached text extractor. Parsed nodes are never
  // inserted into an extension page or the host page.
  const document = new DOMParser().parseFromString(html, 'text/html');
  for (const element of document.querySelectorAll(REMOVE_SELECTOR)) element.remove();

  const blocks: ExtractedBlockInput[] = [];
  let extractedCharacters = 0;
  for (const element of document.querySelectorAll(BLOCK_SELECTOR)) {
    if (blocks.length >= MAX_BLOCKS || extractedCharacters >= MAX_EXTRACTED_CHARACTERS) break;
    const text = clampText(
      textWithoutNestedBlocks(element),
      MAX_EXTRACTED_CHARACTERS - extractedCharacters,
    );
    if (text.length < 2) continue;
    blocks.push({ kind: blockKind(element), text });
    extractedCharacters += text.length;
  }

  if (blocks.length === 0) {
    const fallback = clampText(
      document.body?.textContent ?? '',
      MAX_EXTRACTED_CHARACTERS - extractedCharacters,
    );
    if (fallback.length >= 2) blocks.push({ kind: 'other', text: fallback });
  }
  return blocks;
}

export function extractBlocksFromPlainText(text: string): readonly ExtractedBlockInput[] {
  const blocks: ExtractedBlockInput[] = [];
  let extractedCharacters = 0;
  const segments = text.split(/\n\s*\n|\n/gu);
  for (const segment of segments) {
    if (blocks.length >= MAX_BLOCKS || extractedCharacters >= MAX_EXTRACTED_CHARACTERS) break;
    const normalized = clampText(segment, MAX_EXTRACTED_CHARACTERS - extractedCharacters);
    if (normalized.length < 2) continue;
    blocks.push({ kind: 'paragraph', text: normalized });
    extractedCharacters += normalized.length;
  }
  return blocks;
}

function blockKind(element: Element): ExtractedBlockKind {
  const tag = element.tagName.toLowerCase();
  if (/^h[1-6]$/u.test(tag)) return 'heading';
  if (tag === 'li' || tag === 'dt' || tag === 'dd') return 'list_item';
  if (tag === 'tr') return 'table_row';
  if (tag === 'p' || tag === 'blockquote' || tag === 'pre') return 'paragraph';
  return 'other';
}

function textWithoutNestedBlocks(root: Element): string {
  const fragments: string[] = [];
  const visit = (node: Node): void => {
    if (node !== root && node instanceof Element && node.matches(BLOCK_SELECTOR)) return;
    if (node.nodeType === Node.TEXT_NODE) {
      fragments.push(node.textContent ?? '');
      return;
    }
    for (const child of node.childNodes) visit(child);
  };
  visit(root);
  return fragments.join('');
}

function clampText(value: string, maximum: number): string {
  if (maximum <= 0) return '';
  const normalized = value.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  return normalized.length <= maximum ? normalized : normalized.slice(0, maximum);
}
