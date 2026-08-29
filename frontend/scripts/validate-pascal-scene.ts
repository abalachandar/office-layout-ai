/**
 * validate-pascal-scene.ts
 *
 * Runs pascalConverter over real layout-engine output and parses every emitted
 * node through Pascal's actual Zod schemas. This is the cheap proof that the
 * merge is structurally sound BEFORE committing to the React 19 / R3F 9
 * upgrade that rendering would require.
 *
 *   npm run validate:pascal
 *
 * The fixture in scripts/fixtures/demo-layouts.json is genuine output from
 * backend LayoutEngine (40x25m plate, headcount 50, seed 42), not hand-written.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  BuildingNode,
  ItemNode,
  LevelNode,
  SiteNode,
  SlabNode,
  WallNode,
  ZoneNode,
} from '@pascal-app/core/schema';

import {
  layoutToPascalScene,
  summarizeScene,
  type PascalScene,
} from '../src/utils/pascalConverter';
import type { GeneratedLayout } from '../src/types';

const SCHEMAS: Record<string, { safeParse: (v: unknown) => any }> = {
  site: SiteNode,
  building: BuildingNode,
  level: LevelNode,
  slab: SlabNode,
  wall: WallNode,
  zone: ZoneNode,
  item: ItemNode,
};

const here = dirname(fileURLToPath(import.meta.url));
const fixtureDir = join(here, 'fixtures');

/** Every fixture is real backend output, not hand-written JSON. */
const fixtures = readdirSync(fixtureDir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((file) => ({
    file,
    layouts: JSON.parse(readFileSync(join(fixtureDir, file), 'utf8')) as GeneratedLayout[],
  }));

let totalNodes = 0;
let totalFailures = 0;

function validateScene(scene: PascalScene, label: string): number {
  let failures = 0;

  for (const node of Object.values(scene.nodes)) {
    totalNodes++;
    const schema = SCHEMAS[node.type];

    if (!schema) {
      console.log(`  ✗ ${node.id}: no schema registered for type "${node.type}"`);
      failures++;
      continue;
    }

    const result = schema.safeParse(node);
    if (!result.success) {
      failures++;
      console.log(`  ✗ ${node.id} (${node.type})`);
      for (const issue of result.error.issues) {
        console.log(`      ${issue.path.join('.') || '(root)'}: ${issue.message}`);
      }
    }
  }

  // Referential integrity: every parentId and every child id must resolve,
  // and the two directions must agree. Pascal stores nodes flat and relies on
  // both `parentId` and `children` being consistent.
  for (const node of Object.values(scene.nodes)) {
    if (node.parentId !== null && !scene.nodes[node.parentId]) {
      console.log(`  ✗ ${node.id}: dangling parentId "${node.parentId}"`);
      failures++;
    }
    for (const childId of node.children ?? []) {
      const child = scene.nodes[childId];
      if (!child) {
        console.log(`  ✗ ${node.id}: dangling child "${childId}"`);
        failures++;
      } else if (child.parentId !== node.id) {
        console.log(
          `  ✗ ${node.id}: child "${childId}" disagrees (its parentId is "${child.parentId}")`,
        );
        failures++;
      }
    }
  }

  for (const rootId of scene.rootNodeIds) {
    if (!scene.nodes[rootId]) {
      console.log(`  ✗ dangling root id "${rootId}"`);
      failures++;
    }
  }

  const summary = summarizeScene(scene);
  const breakdown = Object.entries(summary.byType)
    .map(([t, n]) => `${n} ${t}`)
    .join(', ');
  console.log(
    `  ${failures === 0 ? '✓' : '✗'} ${label}: ${summary.total} nodes (${breakdown})` +
      (failures ? ` — ${failures} problem(s)` : ''),
  );

  return failures;
}

// ---------------------------------------------------------------------------
// Geometry checks
// ---------------------------------------------------------------------------
// Schema validity only proves the shape is well-formed. These assertions are
// what actually catch a botched Z-up -> Y-up flip, which would otherwise
// produce a perfectly valid but mirrored building.

function polygonArea(points: [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, z1] = points[i];
    const [x2, z2] = points[(i + 1) % points.length];
    sum += x1 * z2 - x2 * z1;
  }
  return sum / 2;
}

