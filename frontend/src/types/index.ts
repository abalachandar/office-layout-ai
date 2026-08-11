export type ZoneType =
  | 'work_area'
  | 'meeting_room'
  | 'pantry'
  | 'common_area'
  | 'reception'
  | 'executive_cabin'
  | 'server_room'
  | 'restroom'
  | 'storage'
  | 'corridor'
  | 'phone_booth'
  | 'collaboration_zone'
  | 'wellness_room'
  | 'lobby';

export type FurnitureType =
  | 'desk'
  | 'chair'
  | 'conference_table'
  | 'sofa'
  | 'bookshelf'
  | 'filing_cabinet'
  | 'whiteboard'
  | 'tv_screen'
  | 'kitchen_counter'
  | 'refrigerator'
  | 'coffee_machine'
  | 'plant'
  | 'partition'
  | 'reception_desk'
  | 'phone_booth_pod'
  | 'standing_desk'
  | 'bean_bag'
  | 'dining_table';

export type DesignStyle =
  | 'modern'
  | 'industrial'
  | 'minimalist'
  | 'biophilic'
  | 'corporate'
  | 'startup'
  | 'coworking';

export interface Point2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface BoundingBox {
  min_point: Point2D;
  max_point: Point2D;
}

export interface Wall {
  start: Point2D;
  end: Point2D;
  thickness: number;
  height: number;
  is_exterior: boolean;
}

export interface Door {
  position: Point2D;
  width: number;
  height: number;
  angle: number;
  is_main_entry: boolean;
}

export interface Window {
  position: Point2D;
  width: number;
  height: number;
  sill_height: number;
  angle: number;
}

export interface Column {
  position: Point2D;
  width: number;
  depth: number;
  is_structural: boolean;
}

export interface MEPAnalysis {
  hvac_zones: BoundingBox[];
  electrical_points: Point2D[];
  plumbing_points: Point2D[];
  fire_exits: Point2D[];
  sprinkler_heads: Point2D[];
  duct_routes: Point2D[][];
  electrical_panels: Point2D[];
  data_points: Point2D[];
  constraints: string[];
}

export interface FloorPlan {
  walls: Wall[];
  doors: Door[];
  windows: Window[];
  columns: Column[];
  boundary: BoundingBox;
  total_area: number;
  usable_area: number;
  mep: MEPAnalysis;
  floor_height: number;
  unit: string;
}

export interface FurnitureItem {
  furniture_type: FurnitureType;
  position: Point3D;
  rotation: number;
  width: number;
  depth: number;
  height: number;
  color: string;
}

export interface Zone {
  zone_type: ZoneType;
  name: string;
  boundary: BoundingBox;
  area: number;
  furniture: FurnitureItem[];
  capacity: number;
  color: string;
}

export interface GeneratedLayout {
  layout_id: string;
  name: string;
  description: string;
  zones: Zone[];
  total_area: number;
  usable_area: number;
  total_capacity: number;
  desk_count: number;
  meeting_room_count: number;
  efficiency_score: number;
  cost_estimate: number | null;
  carbon_estimate: number | null;
  style: DesignStyle;
  floor_plan: FloorPlan;
}

export interface LayoutResponse {
  project_id: string;
  floor_plan: FloorPlan;
  layouts: GeneratedLayout[];
  mep_analysis: MEPAnalysis;
}

export interface LayoutPreferences {
  headcount: number;
  meeting_rooms: number;
  has_pantry: boolean;
  has_reception: boolean;
  has_phone_booths: boolean;
  phone_booth_count: number;
  has_wellness_room: boolean;
  has_server_room: boolean;
  has_collaboration_zones: boolean;
  executive_cabins: number;
  open_desk_ratio: number;
  design_style: DesignStyle;
  density: 'compact' | 'standard' | 'spacious';
  layout_count: number;
}
