/**
 * pascalConverter.ts
 *
 * Converts an office-layout-ai `GeneratedLayout` into a Pascal editor scene
 * (https://github.com/pascalorg/editor).
 *
 * Converts Site / Building / Level / Slab / Wall / Zone and furniture.
 *
 * Furniture becomes Pascal ItemNodes backed by real GLB models from Pascal's
 * built-in catalog (see utils/furnitureAssets). Two of our eighteen types —
 * partition and phone booth pod — have no catalog counterpart and are skipped
 * rather than substituted with something misleading; the count is reported on
 * the level node.
 *
 * ---------------------------------------------------------------------------
 * COORDINATE SYSTEMS — read this before changing anything
 * ---------------------------------------------------------------------------
 * We are Z-up (AutoCAD/DXF convention):
 *     +X = east, +Y = north, +Z = up      (right-handed)
 *     Point2D(x, y) is a plan coordinate; Point3D.z is elevation.
 *
 * Pascal is Y-up (three.js convention):
 *     +X = east, +Y = up, +Z = south      (right-handed)
 *     Wall.start / Zone.polygon / Slab.polygon are [x, z] plan tuples.
 *     Item.position is [x, y, z] with y as elevation.
 *
 * To preserve handedness (and therefore not mirror the building) the mapping
 * MUST negate the second plan axis:
 *
 *     (x, y, z_elev)  ->  [x, z_elev, -y]
 *     plan (x, y)     ->  [x, -y]
 *
 * Mapping +Y to +Z instead would produce a scene that *looks* fine but is
 * mirrored — asymmetric layouts flip and polygon winding reverses. Two
 * consequences we handle explicitly below:
 *   1. Polygon winding inverts, so CCW input is reversed to stay CCW.
 *   2. Plan rotations invert sign (CCW about +Z becomes CW about +Y).
 */

import type {
  BoundingBox,
  FurnitureItem,
  GeneratedLayout,
  Point2D,
  Wall,
  Zone,
} from '../types';
import { assetForFurniture } from './furnitureAssets';

// ---------------------------------------------------------------------------
// Types (structural mirrors of Pascal's Zod schemas — validated in scripts/)
// ---------------------------------------------------------------------------

export type PlanPoint = [number, number]; // Pascal [x, z]

export interface PascalSceneNode {
  object?: 'node';
  id: string;
  type: string;
  name?: string;
  parentId: string | null;
  visible?: boolean;
  metadata?: Record<string, unknown>;
  children?: string[];
  [key: string]: unknown;
}

export interface PascalScene {
  nodes: Record<string, PascalSceneNode>;
  rootNodeIds: string[];
}

export interface ConvertOptions {
  /**
   * Which plan axis convention the front face of a wall follows. Pascal does
   * not document this precisely; we assume "front" is the left-hand side of
   * the start->end direction vector. Flip if walls render inside-out.
   */
  frontIsLeftOfDirection?: boolean;
  /** Slab elevation in metres. Pascal's own default is 0.05. */
  slabElevation?: number;
  /** Level index (0 = ground). Multi-floor is a later pass. */
  levelIndex?: number;
}

const DEFAULTS: Required<ConvertOptions> = {
  frontIsLeftOfDirection: true,
  slabElevation: 0.0,
  levelIndex: 0,
};

/**
 * How far a wall-mounted item may sit from a wall and still be hosted on it,
 * in metres. Beyond this there is no plausible wall to mount on, and the item
 * is dropped rather than left hanging in space.
 */
const WALL_HOST_MAX_DISTANCE = 2.0;

// ---------------------------------------------------------------------------
// Coordinate helpers
// ---------------------------------------------------------------------------

/** Our plan (x, y) -> Pascal plan [x, z]. Negates Y to preserve handedness. */
export function toPlan(p: Point2D): PlanPoint {
  return [p.x, -p.y];
}

/** Our elevation (Point3D.z) -> Pascal's up axis. Identity, named for clarity. */
export function toElevation(z: number): number {
  return z;
}

/**
 * Our plan rotation (degrees CCW about +Z) -> Pascal euler [x, y, z] radians.
 * The Y-negation flips rotation direction, hence the leading minus.
 */
