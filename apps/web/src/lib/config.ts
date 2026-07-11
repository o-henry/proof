const DEVELOPMENT_API_URL = 'http://127.0.0.1:8787';

export function resolveApiBaseUrl(
  configured: string | undefined = import.meta.env.VITE_API_BASE_URL,
  pageUrl: string = window.location.href,
  isProduction: boolean = import.meta.env.PROD,
): URL {
  const page = new URL(pageUrl);
  const candidate = new URL(configured ?? (isProduction ? page.origin : DEVELOPMENT_API_URL), page);
  if (candidate.username !== '' || candidate.password !== '') {
    throw new Error('API base URL must not contain credentials.');
  }
  if (candidate.search !== '' || candidate.hash !== '') {
    throw new Error('API base URL must not contain a query or fragment.');
  }
  if (!['', '/'].includes(candidate.pathname)) {
    throw new Error('API base URL must not contain a path.');
  }
  const isLocalHttp =
    candidate.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(candidate.hostname);
  if (candidate.protocol !== 'https:' && !isLocalHttp) {
    throw new Error('API base URL must use HTTPS outside local development.');
  }
  candidate.pathname = '';
  return candidate;
}

export const API_BASE_URL = resolveApiBaseUrl();
