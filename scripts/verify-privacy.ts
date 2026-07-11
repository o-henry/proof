import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const failures: string[] = [];
const privacyFields = [
  'containsConversationText',
  'containsPageContent',
  'containsExactIp',
  'containsExactLocation',
  'containsFreeText',
  'containsMedia',
] as const;

function check(condition: boolean, message: string): void {
  if (!condition) failures.push(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function text(path: string): Promise<string> {
  return readFile(new URL(path, root), 'utf8');
}

async function json(path: string): Promise<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(await text(path));
  if (!isRecord(parsed)) throw new TypeError(`${path} must contain a JSON object.`);
  return parsed;
}

const schema = await json('protocol/observation-envelope.schema.json');
const branches = schema.anyOf;
check(Array.isArray(branches) && branches.length === 3, 'protocol schema must have three variants');
if (Array.isArray(branches)) {
  for (const [index, branch] of branches.entries()) {
    const properties = isRecord(branch) && isRecord(branch.properties) ? branch.properties : {};
    const privacy = isRecord(properties.privacy) ? properties.privacy : {};
    const privacyProperties = isRecord(privacy.properties) ? privacy.properties : {};
    for (const field of privacyFields) {
      const descriptor = privacyProperties[field];
      check(
        isRecord(descriptor) && descriptor.const === false,
        `protocol variant ${index + 1} must fix privacy.${field} to false`,
      );
    }
  }
}

const migration = await text('infra/migrations/0001_initial.sql');
check(
  migration.includes('observations_no_installation_id'),
  'database must reject persisted installation identifiers',
);
check(
  migration.includes('observations_no_client_nonce'),
  'database must reject persisted client nonces',
);
for (const field of privacyFields) {
  check(
    migration.includes(`{privacy,${field}}' = 'false'::jsonb`),
    `database must constrain privacy.${field} to false`,
  );
}

const ingest = await text('apps/api/src/services/observation-ingest.ts');
check(
  ingest.includes('const { clientNonce, provenance, ...envelope } = observation;'),
  'ingest must strip clientNonce before persistence',
);
check(
  ingest.includes('const { installationEpochId, ...safeProvenance } = provenance;'),
  'ingest must strip installationEpochId before persistence',
);

const statusRoutes = await text('apps/api/src/routes/status.ts');
check(
  !statusRoutes.includes('.saveSnapshot('),
  'anonymous status GET routes must not persist snapshots',
);

const extensionManifest = await json('apps/extension/public/manifest.json');
check(
  JSON.stringify(extensionManifest.permissions) === JSON.stringify(['offscreen']),
  'extension mandatory permissions must remain limited to offscreen',
);
check(
  JSON.stringify(extensionManifest.host_permissions) === JSON.stringify(['https://chatgpt.com/*']),
  'extension mandatory host access must remain scoped to ChatGPT',
);
check(
  JSON.stringify(extensionManifest.optional_host_permissions) === JSON.stringify(['https://*/*']),
  'source access must remain an optional HTTPS permission',
);
const extensionCsp = extensionManifest.content_security_policy;
check(
  isRecord(extensionCsp) &&
    typeof extensionCsp.extension_pages === 'string' &&
    !extensionCsp.extension_pages.includes('unsafe-'),
  'extension CSP must not allow unsafe script or style execution',
);

const serviceWorker = await text('apps/web/public/sw.js');
const apiGuard = serviceWorker.indexOf("url.pathname.startsWith('/v1/')");
const cacheWrite = serviceWorker.indexOf('cache.put(');
check(apiGuard >= 0, 'PWA service worker must detect API paths');
check(
  cacheWrite >= 0 && apiGuard < cacheWrite,
  'PWA API network-only guard must execute before any Cache Storage write',
);

const webConfiguration = `${await text('apps/web/src/lib/config.ts')}\n${await text(
  'apps/web/vite.config.ts',
)}`;
check(
  !/VITE_[A-Z0-9_]*(?:SECRET|PASSWORD|PRIVATE|TOKEN|API_KEY)/u.test(webConfiguration),
  'public Vite configuration must not define secret-like variables',
);

if (failures.length > 0) {
  throw new Error(`Privacy verification failed:\n- ${failures.join('\n- ')}`);
}

console.log(
  `Privacy verification passed: ${privacyFields.length} forbidden data classes, storage stripping, extension permissions, and PWA cache policy.`,
);