export function toEuler(degrees: number): [number, number, number] {
  return [0, -(degrees * Math.PI) / 180, 0];
}

/**
 * Fit a catalog model to the footprint our layout engine intended.
 *
 * Our FurnitureItem carries width/depth (plan) and height (vertical); the
 * asset's `dimensions` are [width, height, depth] in Pascal's Y-up frame. A
 * desk we sized 1.6 x 0.8 m has to be scaled against whatever the GLB happens
 * to measure, or every item renders at the model's native size.
 *
 * Crucially the two can disagree about which plan axis is the long one. Our
 * whiteboard is 0.05 wide by 1.5 deep (thin, running along Y); the catalog's
 * picture is 1.47 wide by 0.06 deep (thin, running along Z). Scaling axis for
 * axis then asks for 25x on one axis and 0.03x on another, producing a
 * smeared, unrecognisable model. When the aspects disagree we rotate the asset
 * a quarter turn and swap the plan axes instead.
 */
function fitAsset(
  item: FurnitureItem,
  dims: [number, number, number],
): { scale: [number, number, number]; extraYawDegrees: number } {
  const safe = (want: number, have: number) =>
    have > 1e-6 && want > 1e-6 ? want / have : 1;

  const [assetW, assetH, assetD] = dims;
  const itemIsWide = item.width >= item.depth;
  const assetIsWide = assetW >= assetD;
  const swapPlanAxes = itemIsWide !== assetIsWide;

  const wantW = swapPlanAxes ? item.depth : item.width;
  const wantD = swapPlanAxes ? item.width : item.depth;

  return {
    scale: [safe(wantW, assetW), safe(item.height, assetH), safe(wantD, assetD)],
    extraYawDegrees: swapPlanAxes ? 90 : 0,
  };
}

/**
 * Nearest wall to a point, with the parametric position along it.
 *
 * Wall-mounted furniture (whiteboards, screens) arrives from the layout engine
 * as a thin item at an elevation — the engine's way of saying "flat against a
 * wall". Pascal expresses the same idea structurally: the item becomes a child
 * of a WallNode with a `wallT` from 0 to 1 along its length. Without that host
 * the item simply renders wherever its position says, which is how a painting
 * ends up floating in mid-air a metre off the floor.
 */
function nearestWall(
  point: Point2D,
  walls: { id: string; start: Point2D; end: Point2D }[],
): { id: string; t: number; distance: number } | null {
  let best: { id: string; t: number; distance: number } | null = null;

  for (const wall of walls) {
    const dx = wall.end.x - wall.start.x;
    const dy = wall.end.y - wall.start.y;
    const lengthSq = dx * dx + dy * dy;
    if (lengthSq < 1e-9) continue;

    // Projection of the point onto the segment, clamped to its ends.
    const raw =
      ((point.x - wall.start.x) * dx + (point.y - wall.start.y) * dy) / lengthSq;
    const t = Math.max(0, Math.min(1, raw));

    const projX = wall.start.x + t * dx;
    const projY = wall.start.y + t * dy;
    const distance = Math.hypot(point.x - projX, point.y - projY);

    if (!best || distance < best.distance) best = { id: wall.id, t, distance };
  }

  return best;
}

/** Signed area of a plan polygon. Positive = counter-clockwise. */
function signedArea(points: PlanPoint[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, z1] = points[i];
    const [x2, z2] = points[(i + 1) % points.length];
    sum += x1 * z2 - x2 * z1;
  }
  return sum / 2;
}

/** Force counter-clockwise winding in Pascal space. */
function ensureCCW(points: PlanPoint[]): PlanPoint[] {
  return signedArea(points) < 0 ? [...points].reverse() : points;
}

/** Axis-aligned BoundingBox -> Pascal polygon, CCW, four corners. */
export function boxToPolygon(box: BoundingBox): PlanPoint[] {
  const { min_point: lo, max_point: hi } = box;
  return ensureCCW([
    toPlan({ x: lo.x, y: lo.y }),
    toPlan({ x: hi.x, y: lo.y }),
    toPlan({ x: hi.x, y: hi.y }),
    toPlan({ x: lo.x, y: hi.y }),
  ]);
}

