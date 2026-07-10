import { mkdir, writeFile } from 'node:fs/promises';

import { ProbeRecipeSchema } from '../packages/probe-engine/src/schema.js';

const directory = new URL('../registries/services/', import.meta.url);
const outputPath = new URL('schema.json', directory);
const document = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  ...ProbeRecipeSchema,
};

await mkdir(directory, { recursive: true });
await writeFile(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
