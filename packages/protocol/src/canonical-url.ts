const TRACKING_QUERY_KEYS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gclid',
  'fbclid',
  'mc_cid',
  'mc_eid',
]);

const SENSITIVE_QUERY_KEY =
  /(?:^|[_-])(token|key|code|session|auth|email|password|secret)(?:$|[_-])/iu;
const HIGH_ENTROPY_PATH_SEGMENT = /^[A-Za-z0-9_-]{32,}$/u;

export interface CanonicalUrlOptions {
  readonly mode: 'local' | 'shared';
  readonly allowFixedDemoOrigin?: string;
}

export type CanonicalUrlResult =
  | {
      readonly ok: true;
      readonly canonicalUrl: string;
      readonly origin: string;
      readonly removedQueryKeys: readonly string[];
    }
  | {
      readonly ok: false;
      readonly reason:
        | 'invalid_url'
        | 'unsafe_scheme'
        | 'credentials_present'
        | 'private_target'
        | 'sensitive_query'
        | 'sensitive_path';
    };

export function canonicalizePublicUrl(
  input: string,
  options: CanonicalUrlOptions,
): CanonicalUrlResult {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, reason: 'invalid_url' };
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    return { ok: false, reason: 'unsafe_scheme' };
  }
  if (options.mode === 'shared' && url.protocol !== 'https:') {
    return { ok: false, reason: 'unsafe_scheme' };
  }
  if (url.username.length > 0 || url.password.length > 0) {
    return { ok: false, reason: 'credentials_present' };
  }

  const isFixedDemoOrigin =
    options.allowFixedDemoOrigin !== undefined && url.origin === options.allowFixedDemoOrigin;
  if (isPrivateHostname(url.hostname) && !isFixedDemoOrigin) {
    return { ok: false, reason: 'private_target' };
  }

  const removedQueryKeys: string[] = [];
  for (const key of [...url.searchParams.keys()]) {
    const normalizedKey = key.toLowerCase();
    if (SENSITIVE_QUERY_KEY.test(normalizedKey)) {
      if (options.mode === 'shared') return { ok: false, reason: 'sensitive_query' };
      continue;
    }
    if (TRACKING_QUERY_KEYS.has(normalizedKey) || options.mode === 'shared') {
      url.searchParams.delete(key);
      removedQueryKeys.push(key);
    }
  }

  if (
    options.mode === 'shared' &&
    url.pathname
      .split('/')
      .some((segment) => HIGH_ENTROPY_PATH_SEGMENT.test(segment) && /\d/u.test(segment))
  ) {
    return { ok: false, reason: 'sensitive_path' };
  }

  url.hash = '';
  url.hostname = url.hostname.toLowerCase();

  return {
    ok: true,
    canonicalUrl: url.toString(),
    origin: url.origin,
    removedQueryKeys,
  };
}

export function isPrivateHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/gu, '');
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal')
  ) {
    return true;
  }

  if (normalized === '::1' || normalized === '0:0:0:0:0:0:0:1' || normalized.startsWith('fe80:')) {
    return true;
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;

  const octets = normalized.split('.').map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet))) return false;
  const [a = -1, b = -1] = octets;
  if (octets.some((octet) => octet < 0 || octet > 255)) return true;

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}
