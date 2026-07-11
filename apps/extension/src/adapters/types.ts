import type { DetectedAnswer } from '../shared/types.js';

export interface AiSurfaceAdapter {
  readonly id: string;
  matches(location: Location): boolean;
  scan(document: Document): Promise<readonly DetectedAnswer[]>;
  observe(document: Document, onChange: () => void): () => void;
  renderAnchor(answer: DetectedAnswer, anchorHost: HTMLElement): void;
}

export interface AdapterOptions {
  readonly extensionOrigin?: string;
}