// ---------------------------------------------------------------------------
// Deterministic IDs
// ---------------------------------------------------------------------------

/**
 * Pascal enforces a `<type>_` prefix on node ids (a ZoneNode will reject a
 * `wall_` id). We generate deterministic sequential ids rather than using
 * Pascal's nanoid-based generateId so that converting the same layout twice
 * produces byte-identical output and two layout variants can be diffed.
 */
function makeIdFactory() {
  const counters: Record<string, number> = {};
  return (type: string): string => {
    counters[type] = (counters[type] ?? 0) + 1;
    return `${type}_${String(counters[type]).padStart(6, '0')}`;
  };
}

// ---------------------------------------------------------------------------
// Wall side classification
// ---------------------------------------------------------------------------

/**
 * Pascal wants to know, per wall face, whether it looks at interior or
 * exterior space (it drives cutaway rendering). We only carry a single
 * `is_exterior` boolean, so we recover the missing half geometrically: the
 * face pointing toward the floor-plate centroid is the interior one.
 */
function classifyWallSides(
  wall: Wall,
  centroid: Point2D,
  frontIsLeftOfDirection: boolean,
): { frontSide: 'interior' | 'exterior' | 'unknown'; backSide: 'interior' | 'exterior' | 'unknown' } {
  if (!wall.is_exterior) {
    return { frontSide: 'interior', backSide: 'interior' };
  }

  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { frontSide: 'unknown', backSide: 'unknown' };

  // Left-hand normal of the direction vector, in OUR coordinate space.
  const nx = -dy / len;
  const ny = dx / len;

  const mx = (wall.start.x + wall.end.x) / 2;
  const my = (wall.start.y + wall.end.y) / 2;

  // Positive => the left normal points toward the building interior.
  const towardCentroid = (centroid.x - mx) * nx + (centroid.y - my) * ny;
  const leftIsInterior = towardCentroid > 0;

  const front = frontIsLeftOfDirection ? leftIsInterior : !leftIsInterior;
  return {
    frontSide: front ? 'interior' : 'exterior',
    backSide: front ? 'exterior' : 'interior',
  };
}

// ---------------------------------------------------------------------------
// Main conversion
// ---------------------------------------------------------------------------

