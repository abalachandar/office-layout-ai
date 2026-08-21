/**
 * furnitureAssets.ts
 *
 * Maps our FurnitureType values onto assets from Pascal's built-in item
 * catalog, so converted layouts render real 3D models instead of nothing.
 *
 * GENERATED from @pascal-app/editor's CATALOG_ITEMS — do not hand-edit the
 * asset records; regenerate if the catalog changes. The records are inlined
 * rather than imported because importing @pascal-app/editor pulls its raw
 * TypeScript source into the build (it needs ES2022 lib, @types/node and
 * @types/howler, which produces 25 type errors in this project).
 *
 * Models are served from Pascal's public CDN, so the Pascal view needs
 * network access to display furniture.
 */

import type { FurnitureType } from '../types';

export interface CatalogAsset {
  id: string;
  category: string;
  name: string;
  src: string;
  thumbnail: string;
  /** [width, height, depth] in metres, height being the vertical axis. */
  dimensions: [number, number, number];
  offset: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  attachTo?: 'wall' | 'wall-side' | 'ceiling';
  surface?: { height: number };
}

export const CATALOG_ASSETS: Record<string, CatalogAsset> = {
  "office-table": {
    "id": "office-table",
    "category": "furniture",
    "name": "Office Table",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/office-table/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/office-table/thumbnail.png",
    "dimensions": [
      1.51,
      0.76,
      0.62
    ],
    "offset": [
      -0.0001,
      0,
      -0.0052
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ],
    "surface": {
      "height": 0.75
    }
  },
  "office-chair": {
    "id": "office-chair",
    "category": "furniture",
    "name": "Office Chair",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/office-chair/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/office-chair/thumbnail.png",
    "dimensions": [
      0.66,
      1.16,
      0.69
    ],
    "offset": [
      0.0024,
      0.0015,
      0.0332
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ]
  },
  "dining-table": {
    "id": "dining-table",
    "category": "furniture",
    "name": "Dining Table",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/dining-table/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/dining-table/thumbnail.png",
    "dimensions": [
      2.16,
      0.7,
      0.95
    ],
    "offset": [
      0,
      0,
      -0.0077
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ],
    "surface": {
      "height": 0.7
    }
  },
  "sofa": {
    "id": "sofa",
    "category": "furniture",
    "name": "Sofa",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/sofa/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/sofa/thumbnail.png",
    "dimensions": [
      2.06,
      0.74,
      1.01
    ],
    "offset": [
      -0.0023,
      0.009,
      0.0459
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ]
  },
  "bookshelf": {
    "id": "bookshelf",
    "category": "furniture",
    "name": "Bookshelf",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/bookshelf/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/bookshelf/thumbnail.png",
    "dimensions": [
      0.93,
      1.99,
      0.33
    ],
    "offset": [
      0,
      0,
      0.0032
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ]
  },
  "dresser": {
    "id": "dresser",
    "category": "furniture",
    "name": "Dresser",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/dresser/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/dresser/thumbnail.png",
    "dimensions": [
      1.23,
      0.73,
      0.61
    ],
    "offset": [
      0,
      0,
      -0.0066
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ],
    "surface": {
      "height": 0.73
    }
  },
  "picture": {
    "id": "picture",
    "category": "furniture",
    "name": "Picture",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/picture/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/picture/thumbnail.png",
    "dimensions": [
      1.47,
      0.82,
      0.06
    ],
    "offset": [
      0,
      0.41,
      0
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ],
    "attachTo": "wall-side"
  },
  "television": {
    "id": "television",
    "category": "appliance",
    "name": "Television",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/television/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/television/thumbnail.png",
    "dimensions": [
      1.62,
      1.07,
      0.38
    ],
    "offset": [
      0,
      0,
      0
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ]
  },
  "kitchen-counter": {
    "id": "kitchen-counter",
    "category": "kitchen",
    "name": "Kitchen Counter",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/kitchen-counter/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/kitchen-counter/thumbnail.png",
    "dimensions": [
      1.96,
      0.73,
      0.63
    ],
    "offset": [
      0.0012,
      0,
      -0.0004
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ],
    "surface": {
      "height": 0.73
    }
  },
  "fridge": {
    "id": "fridge",
    "category": "kitchen",
    "name": "Fridge",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/fridge/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/fridge/thumbnail.png",
    "dimensions": [
      0.7,
      1.92,
      0.72
    ],
    "offset": [
      0,
      0,
      -0.0507
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ]
  },
  "coffee-machine": {
    "id": "coffee-machine",
    "category": "appliance",
    "name": "Coffee Machine",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/coffee-machine/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/coffee-machine/thumbnail.png",
    "dimensions": [
      0.16,
      0.24,
      0.23
    ],
    "offset": [
      0.0003,
      0.0003,
      -0.0366
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ]
  },
  "indoor-plant": {
    "id": "indoor-plant",
    "category": "furniture",
    "name": "Indoor Plant",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/indoor-plant/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/indoor-plant/thumbnail.png",
    "dimensions": [
      0.69,
      1.63,
      0.83
    ],
    "offset": [
      -0.0506,
      0,
      0.0664
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ]
  },
  "standing-desk-mo8wgz95": {
    "id": "standing-desk-mo8wgz95",
    "category": "furniture",
    "name": "Standing Desk",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/standing-desk-mo8wgz95/models/item_model_zzZ58018waP8VY6Z.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/standing-desk-mo8wgz95/thumbnail.png",
    "dimensions": [
      1.41,
      0.85,
      0.68
    ],
    "offset": [
      0,
      0.4203,
      0.0019
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1.4,
      1.4,
      1.4
    ]
  },
  "lounge-chair": {
    "id": "lounge-chair",
    "category": "furniture",
    "name": "Lounge Chair",
    "src": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/lounge-chair/model.glb",
    "thumbnail": "https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/lounge-chair/thumbnail.png",
    "dimensions": [
      0.68,
      1.03,
      1.26
    ],
    "offset": [
      0,
      0.0034,
      0.0894
    ],
    "rotation": [
      0,
      0,
      0
    ],
    "scale": [
      1,
      1,
      1
    ]
  }
};

/**
 * Our furniture types to catalog asset ids.
 *
 * `partition` and `phone_booth_pod` have no sensible counterpart in the
 * catalog and are deliberately absent — the converter skips them and reports
 * the count rather than substituting something misleading.
 */
export const FURNITURE_ASSET_IDS: Partial<Record<FurnitureType, string>> = {
  "desk": "office-table",
  "chair": "office-chair",
  "conference_table": "dining-table",
  "sofa": "sofa",
  "bookshelf": "bookshelf",
  "filing_cabinet": "dresser",
  "whiteboard": "picture",
  "tv_screen": "television",
  "kitchen_counter": "kitchen-counter",
  "refrigerator": "fridge",
  "coffee_machine": "coffee-machine",
  "plant": "indoor-plant",
  "reception_desk": "office-table",
  "standing_desk": "standing-desk-mo8wgz95",
  "bean_bag": "lounge-chair",
  "dining_table": "dining-table"
};

/** Types we knowingly do not render. */
export const UNMAPPED_FURNITURE: FurnitureType[] = ["partition","phone_booth_pod"];

export function assetForFurniture(type: FurnitureType): CatalogAsset | null {
  const id = FURNITURE_ASSET_IDS[type];
  return id ? (CATALOG_ASSETS[id] ?? null) : null;
}
