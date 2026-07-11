import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputDirectory = resolve(projectRoot, 'dist');

await rm(outputDirectory, { force: true, recursive: true });
await mkdir(outputDirectory, { recursive: true });
await cp(resolve(projectRoot, 'public'), outputDirectory, { recursive: true });

const sharedOptions = {
  bundle: true,
  legalComments: 'none',
  logLevel: 'info',
  minify: true,
  platform: 'browser',
  sourcemap: false,
  target: ['chrome121'],
};

await Promise.all([
  build({
    ...sharedOptions,
    entryPoints: [resolve(projectRoot, 'src/background/service-worker.ts')],
    format: 'esm',
    outfile: resolve(outputDirectory, 'service-worker.js'),
  }),
  build({
    ...sharedOptions,
    entryPoints: [resolve(projectRoot, 'src/content/content-script.ts')],
    format: 'iife',
    outfile: resolve(outputDirectory, 'content-script.js'),
  }),
  build({
    ...sharedOptions,
    entryPoints: [resolve(projectRoot, 'src/offscreen/offscreen.ts')],
    format: 'iife',
    outfile: resolve(outputDirectory, 'offscreen.js'),
  }),
  build({
    ...sharedOptions,
    entryPoints: [resolve(projectRoot, 'src/popup/popup.ts')],
    format: 'iife',
    outfile: resolve(outputDirectory, 'popup.js'),
  }),
  build({
    ...sharedOptions,
    entryPoints: [resolve(projectRoot, 'src/permissions/permissions.ts')],
    format: 'iife',
    outfile: resolve(outputDirectory, 'permissions.js'),
  }),
  build({
    ...sharedOptions,
    entryPoints: [resolve(projectRoot, 'src/fixtures/synthetic-fixture.ts')],
    format: 'iife',
    outfile: resolve(outputDirectory, 'fixtures/synthetic-fixture.js'),
  }),
]);
