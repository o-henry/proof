import { beforeEach, describe, expect, it } from 'vitest';

import { extractBlocksFromHtml, extractBlocksFromPlainText } from '../src/offscreen/extract.js';
import { installDom } from './dom.js';

describe('detached source extraction', () => {
  beforeEach(() => {
    installDom('<!doctype html><body></body>');
  });

  it('keeps semantic text while removing scripts, navigation, and volatile chrome', () => {
    const blocks = extractBlocksFromHtml(`
      <nav>Ignore navigation</nav>
      <main>
        <h1>Refund policy</h1>
        <p>Refund requests are accepted for 14 days.</p>
        <script>globalThis.stolen = true</script>
        <table><tr><td>Plan</td><td>14 days</td></tr></table>
      </main>
      <footer>Ignore footer</footer>
    `);
    expect(blocks).toEqual([
      { kind: 'heading', text: 'Refund policy' },
      { kind: 'paragraph', text: 'Refund requests are accepted for 14 days.' },
      { kind: 'table_row', text: 'Plan14 days' },
    ]);
    expect((globalThis as { stolen?: boolean }).stolen).toBeUndefined();
  });

  it('returns hostile markup as inert text and never inserts it into the live document', () => {
    const blocks = extractBlocksFromHtml(
      '<main><p>&lt;img src=x onerror=alert(1)&gt; policy changed</p></main>',
    );
    expect(blocks[0]?.text).toContain('<img');
    expect(document.querySelector('img')).toBeNull();
  });

  it('extracts bounded plain-text paragraphs', () => {
    expect(extractBlocksFromPlainText('First paragraph\n\nSecond paragraph')).toEqual([
      { kind: 'paragraph', text: 'First paragraph' },
      { kind: 'paragraph', text: 'Second paragraph' },
    ]);
  });

  it('normalizes Korean text and tolerates malformed HTML', () => {
    expect(extractBlocksFromHtml('<main><h1>점검 정책<p>공개   점검은 14일마다')).toEqual([
      { kind: 'heading', text: '점검 정책' },
      { kind: 'paragraph', text: '공개 점검은 14일마다' },
    ]);
  });
});
