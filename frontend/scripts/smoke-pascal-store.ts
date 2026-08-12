/**
 * smoke-pascal-store.ts
 *
 * The schema validator proves our nodes are well-formed. This proves the
 * runtime actually accepts them: it loads the built-in node registry and
 * pushes a converted scene through Pascal's real Zustand store, the same call
 * path PascalScene3D uses in the browser.
 *
 * It stops short of rendering (that needs a GPU), but it catches registry
 * registration failures and store rejections, which schema parsing cannot.
 *
 *   npm run smoke:pascal
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { loadPlugin, useScene } from '@pascal-app/core';
import { builtinPlugin } from '@pascal-app/nodes';

import { layoutToPascalScene } from '../src/utils/pascalConverter';
import type { GeneratedLayout } from '../src/types';

const here = dirname(fileURLToPath(import.meta.url));
const fixtureDir = join(here, 'fixtures');

let failures = 0;
const fail = (msg: string) => {
  console.log(`  ✗ ${msg}`);
  failures++;
};

console.log('\nPascal runtime smoke test\n');

// 1. The built-in registry must load before any scene is mounted.
try {
  await loadPlugin(builtinPlugin);
  console.log('  ✓ builtin plugin loaded');
} catch (err) {
  fail(`loadPlugin(builtinPlugin) threw: ${err instanceof Error ? err.message : err}`);
}

// 2. Every fixture scene must survive a real setScene round-trip.
const files = readdirSync(fixtureDir).filter((f) => f.endsWith('.json')).sort();

for (const file of files) {
  const layouts = JSON.parse(
    readFileSync(join(fixtureDir, file), 'utf8'),
  ) as GeneratedLayout[];
  const layout = layouts[0];
  const scene = layoutToPascalScene(layout);
  const expected = Object.keys(scene.nodes).length;

  try {
    const store = useScene.getState();
    store.setScene(scene.nodes as never, scene.rootNodeIds as never);
    store.setReadOnly(true);

    const after = useScene.getState();
    const got = Object.keys(after.nodes).length;

    if (got !== expected) {
      fail(`${file}: store holds ${got} nodes, expected ${expected}`);
      continue;
    }
    if (after.rootNodeIds.length !== scene.rootNodeIds.length) {
      fail(`${file}: root ids not preserved`);
      continue;
    }
    // The site must resolve, and its building child must be reachable — proof
    // the hierarchy survived rather than just the node count.
    const site = after.nodes[after.rootNodeIds[0] as never] as unknown as {
      type: string;
      children: string[];
    };
    if (!site || site.type !== 'site') {
      fail(`${file}: root is not a site node`);
      continue;
    }
    const building = after.nodes[site.children[0] as never] as unknown as { type: string };
    if (!building || building.type !== 'building') {
      fail(`${file}: building unreachable from site`);
      continue;
    }

    console.log(`  ✓ ${file}: ${got} nodes accepted by the store (${layout.name})`);
  } catch (err) {
    fail(`${file}: setScene threw: ${err instanceof Error ? err.message : err}`);
  }
}

console.log(`\n${failures === 0 ? 'PASS' : 'FAIL'} — ${failures} problem(s)\n`);
process.exit(failures === 0 ? 0 : 1);
