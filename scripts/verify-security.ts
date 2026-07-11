import { readdir, readFile } from 'node:fs/promises';
import { extname, relative, resolve } from 'node:path';

const rootPath = resolve(import.meta.dirname, '..');
const failures: string[] = [];
const scannedExtensions = new Set(['.css', '.html', '.js', '.json', '.mjs', '.ts', '.tsx']);
const excludedSegments = new Set([
  'coverage',
  'dist',
  'fixtures',
  'node_modules',
  'output',
  'release',
  'test-results',
  'tests',
]);

interface ForbiddenRule {
  readonly name: string;
  readonly pattern: RegExp;
}

const forbiddenRules: readonly ForbiddenRule[] = [
  { name: 'eval', pattern: /\beval\s*\(/u },
  { name: 'Function constructor', pattern: /\bnew\s+Function\s*\(/u },
  { name: 'innerHTML assignment', pattern: /\.innerHTML\s*=/u },
  { name: 'React raw HTML injection', pattern: /dangerouslySetInnerHTML/u },
  { name: 'document.write', pattern: /document\.write\s*\(/u },
  {
    name: 'string timer',
    pattern: /\bset(?:Timeout|Interval)\s*\(\s*['"`]/u,
  },
  {
    name: 'wildcard postMessage target',
    pattern: /\.postMessage\s*\([^\n]*,\s*['"]\*['"]\s*\)/u,
  },
];

function check(condition: boolean, message: string): void {
  if (!condition) failures.push(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function read(path: string): Promise<string> {
  return readFile(resolve(rootPath, path), 'utf8');
}

async function collectFiles(path: string): Promise<string[]> {
  const absolute = resolve(rootPath, path);
  const entries = await readdir(absolute, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (excludedSegments.has(entry.name)) continue;
    const child = resolve(absolute, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(relative(rootPath, child))));
    } else if (entry.isFile() && scannedExtensions.has(extname(entry.name))) {
      files.push(relative(rootPath, child));
    }
  }
  return files;
}

const productionFiles = [
  ...(await collectFiles('apps')),
  ...(await collectFiles('packages')),
].sort();
const secretLiteral =
  /(?:api[_-]?key|client[_-]?secret|access[_-]?token|password)\s*[:=]\s*['"`][^'"`\n]{12,}['"`]/iu;

for (const file of productionFiles) {
  const source = await read(file);
  for (const rule of forbiddenRules) {
    check(!rule.pattern.test(source), `${file} contains forbidden ${rule.name}`);
  }
  check(!secretLiteral.test(source), `${file} contains a secret-like literal`);
  if (source.includes('unsafe-inline') || source.includes('unsafe-eval')) {
    const expectedDevelopmentOnlyCsp =
      file === 'apps/web/vite.config.ts' &&
      source.includes(
        `const styleSources = command === 'serve' ? "'self' 'unsafe-inline'" : "'self'";`,
      );
    check(expectedDevelopmentOnlyCsp, `${file} contains an unsafe CSP directive outside dev mode`);
  }
}

const manifestSource = await read('apps/extension/public/manifest.json');
const parsedManifest: unknown = JSON.parse(manifestSource);
check(isRecord(parsedManifest), 'extension manifest must be a JSON object');
if (isRecord(parsedManifest)) {
  check(
    JSON.stringify(parsedManifest.permissions) === JSON.stringify(['offscreen']),
    'extension mandatory permissions changed from the reviewed baseline',
  );
  check(
    JSON.stringify(parsedManifest.host_permissions) === JSON.stringify(['https://chatgpt.com/*']),
    'extension mandatory host permissions changed from the reviewed baseline',
  );
  check(
    JSON.stringify(parsedManifest.optional_host_permissions) === JSON.stringify(['https://*/*']),
    'extension optional host permissions changed from the reviewed baseline',
  );
}

const appSource = await read('apps/api/src/app.ts');
const configSource = await read('apps/api/src/config.ts');
check(appSource.includes('bodyLimit: config.observationMaxBodyBytes'), 'API body cap is missing');
check(appSource.includes('credentials: false'), 'credentialed CORS must remain disabled');
check(appSource.includes('global: false'), 'API rate limiting must stay route-scoped and explicit');
check(configSource.includes("candidate === '*'"), 'wildcard CORS rejection is missing');
check(
  configSource.includes("nodeEnv === 'production' && databaseUrl === undefined"),
  'production database fail-closed check is missing',
);

const workflow = await read('.github/workflows/ci.yml');
const actionLines = workflow.split('\n').filter((line) => line.includes('uses:'));
check(actionLines.length > 0, 'CI must use at least one action');
for (const line of actionLines) {
  const match = /uses:\s+([^@\s]+)@([^\s#]+)/u.exec(line);
  check(match !== null, `CI action line is malformed: ${line.trim()}`);
  const action = match?.[1];
  const reference = match?.[2];
  if (action !== undefined && reference !== undefined && !action.startsWith('./')) {
    check(/^[a-f0-9]{40}$/u.test(reference), `CI action is not pinned to a commit SHA: ${action}`);
  }
}
check(workflow.includes('contents: read'), 'CI default token permissions must remain read-only');
check(workflow.includes('pnpm install --frozen-lockfile'), 'CI frozen lockfile install is missing');
check(workflow.includes('pnpm audit --audit-level high'), 'CI high-severity audit gate is missing');
check(workflow.includes('pnpm verify:security'), 'CI security verification gate is missing');
check(
  workflow.includes('actions/dependency-review-action@'),
  'pull-request dependency review gate is missing',
);

const packageDocument: unknown = JSON.parse(await read('package.json'));
check(isRecord(packageDocument), 'root package.json must be a JSON object');
if (isRecord(packageDocument)) {
  check(packageDocument.packageManager === 'pnpm@10.33.0', 'pnpm version must remain exact');
  const engines = packageDocument.engines;
  check(
    isRecord(engines) && engines.node === '>=24.0.0 <25',
    'Node.js major version must remain bounded',
  );
}
await read('pnpm-lock.yaml');

const compose = await read('compose.yaml');
const apiService = compose.slice(compose.indexOf('\n  api:'), compose.indexOf('\n  web:'));
const webService = compose.slice(compose.indexOf('\n  web:'), compose.indexOf('\nvolumes:'));
check(!compose.includes(':latest'), 'container images must not use the latest tag');
check(
  compose.includes('${DATABASE_URL:?Set DATABASE_URL'),
  'Compose must fail closed when DATABASE_URL is missing',
);
check(!apiService.includes('\n    ports:'), 'the API service must not publish a host port');
check(apiService.includes('read_only: true'), 'the API root filesystem must be read-only');
check(
  webService.includes('127.0.0.1:${NOWPROOF_HTTP_PORT:-8080}:8080'),
  'the default web port must bind to loopback only',
);
check(compose.includes('internal: true'), 'the API/database network must remain internal');

const apiDockerfile = await read('infra/docker/api.Dockerfile');
const webDockerfile = await read('infra/docker/web.Dockerfile');
check(
  apiDockerfile.includes('FROM node:24.18.0-bookworm-slim'),
  'API container Node.js version must remain exact',
);
check(apiDockerfile.includes('\nUSER node\n'), 'API runtime container must use the node user');
check(webDockerfile.includes('\nUSER nginx\n'), 'web runtime container must use the nginx user');
const nginx = await read('infra/docker/nginx.conf');
check(nginx.includes('access_log off;'), 'reverse proxy access logs must remain disabled');
check(
  nginx.includes('proxy_set_header X-Forwarded-For $remote_addr;') &&
    !nginx.includes('$proxy_add_x_forwarded_for'),
  'reverse proxy must replace, not append, the untrusted forwarded IP chain',
);
check(
  nginx.includes('proxy_set_header Authorization "";') &&
    nginx.includes('proxy_set_header Cookie "";'),
  'reverse proxy must strip browser credentials before API forwarding',
);
check(
  nginx.includes("frame-ancestors 'none'") && nginx.includes('X-Content-Type-Options "nosniff"'),
  'reverse proxy security response headers are incomplete',
);

if (failures.length > 0) {
  throw new Error(`Security verification failed:\n- ${failures.join('\n- ')}`);
}

console.log(
  `Security verification passed: ${productionFiles.length} production files, extension permissions, API boundaries, and ${actionLines.length} pinned CI actions.`,
);
