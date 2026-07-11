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
  if (match !== null && !match[1].startsWith('./')) {
    check(/^[a-f0-9]{40}$/u.test(match[2]), `CI action is not pinned to a commit SHA: ${match[1]}`);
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

if (failures.length > 0) {
  throw new Error(`Security verification failed:\n- ${failures.join('\n- ')}`);
}

console.log(
  `Security verification passed: ${productionFiles.length} production files, extension permissions, API boundaries, and ${actionLines.length} pinned CI actions.`,
);
