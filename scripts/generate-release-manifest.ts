import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';

const rootPath = resolve(import.meta.dirname, '..');
const extensionDirectory = resolve(rootPath, 'apps/extension/dist');
const outputDirectory = resolve(rootPath, 'artifacts');
const expectedPermissions = {
  permissions: ['offscreen'],
  hostPermissions: ['https://chatgpt.com/*'],
  optionalHostPermissions: ['https://*/*'],
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringArray(value: unknown, name: string): string[] {
  if (!Array.isArray(value) || !value.every((entry) => typeof entry === 'string')) {
    throw new TypeError(`${name} must be an array of strings.`);
  }
  return [...value].sort();
}

async function collectFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectFiles(path)));
    if (entry.isFile()) files.push(path);
  }
  return files;
}

function permissionDiff(actual: readonly string[], expected: readonly string[]) {
  return {
    added: actual.filter((entry) => !expected.includes(entry)),
    removed: expected.filter((entry) => !actual.includes(entry)),
  };
}

const manifestPath = resolve(extensionDirectory, 'manifest.json');
const parsedManifest: unknown = JSON.parse(await readFile(manifestPath, 'utf8'));
if (!isRecord(parsedManifest) || typeof parsedManifest.version !== 'string') {
  throw new TypeError('Built extension manifest is invalid.');
}

const permissions = stringArray(parsedManifest.permissions, 'permissions');
const hostPermissions = stringArray(parsedManifest.host_permissions, 'host_permissions');
const optionalHostPermissions = stringArray(
  parsedManifest.optional_host_permissions,
  'optional_host_permissions',
);
const permissionChanges = {
  permissions: permissionDiff(permissions, expectedPermissions.permissions),
  hostPermissions: permissionDiff(hostPermissions, expectedPermissions.hostPermissions),
  optionalHostPermissions: permissionDiff(
    optionalHostPermissions,
    expectedPermissions.optionalHostPermissions,
  ),
};
if (
  Object.values(permissionChanges).some((change) => change.added.length + change.removed.length > 0)
) {
  throw new Error('Built extension permissions differ from the reviewed release baseline.');
}

const files = await collectFiles(extensionDirectory);
const checksums = await Promise.all(
  files.sort().map(async (path) => {
    const contents = await readFile(path);
    return {
      path: relative(extensionDirectory, path).split(sep).join('/'),
      bytes: contents.byteLength,
      sha256: createHash('sha256').update(contents).digest('hex'),
    };
  }),
);

const releaseManifest = {
  schemaVersion: 1,
  product: 'NowProof Chrome extension',
  extensionVersion: parsedManifest.version,
  permissionBaseline: expectedPermissions,
  permissionChanges,
  files: checksums,
};

await mkdir(outputDirectory, { recursive: true });
const outputPath = resolve(outputDirectory, 'nowproof-extension-manifest.json');
await writeFile(outputPath, `${JSON.stringify(releaseManifest, null, 2)}\n`, 'utf8');
console.log(`Release manifest written with ${checksums.length} SHA-256 checksums.`);
