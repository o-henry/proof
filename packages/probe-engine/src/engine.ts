import { canonicalizePublicUrl, sha256Digest, type NetworkProbeValue } from '@nowproof/protocol';

import type { ProbeEndpoint, ProbeRecipe } from './schema.js';

export interface ProbeAttemptResult {
  readonly outcome: NetworkProbeValue['outcome'];
  readonly latencyMs: number;
  readonly statusCode?: number;
  readonly redirectCount: number;
  readonly responseClass: NonNullable<NetworkProbeValue['responseClass']>;
}

export interface ProbeRunResult {
  readonly value: NetworkProbeValue;
  readonly attempts: readonly ProbeAttemptResult[];
}

export interface ProbeRunOptions {
  readonly fetchFn?: typeof fetch;
  readonly sleep?: (milliseconds: number) => Promise<void>;
  readonly random?: () => number;
  readonly nowMilliseconds?: () => number;
  readonly attemptCount?: number;
}

export type LocalOriginProbeResult =
  | { readonly ok: true; readonly result: ProbeRunResult }
  | { readonly ok: false; readonly reason: 'invalid_url' | 'unsafe_target' };

export async function runLocalOriginProbe(
  input: string,
  options: ProbeRunOptions = {},
): Promise<LocalOriginProbeResult> {
  const canonical = canonicalizePublicUrl(input, { mode: 'local' });
  if (!canonical.ok) {
    return {
      ok: false,
      reason: canonical.reason === 'invalid_url' ? 'invalid_url' : 'unsafe_target',
    };
  }

  const headRecipe = createLocalOriginRecipe(canonical.origin, 'HEAD');
  const headResult = await runProbe(headRecipe, options);
  if (headResult.value.outcome !== 'http_error') return { ok: true, result: headResult };

  const getRecipe = createLocalOriginRecipe(canonical.origin, 'GET');
  return { ok: true, result: await runProbe(getRecipe, options) };
}

export async function runProbe(
  recipe: ProbeRecipe,
  options: ProbeRunOptions = {},
): Promise<ProbeRunResult> {
  const endpoint = recipe.endpoints[0];
  if (endpoint === undefined) throw new Error('A validated recipe must contain an endpoint.');

  const fetchFn = options.fetchFn ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;
  const nowMilliseconds = options.nowMilliseconds ?? performance.now.bind(performance);
  const attemptCount = options.attemptCount ?? 3;
  if (!Number.isInteger(attemptCount) || attemptCount < 1 || attemptCount > 5) {
    throw new RangeError('attemptCount must be an integer between 1 and 5.');
  }

  const attempts: ProbeAttemptResult[] = [];
  for (let index = 0; index < attemptCount; index += 1) {
    attempts.push(await runAttempt(endpoint, fetchFn, nowMilliseconds));
    if (index < attemptCount - 1) {
      const jitterMilliseconds = 500 + Math.floor(random() * 501);
      await sleep(jitterMilliseconds);
    }
  }

  const successful = attempts.filter((attempt) => attempt.outcome === 'ok');
  const latencies = attempts.map((attempt) => attempt.latencyMs).sort((a, b) => a - b);
  const statuses = new Set(attempts.map((attempt) => attempt.statusCode).filter(isNumber));
  const outcome = aggregateOutcome(attempts);
  const responseClasses = new Set(attempts.map((attempt) => attempt.responseClass));

  return {
    attempts,
    value: {
      targetSlug: recipe.slug,
      recipeVersion: recipe.version,
      attemptCount,
      successCount: successful.length,
      outcome,
      ...(statuses.size === 1 ? { statusCode: [...statuses][0] } : {}),
      latencyMs: {
        min: latencies[0] ?? 0,
        median: median(latencies),
        max: latencies.at(-1) ?? 0,
      },
      redirectCount: Math.max(...attempts.map((attempt) => attempt.redirectCount)),
      responseClass: responseClasses.size === 1 ? (attempts[0]?.responseClass ?? 'none') : 'none',
    },
  };
}

