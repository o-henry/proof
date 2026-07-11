import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ command, mode }) => {
  const environment = loadEnv(mode, process.cwd(), 'VITE_');
  const apiOrigin = resolveConfiguredApiOrigin(environment.VITE_API_BASE_URL);
  return {
    plugins: [react(), contentSecurityPolicyPlugin(command, apiOrigin)],
    build: {
      manifest: true,
      sourcemap: false,
      target: 'es2022',
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: true,
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./tests/setup.ts'],
    },
  };
});

function contentSecurityPolicyPlugin(
  command: 'build' | 'serve',
  apiOrigin: string | undefined,
): Plugin {
  const connectSources = new Set(["'self'"]);
  if (apiOrigin !== undefined) connectSources.add(apiOrigin);
  if (command === 'serve') {
    connectSources.add('http://127.0.0.1:8787');
    connectSources.add('http://localhost:8787');
    connectSources.add('ws://127.0.0.1:5173');
    connectSources.add('ws://localhost:5173');
  }
  const styleSources = command === 'serve' ? "'self' 'unsafe-inline'" : "'self'";
  const policy = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    "form-action 'self'",
    "script-src 'self'",
    `style-src ${styleSources}`,
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${[...connectSources].join(' ')}`,
  ].join('; ');
  return {
    name: 'nowproof-content-security-policy',
    transformIndexHtml(source) {
      return source.replace('__NOWPROOF_CSP__', policy);
    },
  };
}

function resolveConfiguredApiOrigin(value: string | undefined): string | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  const url = new URL(value);
  const isLocalHttp = url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !isLocalHttp) ||
    url.username !== '' ||
    url.password !== '' ||
    !['', '/'].includes(url.pathname) ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    throw new Error('VITE_API_BASE_URL is not a safe HTTP(S) endpoint.');
  }
  return url.origin;
}