export function layoutToPascalScene(
  layout: GeneratedLayout,
  options: ConvertOptions = {},
): PascalScene {
  const opts = { ...DEFAULTS, ...options };
  const nextId = makeIdFactory();
  const nodes: Record<string, PascalSceneNode> = {};

  const fp = layout.floor_plan;
  const boundary = fp.boundary;
  const centroid: Point2D = {
    x: (boundary.min_point.x + boundary.max_point.x) / 2,
    y: (boundary.min_point.y + boundary.max_point.y) / 2,
  };

  const stamp = (extra: Record<string, unknown> = {}) => ({
    generatedBy: 'office-layout-ai',
    layoutId: layout.layout_id,
    ...extra,
  });

  // --- Site -----------------------------------------------------------------
  // Our FloorPlan has no site concept; we synthesize one from the boundary.
  // Note SiteNode.polygon is an OBJECT ({type, points}), unlike Zone/Slab
  // which take a bare array. This asymmetry is easy to trip over.
  const siteId = nextId('site');
  const buildingId = nextId('building');
  const levelId = nextId('level');
  const slabId = nextId('slab');

  nodes[siteId] = {
    object: 'node',
    id: siteId,
    type: 'site',
    name: layout.name || 'Site',
    parentId: null,
    visible: true,
    polygon: { type: 'polygon', points: boxToPolygon(boundary) },
    children: [buildingId],
    metadata: stamp({ totalArea: layout.total_area }),
  };

  // --- Building -------------------------------------------------------------
  nodes[buildingId] = {
    object: 'node',
    id: buildingId,
    type: 'building',
    name: layout.name || 'Building',
    parentId: siteId,
    visible: true,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    children: [levelId],
    metadata: stamp({ style: layout.style }),
  };

  // --- Level ----------------------------------------------------------------
  // LevelNode.level is an integer INDEX, not an elevation. Our floor_height
  // therefore rides in metadata until multi-floor support lands.
  const levelChildren: string[] = [slabId];
  nodes[levelId] = {
    object: 'node',
    id: levelId,
    type: 'level',
    name: 'Ground Floor',
    parentId: buildingId,
    visible: true,
    level: opts.levelIndex,
    children: levelChildren,
    metadata: stamp({
      floorHeight: fp.floor_height ?? 3.0,
      unit: fp.unit ?? 'meters',
    }),
  };

  // --- Slab -----------------------------------------------------------------
  // We have no slab concept at all today (the frontend draws a single plane),
  // so one is generated from the floor plan boundary. Items elect a
  // supportSlabId from this in later passes.
  nodes[slabId] = {
    object: 'node',
    id: slabId,
    type: 'slab',
    name: 'Floor Slab',
    parentId: levelId,
    visible: true,
    polygon: boxToPolygon(boundary),
    holes: [],
    elevation: opts.slabElevation,
    autoFromWalls: false,
    metadata: stamp({ usableArea: layout.usable_area }),
  };

  // --- Walls ----------------------------------------------------------------
  // Emitted walls, kept in OUR coordinate space so wall-mounted furniture can
  // be matched to a host before the axis flip.
  const wallHosts: { id: string; start: Point2D; end: Point2D }[] = [];
  let skippedWalls = 0;
  for (let sourceIndex = 0; sourceIndex < fp.walls.length; sourceIndex++) {
    const wall = fp.walls[sourceIndex];
    const len = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
    if (len < 1e-3) {
      // Real DXF exports contain zero-length segments. Dropping them means
      // output indices no longer track input indices, so the source index is
      // recorded explicitly rather than inferred from position.
      skippedWalls++;
      continue;
    }

    const id = nextId('wall');
    const { frontSide, backSide } = classifyWallSides(
      wall,
      centroid,
      opts.frontIsLeftOfDirection,
    );

    nodes[id] = {
      object: 'node',
      id,
      type: 'wall',
      parentId: levelId,
      visible: true,
      start: toPlan(wall.start),
      end: toPlan(wall.end),
      thickness: wall.thickness ?? 0.15,
      height: wall.height ?? fp.floor_height ?? 3.0,
      frontSide,
      backSide,
      children: [], // doors/windows attach here once the association pass exists
      metadata: stamp({ isExterior: wall.is_exterior, sourceIndex }),
    };
    wallHosts.push({ id, start: wall.start, end: wall.end });
    levelChildren.push(id);
  }

  // --- Furniture ------------------------------------------------------------
  // Items are parented to the LEVEL, not the zone: Pascal's ZoneNode has no
  // children, so zone membership becomes a spatial question rather than a
  // containment one. We record the owning zone in metadata so per-zone metrics
  // can still be recomputed after an edit.
  let skippedFurniture = 0;
  const skippedTypes = new Set<string>();

  const emitFurniture = (item: FurnitureItem, zoneName: string, zoneType: string) => {
    const asset = assetForFurniture(item.furniture_type);
    if (!asset) {
      skippedFurniture++;
      skippedTypes.add(item.furniture_type);
      return;
    }

    const id = nextId('item');
    const fit = fitAsset(item, asset.dimensions);

    // Which items belong on a wall has to be decided from OUR data, not the
    // asset's metadata. Pascal's `television` carries no attachTo flag, so
    // relying on the catalog left screens floating at 1.2 m while whiteboards
    // were hosted correctly.
    //
    // The layout engine's own convention is the reliable signal: a thing that
    // is raised off the floor AND thin on one plan axis is mounted flat
    // against a wall. A coffee machine is raised (0.9 m, sitting on a counter)
    // but not thin, so it stays a floor item and lands on the counter beneath
    // it — which is exactly right.
    const elevation = item.position.z ?? 0;
    const isThin = Math.min(item.width, item.depth) <= 0.15;
    const wallMounted =
      asset.attachTo === 'wall' ||
      asset.attachTo === 'wall-side' ||
      (elevation > 0.1 && isThin);

    if (wallMounted) {
      const host = nearestWall(item.position, wallHosts);
      if (!host || host.distance > WALL_HOST_MAX_DISTANCE) {
        // Nothing close enough to mount on. Skipping beats floating.
        skippedFurniture++;
        skippedTypes.add(item.furniture_type);
        return;
      }

      nodes[id] = {
        object: 'node',
        id,
        type: 'item',
        name: asset.name,
        parentId: host.id,
        visible: true,
        // Position is face-local for a wall child; the elevation is what
        // matters, the along-wall placement comes from wallT.
        position: [0, toElevation(item.position.z ?? 0), 0],
        rotation: [0, 0, 0],
        scale: fit.scale,
        children: [],
        wallId: host.id,
        wallT: host.t,
        asset: {
          id: asset.id,
          category: asset.category,
          name: asset.name,
          thumbnail: asset.thumbnail,
          src: asset.src,
          source: 'library',
          dimensions: asset.dimensions,
          offset: asset.offset,
          rotation: asset.rotation,
          scale: asset.scale,
          ...(asset.attachTo ? { attachTo: asset.attachTo } : {}),
          ...(asset.surface ? { surface: asset.surface } : {}),
        },
        metadata: stamp({
          furnitureType: item.furniture_type,
          zoneName,
          zoneType,
          hostWallDistance: Number(host.distance.toFixed(3)),
        }),
      };
      (nodes[host.id].children as string[]).push(id);
      return;
    }

    nodes[id] = {
      object: 'node',
      id,
      type: 'item',
      name: asset.name,
      parentId: levelId,
      visible: true,
      position: [
        item.position.x,
        toElevation(item.position.z ?? 0),
        -item.position.y,
      ],
      rotation: toEuler((item.rotation ?? 0) + fit.extraYawDegrees),
      scale: fit.scale,
      children: [],
      asset: {
        id: asset.id,
        category: asset.category,
        name: asset.name,
        thumbnail: asset.thumbnail,
        src: asset.src,
        source: 'library',
        dimensions: asset.dimensions,
        offset: asset.offset,
        rotation: asset.rotation,
        scale: asset.scale,
        ...(asset.attachTo ? { attachTo: asset.attachTo } : {}),
        ...(asset.surface ? { surface: asset.surface } : {}),
      },
      metadata: stamp({
        furnitureType: item.furniture_type,
        zoneName,
        zoneType,
        // Our colour is a flat swatch; the GLB brings its own materials, so
        // this is kept only for round-tripping back to our schema.
        sourceColor: item.color,
      }),
    };
    levelChildren.push(id);
  };

  // --- Zones ----------------------------------------------------------------
  // Our Zone is an axis-aligned rectangle; Pascal's is an arbitrary polygon.
  // Widening is lossless. Narrowing (Pascal -> us) is NOT, which is why the
  // Pascal scene should be treated as source of truth on the way back.
  for (const zone of layout.zones as Zone[]) {
    const id = nextId('zone');
    nodes[id] = {
      object: 'node',
      id,
      type: 'zone',
      name: zone.name,
      parentId: levelId,
      visible: true,
      polygon: boxToPolygon(zone.boundary),
      color: zone.color,
      metadata: stamp({
        // Everything Pascal has no field for survives here, and this is also
        // how we tell our generated geometry from the user's own edits.
        zoneType: zone.zone_type,
        area: zone.area,
        capacity: zone.capacity,
        furnitureCount: zone.furniture?.length ?? 0,
      }),
    };
    levelChildren.push(id);

    for (const item of zone.furniture ?? []) {
      emitFurniture(item, zone.name, zone.zone_type);
    }
  }

  // Surface what was dropped rather than letting it vanish silently.
  Object.assign(nodes[levelId].metadata as Record<string, unknown>, {
    skippedDegenerateWalls: skippedWalls,
    skippedFurniture,
    skippedFurnitureTypes: [...skippedTypes],
  });

  return { nodes, rootNodeIds: [siteId] };
}

/** Convenience: how much of a layout survived the conversion. */
export function summarizeScene(scene: PascalScene) {
  const byType: Record<string, number> = {};
  for (const node of Object.values(scene.nodes)) {
    byType[node.type] = (byType[node.type] ?? 0) + 1;
  }
  return { total: Object.keys(scene.nodes).length, byType };
}
