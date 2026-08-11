/**
 * Bundles and runs the Pascal scene validator.
 *
 * Bundling is required rather than optional: @pascal-app/core ships ESM with
 * extensionless relative imports, which Node's resolver rejects but any
 * bundler (including Vite, which the app itself uses) resolves fine. Running
 * the .ts directly through tsx/ts-node therefore fails.
 */

import * as esbuild from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const outfile = join(here, '.validate.bundle.mjs');

await esbuild.build({
  entryPoints: [join(here, 'validate-pascal-scene.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  absWorkingDir: join(here, '..'),
  logLevel: 'warning',
});

await import(pathToFileURL(outfile).href);