async function runAttempt(
  endpoint: ProbeEndpoint,
  fetchFn: typeof fetch,
  nowMilliseconds: () => number,
): Promise<ProbeAttemptResult> {
  const startedAt = nowMilliseconds();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), endpoint.timeoutMs);
  let redirectCount = 0;
  let currentUrl = endpoint.url;

  try {
    while (true) {
      const response = await fetchFn(currentUrl, {
        method: endpoint.method,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'manual',
        referrerPolicy: 'no-referrer',
        headers: { Accept: 'text/html,text/plain;q=0.9,*/*;q=0.1' },
        signal: controller.signal,
      });

      if (isRedirectStatus(response.status)) {
        const location = response.headers.get('location');
        if (!endpoint.allowRedirects || location === null || redirectCount >= 5) {
          await discardBody(response);
          return attemptResult(
            'http_error',
            startedAt,
            nowMilliseconds,
            response.status,
            redirectCount,
          );
        }
        const redirectUrl = new URL(location, currentUrl).toString();
        const safeRedirect = canonicalizePublicUrl(redirectUrl, { mode: 'shared' });
        if (!safeRedirect.ok) {
          await discardBody(response);
          return attemptResult(
            'blocked',
            startedAt,
            nowMilliseconds,
            response.status,
            redirectCount,
          );
        }
        await discardBody(response);
        currentUrl = safeRedirect.canonicalUrl;
        redirectCount += 1;
        continue;
      }

      if (!endpoint.successStatus.includes(response.status)) {
        await discardBody(response);
        return attemptResult(
          'http_error',
          startedAt,
          nowMilliseconds,
          response.status,
          redirectCount,
        );
      }

      if (endpoint.contentExpectation === undefined) {
        await discardBody(response);
        return attemptResult('ok', startedAt, nowMilliseconds, response.status, redirectCount);
      }

      const content = await readLimitedText(response, endpoint.maxResponseBytes);
      const matches = await matchesExpectation(content, endpoint.contentExpectation);
      return attemptResult(
        matches ? 'ok' : 'content_mismatch',
        startedAt,
        nowMilliseconds,
        response.status,
        redirectCount,
      );
    }
  } catch (error: unknown) {
    const outcome =
      error instanceof ResponseTooLargeError
        ? 'blocked'
        : controller.signal.aborted || isAbortError(error)
          ? 'timeout'
          : 'unknown';
    return attemptResult(outcome, startedAt, nowMilliseconds, undefined, redirectCount);
  } finally {
    clearTimeout(timeout);
  }
}

async function readLimitedText(response: Response, maximumBytes: number): Promise<string> {
  if (response.body === null) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
        await reader.cancel();
        throw new ResponseTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const joined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(joined);
}

function createLocalOriginRecipe(origin: string, method: ProbeEndpoint['method']): ProbeRecipe {
  return {
    slug: 'local-origin',
    version: '1.0',
    displayName: new URL(origin).hostname,
    category: 'other',
    endpoints: [
      {
        url: `${origin}/`,
        method,
        timeoutMs: 5_000,
        successStatus: [200, 204],
        allowRedirects: true,
        maxResponseBytes: method === 'GET' ? 4_096 : 0,
      },
    ],
    ttlSeconds: 300,
    expectedAvailability: 'public',
    privacyNotes: 'Local-only current-origin reachability check. This recipe is never shared.',
    rateBudgetPerHour: 12,
  };
}

async function discardBody(response: Response): Promise<void> {
  if (response.body === null) return;
  try {
    await response.body.cancel();
  } catch {
    // A response may already be closed. No body data is retained in either case.
  }
}

async function matchesExpectation(
  value: string,
  expectation: NonNullable<ProbeEndpoint['contentExpectation']>,
): Promise<boolean> {
  switch (expectation.type) {
    case 'substring':
      return value.includes(expectation.value);
    case 'regex':
      return new RegExp(expectation.value, 'u').test(value);
    case 'sha256_prefix': {
      const digest = await sha256Digest(value);
      return digest.slice('sha256:'.length).startsWith(expectation.value);
    }
  }
}

function attemptResult(
  outcome: NetworkProbeValue['outcome'],
  startedAt: number,
  nowMilliseconds: () => number,
  statusCode: number | undefined,
  redirectCount: number,
): ProbeAttemptResult {
  return {
    outcome,
    latencyMs: Math.max(0, Math.round(nowMilliseconds() - startedAt)),
    ...(statusCode === undefined ? {} : { statusCode }),
    redirectCount,
    responseClass: responseClass(statusCode),
  };
}

function aggregateOutcome(attempts: readonly ProbeAttemptResult[]): NetworkProbeValue['outcome'] {
  if (attempts.every((attempt) => attempt.outcome === 'ok')) return 'ok';
  const outcomes = new Set(attempts.map((attempt) => attempt.outcome));
  return outcomes.size === 1 ? (attempts[0]?.outcome ?? 'unknown') : 'unknown';
}

function responseClass(
  statusCode: number | undefined,
): NonNullable<NetworkProbeValue['responseClass']> {
  if (statusCode === undefined) return 'none';
  if (statusCode >= 200 && statusCode < 300) return '2xx';
  if (statusCode >= 300 && statusCode < 400) return '3xx';
  if (statusCode >= 400 && statusCode < 500) return '4xx';
  if (statusCode >= 500 && statusCode < 600) return '5xx';
  return 'none';
}

function isRedirectStatus(statusCode: number): boolean {
  return [301, 302, 303, 307, 308].includes(statusCode);
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name);
}

function isNumber(value: number | undefined): value is number {
  return value !== undefined;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const middle = Math.floor(values.length / 2);
  if (values.length % 2 === 1) return values[middle] ?? 0;
  return ((values[middle - 1] ?? 0) + (values[middle] ?? 0)) / 2;
}

async function defaultSleep(milliseconds: number): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

class ResponseTooLargeError extends Error {
  public constructor() {
    super('Probe response exceeded its reviewed byte limit.');
    this.name = 'ResponseTooLargeError';
  }
}