function pointInPolygon(pt: [number, number], poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    const hit = zi > pt[1] !== zj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - zi)) / (zj - zi) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

function checkGeometry(
  scene: PascalScene,
  layout: GeneratedLayout,
  label: string,
): number {
  let failures = 0;
  const fail = (msg: string) => {
    console.log(`  ✗ ${msg}`);
    failures++;
  };

  const slab = Object.values(scene.nodes).find((n) => n.type === 'slab');
  const slabPoly = slab?.polygon as [number, number][];

  // 1. The Y axis must be negated. Our plate spans y 0..25, so every emitted
  //    plan coordinate should sit in z -25..0. A positive z means the flip was
  //    skipped and the building is mirrored.
  const box = layout.floor_plan.boundary;
  const expected: [number, number][] = [
    [box.min_point.x, -box.min_point.y],
    [box.max_point.x, -box.min_point.y],
    [box.max_point.x, -box.max_point.y],
    [box.min_point.x, -box.max_point.y],
  ];
  const got = new Set(slabPoly.map((p) => `${p[0]},${p[1]}`));
  for (const e of expected) {
    if (!got.has(`${e[0]},${e[1]}`)) {
      fail(`slab corner [${e}] missing — expected Y-negated plan coords, got ${JSON.stringify(slabPoly)}`);
      break;
    }
  }

  // 2. Slab area must survive the transform (a flip changes sign, not magnitude).
  const slabArea = Math.abs(polygonArea(slabPoly));
  const expectedArea =
    (box.max_point.x - box.min_point.x) * (box.max_point.y - box.min_point.y);
  if (Math.abs(slabArea - expectedArea) > 0.01) {
    fail(`slab area ${slabArea.toFixed(2)} != floor plan area ${expectedArea.toFixed(2)}`);
  }

  // 3. Winding must be counter-clockwise for every polygon, or three.js
  //    triangulates the face with an inverted normal and the floor renders
  //    black from above.
  for (const node of Object.values(scene.nodes)) {
    if (node.type !== 'zone' && node.type !== 'slab') continue;
    if (polygonArea(node.polygon as [number, number][]) <= 0) {
      fail(`${node.id} (${node.type}) is not wound counter-clockwise`);
    }
  }

  // 4. Zone areas must match what the layout engine computed, and every zone
  //    must land inside the slab.
  for (const node of Object.values(scene.nodes)) {
    if (node.type !== 'zone') continue;
    const poly = node.polygon as [number, number][];
    const meta = node.metadata as { area: number };
    const area = Math.abs(polygonArea(poly));
    if (Math.abs(area - meta.area) > 0.05) {
      fail(`${node.id} area ${area.toFixed(2)} != engine area ${meta.area}`);
    }
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    if (!pointInPolygon([cx, cz], slabPoly)) {
      fail(`${node.id} centre [${cx.toFixed(1)}, ${cz.toFixed(1)}] falls outside the slab`);
    }
  }

  // 5. Wall length must be preserved, and exterior walls on a closed plate
  //    should resolve one interior face and one exterior face — never two of
  //    the same, which would mean the centroid test misfired.
  // Pair by the recorded source index, not by position: the converter drops
  // degenerate segments, so output order does not track input order.
  const walls = Object.values(scene.nodes).filter((n) => n.type === 'wall');
  for (const node of walls) {
    const { sourceIndex } = node.metadata as { sourceIndex: number };
    const src = layout.floor_plan.walls[sourceIndex];
    if (!src) {
      fail(`${node.id} has no source wall at index ${sourceIndex}`);
      continue;
    }
    const [sx, sz] = node.start as [number, number];
    const [ex, ez] = node.end as [number, number];
    const outLen = Math.hypot(ex - sx, ez - sz);
    const srcLen = Math.hypot(src.end.x - src.start.x, src.end.y - src.start.y);
    if (Math.abs(outLen - srcLen) > 0.001) {
      fail(`${node.id} length ${outLen.toFixed(3)} != source ${srcLen.toFixed(3)}`);
    }
    if (src.is_exterior && node.frontSide === node.backSide) {
      fail(`${node.id} is exterior but both faces resolved to "${node.frontSide}"`);
    }
  }

  // 6. Furniture. Every item our engine produced must either become an
  //    ItemNode or be explicitly accounted for as unmapped — silently losing
  //    desks is exactly the kind of thing that looks fine until someone counts.
  const items = Object.values(scene.nodes).filter((n) => n.type === 'item');
  const sourceFurniture = layout.zones.reduce(
    (n, z) => n + (z.furniture?.length ?? 0),
    0,
  );
  const level = Object.values(scene.nodes).find((n) => n.type === 'level');
  const skipped = (level?.metadata as { skippedFurniture?: number })
    ?.skippedFurniture ?? 0;

  if (items.length + skipped !== sourceFurniture) {
    fail(
      `furniture lost: ${sourceFurniture} in layout, ${items.length} emitted, ` +
        `${skipped} reported skipped`,
    );
  }

  for (const node of items) {
    const pos = node.position as [number, number, number];
    const scale = node.scale as [number, number, number];
    const wallId = node.wallId as string | undefined;

    if (wallId) {
      // Wall-hosted item: its position is FACE-LOCAL, so comparing it to the
      // slab is meaningless. What matters is that the host resolves and the
      // parametric position along the wall is in range.
      const host = scene.nodes[wallId];
      if (!host || host.type !== 'wall') {
        fail(`${node.id} names wall "${wallId}" as host, which does not resolve`);
      } else if (!(host.children as string[])?.includes(node.id)) {
        fail(`${node.id} is not listed among its host wall's children`);
      }
      const t = node.wallT as number;
      if (!(typeof t === 'number' && t >= 0 && t <= 1)) {
        fail(`${node.id} has wallT ${t}, outside 0..1`);
      }
      if (node.parentId !== wallId) {
        fail(`${node.id} is parented to ${node.parentId} but hosted on ${wallId}`);
      }
    } else if (!pointInPolygon([pos[0], pos[2]], slabPoly)) {
      // Floor-standing item: must sit inside the slab footprint.
      fail(`${node.id} at [${pos[0].toFixed(1)}, ${pos[2].toFixed(1)}] is outside the slab`);
    }
    // A zero or negative scale silently hides a model.
    if (scale.some((s) => !Number.isFinite(s) || s <= 0)) {
      fail(`${node.id} has a non-positive scale [${scale}]`);
    }
    // Catch a wildly wrong scale, which usually means the dimension axes were
    // mismatched between our width/depth/height and the asset's [w, h, d].
    if (scale.some((s) => s > 20)) {
      fail(`${node.id} scaled by ${scale.map((s) => s.toFixed(1))} — axis mismatch?`);
    }
    const asset = node.asset as { src?: string };
    if (!asset?.src?.startsWith('http')) {
      fail(`${node.id} has no usable model URL`);
    }
  }

  // 7. Placement quality. These are properties of the layout engine rather
  //    than the conversion, but they are what a viewer actually sees, and they
  //    regressed silently before anyone was counting.
  const quality = placementQuality(layout);

  // Open-plan desks inside a meeting room, pantry or cabin are always wrong.
  if (quality.furnitureInRooms > 0) {
    fail(
      `${quality.furnitureInRooms} open-plan items placed inside enclosed rooms`,
    );
  }
  // Some wall clipping is tolerable on a dense real plan where zones cannot
  // avoid every partition, but a jump means wall awareness has broken.
  const wallRatio = quality.total ? quality.furnitureInWalls / quality.total : 0;
  if (wallRatio > 0.15) {
    fail(
      `${quality.furnitureInWalls}/${quality.total} items intersect interior ` +
        `walls (${(wallRatio * 100).toFixed(0)}%, budget 15%)`,
    );
  }

  if (failures === 0) {
    console.log(
      `  ✓ ${label}: geometry checks passed ` +
        `(${items.length} furniture rendered, ${skipped} unmapped, ` +
        `${quality.furnitureInWalls} in walls)`,
    );
  }
  return failures;
}

