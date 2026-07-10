import { mkdir, writeFile } from 'node:fs/promises';

import { ObservationEnvelopeSchema } from '../packages/protocol/src/schemas.js';

const outputPath = new URL('../protocol/observation-envelope.schema.json', import.meta.url);
const document = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  ...ObservationEnvelopeSchema,
};

await mkdir(new URL('../protocol/', import.meta.url), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
