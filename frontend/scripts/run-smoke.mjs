/** Bundles and runs the Pascal runtime smoke test. See run-validate.mjs for why bundling is required. */

import * as esbuild from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const outfile = join(here, '.smoke.bundle.mjs');

await esbuild.build({
  entryPoints: [join(here, 'smoke-pascal-store.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  absWorkingDir: join(here, '..'),
  // Bundle everything: several deps in this graph use extensionless relative
  // imports that Node's resolver rejects, so marking them external reproduces
  // the very failure bundling exists to avoid.
  //
  // @pascal-app/nodes ships .tsx source and transitively pulls in
  // @pascal-app/editor, so JSX must use the automatic runtime — the classic
  // transform emits bare React.createElement calls with no React import.
  jsx: 'automatic',
  logLevel: 'error',
});

await import(pathToFileURL(outfile).href);