/**
 * Furniture placement quality, measured on our own schema.
 *
 * Container zones (the open work area, corridors) legitimately span the whole
 * plate and enclose the enclosed rooms, so overlap between a container and a
 * room is expected — what matters is whether the *furniture* lands somewhere
 * it should not.
 */
const CONTAINER_ZONES = new Set(['work_area', 'common_area', 'corridor', 'lobby']);

function placementQuality(layout: GeneratedLayout) {
  const rad = (deg: number) => (deg * Math.PI) / 180;

  const footprint = (f: {
    position: { x: number; y: number };
    rotation?: number;
    width: number;
    depth: number;
  }) => {
    const r = rad(f.rotation ?? 0);
    const c = Math.abs(Math.cos(r));
    const s = Math.abs(Math.sin(r));
    const w = f.width * c + f.depth * s;
    const d = f.width * s + f.depth * c;
    return {
      x0: f.position.x - w / 2,
      x1: f.position.x + w / 2,
      y0: f.position.y - d / 2,
      y1: f.position.y + d / 2,
    };
  };

  type Box = { x0: number; x1: number; y0: number; y1: number };
  const hit = (a: Box, b: Box, tol: number) =>
    Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > tol &&
    Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > tol;

  const rooms: Box[] = layout.zones
    .filter((z) => !CONTAINER_ZONES.has(z.zone_type))
    .map((z) => ({
      x0: z.boundary.min_point.x,
      x1: z.boundary.max_point.x,
      y0: z.boundary.min_point.y,
      y1: z.boundary.max_point.y,
    }));

  const walls: Box[] = layout.floor_plan.walls
    .filter((w) => !w.is_exterior)
    .map((w) => {
      const t = Math.max(w.thickness ?? 0.15, 0.05) / 2;
      return {
        x0: Math.min(w.start.x, w.end.x) - t,
        x1: Math.max(w.start.x, w.end.x) + t,
        y0: Math.min(w.start.y, w.end.y) - t,
        y1: Math.max(w.start.y, w.end.y) + t,
      };
    });

  let total = 0;
  let furnitureInWalls = 0;
  let furnitureInRooms = 0;

  for (const zone of layout.zones) {
    const isContainer = CONTAINER_ZONES.has(zone.zone_type);
    for (const f of zone.furniture ?? []) {
      total++;
      const box = footprint(f);
      if (walls.some((w) => hit(box, w, 0.02))) furnitureInWalls++;
      if (isContainer && rooms.some((r) => hit(box, r, 0.05))) furnitureInRooms++;
    }
  }

  return { total, furnitureInWalls, furnitureInRooms };
}

