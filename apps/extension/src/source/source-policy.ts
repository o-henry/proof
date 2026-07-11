import { canonicalizePublicUrl, isPrivateHostname } from '@nowproof/protocol';

const SENSITIVE_QUERY_KEY =
  /(?:^|[_-])(token|key|code|session|auth|email|password|secret)(?:$|[_-])/iu;

export type SourceUrlResult =
  | { readonly ok: true; readonly url: string; readonly origin: string; readonly internal: boolean }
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

export interface SourceUrlOptions {
  readonly baseUrl?: string;
  readonly extensionOrigin?: string;
}

export function normalizeSourceUrl(input: string, options: SourceUrlOptions = {}): SourceUrlResult {
  let resolved: URL;
  try {
    resolved = options.baseUrl === undefined ? new URL(input) : new URL(input, options.baseUrl);
  } catch {
    return { ok: false, reason: 'invalid_url' };
  }

  const ownExtensionOrigin =
    options.extensionOrigin === undefined
      ? undefined
      : parseExtensionOrigin(options.extensionOrigin);
  if (
    ownExtensionOrigin !== undefined &&
    resolved.protocol === 'chrome-extension:' &&
    `${resolved.protocol}//${resolved.host}` === ownExtensionOrigin
  ) {
    resolved.hash = '';
    resolved.search = '';
    return { ok: true, url: resolved.toString(), origin: ownExtensionOrigin, internal: true };
  }

  if (resolved.protocol !== 'https:') return { ok: false, reason: 'unsafe_scheme' };
  if (resolved.username.length > 0 || resolved.password.length > 0) {
    return { ok: false, reason: 'credentials_present' };
  }
  if (isPrivateHostname(resolved.hostname)) return { ok: false, reason: 'private_target' };

  for (const key of resolved.searchParams.keys()) {
    if (SENSITIVE_QUERY_KEY.test(key)) return { ok: false, reason: 'sensitive_query' };
  }

  const canonical = canonicalizePublicUrl(resolved.toString(), { mode: 'local' });
  if (!canonical.ok) return canonical;
  return {
    ok: true,
    url: canonical.canonicalUrl,
    origin: canonical.origin,
    internal: false,
  };
}

export function permissionPatternForOrigin(origin: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'https:' || parsed.origin !== origin) return undefined;
  if (isPrivateHostname(parsed.hostname)) return undefined;
  return `${parsed.origin}/*`;
}

export function extensionOrigin(): string {
  const runtimeUrl = new URL(chrome.runtime.getURL('/'));
  return `${runtimeUrl.protocol}//${runtimeUrl.host}`;
}

function parseExtensionOrigin(input: string): string | undefined {
  try {
    const parsed = new URL(input);
    if (parsed.protocol !== 'chrome-extension:' || parsed.host.length === 0) return undefined;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return undefined;
  }
}
