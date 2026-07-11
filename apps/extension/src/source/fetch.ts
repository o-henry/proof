import type { FetchOutcome } from '@nowproof/source-diff';

import { normalizeSourceUrl, type SourceUrlOptions } from './source-policy.js';

const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;

export type SourceFetchResult =
  | {
      readonly outcome: 'ok';
      readonly url: string;
      readonly httpStatus: number;
      readonly contentType: 'text/html' | 'text/plain';
      readonly text: string;
    }
  | {
      readonly outcome: Exclude<FetchOutcome, 'ok' | 'parse_error'>;
      readonly url: string;
      readonly httpStatus?: number;
    };

export interface FetchSourceOptions extends SourceUrlOptions {
  readonly fetchImplementation?: typeof fetch;
  readonly hasOriginPermission?: (origin: string) => Promise<boolean>;
  readonly timeoutMs?: number;
}

export async function fetchSourceText(
  input: string,
  options: FetchSourceOptions = {},
): Promise<SourceFetchResult> {
  const initial = normalizeSourceUrl(input, options);
  if (!initial.ok) return { outcome: 'blocked', url: input };

  const fetchImplementation = options.fetchImplementation ?? fetch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  let current = initial;
  try {
    for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
      if (
        !current.internal &&
        options.hasOriginPermission !== undefined &&
        !(await options.hasOriginPermission(current.origin))
      ) {
        return { outcome: 'blocked', url: current.url };
      }

      const response = await fetchImplementation(current.url, {
        cache: 'no-store',
        credentials: 'omit',
        headers: { accept: 'text/html,text/plain;q=0.9' },
        redirect: 'manual',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });

      if (response.type === 'opaqueredirect') {
        return { outcome: 'blocked', url: current.url };
      }
      if (response.status >= 300 && response.status < 400) {
        if (redirectCount === MAX_REDIRECTS) {
          return { outcome: 'blocked', url: current.url, httpStatus: response.status };
        }
        const location = response.headers.get('location');
        if (location === null) {
          return { outcome: 'http_error', url: current.url, httpStatus: response.status };
        }
        const redirected = normalizeSourceUrl(location, {
          baseUrl: current.url,
          ...(options.extensionOrigin === undefined
            ? {}
            : { extensionOrigin: options.extensionOrigin }),
        });
        if (!redirected.ok) {
          return { outcome: 'blocked', url: current.url, httpStatus: response.status };
        }
        current = redirected;
        continue;
      }
      if (!response.ok) {
        return { outcome: 'http_error', url: current.url, httpStatus: response.status };
      }

      const contentType = normalizeContentType(response.headers.get('content-type'));
      if (contentType === undefined) {
        return {
          outcome: 'unsupported_content',
          url: current.url,
          httpStatus: response.status,
        };
      }
      const declaredLength = Number(response.headers.get('content-length'));
      if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
        return {
          outcome: 'unsupported_content',
          url: current.url,
          httpStatus: response.status,
        };
      }

      const bytes = await readBoundedBody(response);
      if (bytes === undefined) {
        return {
          outcome: 'unsupported_content',
          url: current.url,
          httpStatus: response.status,
        };
      }
      return {
        outcome: 'ok',
        url: current.url,
        httpStatus: response.status,
        contentType,
        text: new TextDecoder().decode(bytes),
      };
    }
    return { outcome: 'blocked', url: current.url };
  } catch (error) {
    return {
      outcome: controller.signal.aborted || isAbortError(error) ? 'timeout' : 'network_error',
      url: current.url,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export class SourceFetchCoordinator {
  readonly #concurrency: number;
  readonly #minimumOriginIntervalMs: number;
  readonly #now: () => number;
  readonly #sleep: (milliseconds: number) => Promise<void>;
  readonly #originChains = new Map<string, Promise<void>>();
  readonly #lastStartByOrigin = new Map<string, number>();

  public constructor(
    options: {
      readonly concurrency?: number;
      readonly minimumOriginIntervalMs?: number;
      readonly now?: () => number;
      readonly sleep?: (milliseconds: number) => Promise<void>;
    } = {},
  ) {
    this.#concurrency = options.concurrency ?? 3;
    this.#minimumOriginIntervalMs = options.minimumOriginIntervalMs ?? 1_000;
    this.#now = options.now ?? Date.now;
    this.#sleep =
      options.sleep ??
      ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  }

  public async map<T>(
    urls: readonly string[],
    task: (url: string) => Promise<T>,
  ): Promise<readonly T[]> {
    const results = new Array<T>(urls.length);
    let nextIndex = 0;
    const worker = async (): Promise<void> => {
      while (nextIndex < urls.length) {
        const index = nextIndex;
        nextIndex += 1;
        const url = urls[index];
        if (url === undefined) continue;
        await this.#waitForOrigin(url);
        results[index] = await task(url);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(this.#concurrency, urls.length) }, async () => worker()),
    );
    return results;
  }

  async #waitForOrigin(input: string): Promise<void> {
    const origin = safeOrigin(input);
    const previous = this.#originChains.get(origin) ?? Promise.resolve();
    const current = previous
      .catch(() => undefined)
      .then(async () => {
        const elapsed = this.#now() - (this.#lastStartByOrigin.get(origin) ?? 0);
        const wait = Math.max(0, this.#minimumOriginIntervalMs - elapsed);
        if (wait > 0) await this.#sleep(wait);
        this.#lastStartByOrigin.set(origin, this.#now());
      });
    this.#originChains.set(origin, current);
    await current;
  }
}

async function readBoundedBody(response: Response): Promise<Uint8Array | undefined> {
  if (response.body === null) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        return undefined;
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function normalizeContentType(value: string | null): 'text/html' | 'text/plain' | undefined {
  const mediaType = value?.split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType === 'text/html' || mediaType === 'text/plain') return mediaType;
  return undefined;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function safeOrigin(input: string): string {
  try {
    return new URL(input).origin;
  } catch {
    return 'invalid';
  }
}