const totalLayouts = fixtures.reduce((n, f) => n + f.layouts.length, 0);
console.log(
  `\nValidating ${totalLayouts} layouts from ${fixtures.length} fixture(s) ` +
    `against @pascal-app/core schemas`,
);

for (const { file, layouts } of fixtures) {
  console.log(`\n─── ${file} (${layouts.length} layouts)`);

  console.log('  Schema + referential integrity');
  for (const layout of layouts) {
    const scene = layoutToPascalScene(layout);
    totalFailures += validateScene(scene, layout.name);
  }

  console.log('  Geometry');
  for (const layout of layouts) {
    const scene = layoutToPascalScene(layout);
    totalFailures += checkGeometry(scene, layout, layout.name);
  }

  // Determinism: the same layout must convert to byte-identical output twice,
  // otherwise diffing two variants (or re-converting after an edit) is useless.
  const a = JSON.stringify(layoutToPascalScene(layouts[0]));
  const b = JSON.stringify(layoutToPascalScene(layouts[0]));
  if (a !== b) {
    console.log('  ✗ conversion is not deterministic');
    totalFailures++;
  } else {
    console.log('  ✓ conversion is deterministic');
  }
}

console.log(
  `\n${totalFailures === 0 ? 'PASS' : 'FAIL'} — ${totalNodes} nodes checked, ` +
    `${totalFailures} problem(s)\n`,
);

process.exit(totalFailures === 0 ? 0 : 1);
