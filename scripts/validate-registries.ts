import { readdir, readFile } from 'node:fs/promises';

import { validateServiceRegistry } from '../packages/probe-engine/src/index.js';

const entriesDirectory = new URL('../registries/services/entries/', import.meta.url);
const fileNames = (await readdir(entriesDirectory))
  .filter((fileName) => fileName.endsWith('.json'))
  .sort();
const entries: unknown[] = [];

for (const fileName of fileNames) {
  const source = await readFile(new URL(fileName, entriesDirectory), 'utf8');
  entries.push(JSON.parse(source) as unknown);
}

const result = validateServiceRegistry(entries);
if (!result.ok) {
  for (const issue of result.issues) console.error(`registry validation: ${issue}`);
  process.exitCode = 1;
} else {
  console.log(`validated ${result.entries.length} service recipe(s)`);
}
