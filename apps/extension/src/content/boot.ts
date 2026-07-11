import type { AiSurfaceAdapter } from '../adapters/types.js';
import { createSourceWatchAnchor } from '../ui/source-watch-anchor.js';

export function bootContentScript(adapters: readonly AiSurfaceAdapter[]): () => void {
  const adapter = adapters.find((candidate) => candidate.matches(window.location));
  if (adapter === undefined) return () => undefined;

  const rendered = new WeakSet<Element>();
  let scanning = false;
  let rescanRequested = false;

  const scan = async (): Promise<void> => {
    if (scanning) {
      rescanRequested = true;
      return;
    }
    scanning = true;
    try {
      let answers: Awaited<ReturnType<AiSurfaceAdapter['scan']>>;
      try {
        answers = await adapter.scan(document);
      } catch {
        // NP_ADAPTER_SCAN_FAILED: host-page enhancement is fail-quiet so an
        // upstream DOM change never interferes with the AI surface itself.
        return;
      }
      for (const answer of answers) {
        if (answer.citations.length === 0 || rendered.has(answer.element)) continue;
        const anchor = createSourceWatchAnchor(answer);
        adapter.renderAnchor(answer, anchor);
        rendered.add(answer.element);
      }
    } finally {
      scanning = false;
      if (rescanRequested) {
        rescanRequested = false;
        void scan();
      }
    }
  };

  const stopObserving = adapter.observe(document, () => {
    void scan();
  });
  void scan();
  return stopObserving;
}
