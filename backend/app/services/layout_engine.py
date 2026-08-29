"""
Layout generation engine — acts as a senior interior design architect.

Uses constraint-based placement with MEP awareness to generate multiple
distinct office layout variants from a parsed floor plan.
"""

from __future__ import annotations

import math
import random
import uuid
from typing import Optional

from app.models.schemas import (
    BoundingBox,
    Column,
    DesignStyle,
    Door,
    FloorPlan,
    FurnitureItem,
    FurnitureType,
    GeneratedLayout,
    LayoutPreferences,
    MEPAnalysis,
    Point2D,
    Point3D,
    Wall,
    Window,
    Zone,
    ZoneType,
)

ZONE_COLORS = {
    ZoneType.WORK_AREA: "#E3F2FD",
    ZoneType.MEETING_ROOM: "#FFF3E0",
    ZoneType.PANTRY: "#E8F5E9",
    ZoneType.COMMON_AREA: "#F3E5F5",
    ZoneType.RECEPTION: "#FFF8E1",
    ZoneType.EXECUTIVE_CABIN: "#E8EAF6",
    ZoneType.SERVER_ROOM: "#ECEFF1",
    ZoneType.RESTROOM: "#E0F7FA",
    ZoneType.STORAGE: "#EFEBE9",
    ZoneType.CORRIDOR: "#FAFAFA",
    ZoneType.PHONE_BOOTH: "#FCE4EC",
    ZoneType.COLLABORATION_ZONE: "#F1F8E9",
    ZoneType.WELLNESS_ROOM: "#E0F2F1",
    ZoneType.LOBBY: "#FFF9C4",
}

STYLE_PALETTES = {
    DesignStyle.MODERN: {
        "desk": "#455A64", "chair": "#78909C", "accent": "#2196F3",
        "wall_accent": "#E3F2FD", "floor": "#ECEFF1",
    },
    DesignStyle.INDUSTRIAL: {
        "desk": "#5D4037", "chair": "#795548", "accent": "#FF9800",
        "wall_accent": "#EFEBE9", "floor": "#D7CCC8",
    },
    DesignStyle.MINIMALIST: {
        "desk": "#FAFAFA", "chair": "#E0E0E0", "accent": "#000000",
        "wall_accent": "#FFFFFF", "floor": "#F5F5F5",
    },
    DesignStyle.BIOPHILIC: {
        "desk": "#795548", "chair": "#8D6E63", "accent": "#4CAF50",
        "wall_accent": "#E8F5E9", "floor": "#C8E6C9",
    },
    DesignStyle.CORPORATE: {
        "desk": "#37474F", "chair": "#546E7A", "accent": "#1565C0",
        "wall_accent": "#E8EAF6", "floor": "#CFD8DC",
    },
    DesignStyle.STARTUP: {
        "desk": "#FAFAFA", "chair": "#E0E0E0", "accent": "#E91E63",
        "wall_accent": "#FCE4EC", "floor": "#F5F5F5",
    },
    DesignStyle.COWORKING: {
        "desk": "#5D4037", "chair": "#8D6E63", "accent": "#FF5722",
        "wall_accent": "#FBE9E7", "floor": "#EFEBE9",
    },
}

DESK_SIZE = {"width": 1.4, "depth": 0.7, "height": 0.75}
CHAIR_SIZE = {"width": 0.5, "depth": 0.5, "height": 1.1}
STANDING_DESK_SIZE = {"width": 1.6, "depth": 0.8, "height": 1.1}
CONF_TABLE_SMALL = {"width": 2.4, "depth": 1.2, "height": 0.75}
CONF_TABLE_LARGE = {"width": 4.0, "depth": 1.5, "height": 0.75}

SQ_M_PER_PERSON_COMPACT = 5.0
SQ_M_PER_PERSON_STANDARD = 8.0
SQ_M_PER_PERSON_SPACIOUS = 12.0

MEETING_ROOM_MIN_AREA = 8.0
PANTRY_MIN_AREA = 12.0
RECEPTION_MIN_AREA = 10.0
EXEC_CABIN_AREA = 12.0
PHONE_BOOTH_AREA = 2.5
SERVER_ROOM_AREA = 8.0
WELLNESS_ROOM_AREA = 9.0
COLLAB_ZONE_MIN_AREA = 15.0


def _sq_m_per_person(density: str) -> float:
    return {
        "compact": SQ_M_PER_PERSON_COMPACT,
        "standard": SQ_M_PER_PERSON_STANDARD,
        "spacious": SQ_M_PER_PERSON_SPACIOUS,
    }.get(density, SQ_M_PER_PERSON_STANDARD)


class LayoutEngine:
    """Generates multiple layout variants given a floor plan and preferences."""

    # Grid cell size, in metres, for the interior-wall spatial index. A real
    # floor plan carries well over a thousand wall segments; testing every
    # candidate rectangle against all of them is too slow, so walls are bucketed
    # and only nearby ones are checked.
    _WALL_GRID_CELL = 5.0

    # How far a zone may overlap a wall before it counts as a collision. Rooms
    # legitimately abut their walls; what we are trying to prevent is a wall
    # running *through* a zone.
    _WALL_TOLERANCE = 0.25

    def __init__(self, floor_plan: FloorPlan, preferences: LayoutPreferences):
        self.fp = floor_plan
        self.prefs = preferences
        self.palette = STYLE_PALETTES.get(preferences.design_style, STYLE_PALETTES[DesignStyle.MODERN])
        self._rng = random.Random()
        self._wall_grid = self._build_wall_index()

    # ------------------------------------------------------------------
    # Interior wall awareness
    # ------------------------------------------------------------------

    def _build_wall_index(self) -> dict[tuple[int, int], list[BoundingBox]]:
        """
        Bucket interior wall footprints into a uniform grid.

        Placement previously considered only the floor plate's bounding
        rectangle, so on a real plan — the Ascendas export has 1,378 walls —
        roughly a third of all furniture ended up embedded inside walls. The
        engine now treats walls as obstacles, which needs to be cheap because
        placement tries hundreds of candidates per zone.

        Exterior walls are excluded: they form the envelope, zones are already
        inset from it by a margin, and treating them as obstacles would
        over-constrain narrow plates.
        """
        grid: dict[tuple[int, int], list[BoundingBox]] = {}
        cell = self._WALL_GRID_CELL

        for wall in self.fp.walls:
            if wall.is_exterior:
                continue
            half = max(wall.thickness, 0.05) / 2
            box = BoundingBox(
                min_point=Point2D(
                    x=min(wall.start.x, wall.end.x) - half,
                    y=min(wall.start.y, wall.end.y) - half,
                ),
                max_point=Point2D(
                    x=max(wall.start.x, wall.end.x) + half,
                    y=max(wall.start.y, wall.end.y) + half,
                ),
            )
            for cx in range(int(box.min_point.x // cell), int(box.max_point.x // cell) + 1):
                for cy in range(int(box.min_point.y // cell), int(box.max_point.y // cell) + 1):
                    grid.setdefault((cx, cy), []).append(box)

        return grid

    def _hits_wall(self, rect: BoundingBox) -> bool:
        """Does an interior wall pass through this rectangle?"""
        if not self._wall_grid:
            return False

        tol = self._WALL_TOLERANCE
        # Shrink before testing so a zone may sit flush against a wall.
        inner = BoundingBox(
            min_point=Point2D(x=rect.min_point.x + tol, y=rect.min_point.y + tol),
            max_point=Point2D(x=rect.max_point.x - tol, y=rect.max_point.y - tol),
        )
        if inner.width <= 0 or inner.height <= 0:
            return False

        cell = self._WALL_GRID_CELL
        seen: set[int] = set()
        for cx in range(int(inner.min_point.x // cell), int(inner.max_point.x // cell) + 1):
            for cy in range(int(inner.min_point.y // cell), int(inner.max_point.y // cell) + 1):
                for box in self._wall_grid.get((cx, cy), ()):
                    if id(box) in seen:
                        continue
                    seen.add(id(box))
                    if self._overlaps(inner, box):
                        return True
        return False

    def _blocked(self, candidate: BoundingBox, allocated: list[BoundingBox]) -> bool:
        """A placement is blocked by an existing zone or by an interior wall."""
        return self._overlaps_any(candidate, allocated) or self._hits_wall(candidate)

    def _spot_is_free(
        self, x: float, y: float, w: float, d: float,
        allocated: list[BoundingBox],
        placed: Optional[list[BoundingBox]] = None,
    ) -> bool:
        """
        Is this furniture footprint clear of rooms, walls and other furniture?

        Two separate failures live here:

        Open-plan desks were laid out on a grid across the work area with only
        a boundary check, so any room already placed inside that span — meeting
        rooms, the pantry, executive cabins — had desks rendered straight
        through it.

        And each furniture pass (open desks, then standing desks, then plants)
        ran its own grid with its own spacing, unaware of what earlier passes
        had put down. The two desk grids interleaved half a metre apart, which
        is what made the floor look randomly strewn rather than laid out.
        `placed` carries the footprints committed so far in this zone.
        """
        box = BoundingBox(
            min_point=Point2D(x=x, y=y),
            max_point=Point2D(x=x + w, y=y + d),
        )
        if self._overlaps_any(box, allocated) or self._hits_wall(box):
            return False
        if placed and self._overlaps_any(box, placed):
            return False
        return True

    @staticmethod
    def _commit(placed: list[BoundingBox], x: float, y: float, w: float, d: float) -> None:
        """Record a footprint so later passes route around it."""
        placed.append(
            BoundingBox(
                min_point=Point2D(x=x, y=y),
                max_point=Point2D(x=x + w, y=y + d),
            )
        )

    def generate(self, count: int = 3, seed: Optional[int] = None) -> list[GeneratedLayout]:
        if seed is not None:
            self._rng.seed(seed)

        layouts: list[GeneratedLayout] = []
        strategies = self._pick_strategies(count)

        for idx, strategy in enumerate(strategies):
            self._rng.seed((seed or 42) + idx * 1000)
            layout = self._generate_single(idx, strategy)
            layouts.append(layout)

        return layouts

    def _pick_strategies(self, count: int) -> list[str]:
        pool = ["perimeter_focused", "open_plan_center", "pod_clusters", "hybrid_flex", "executive_wing"]
        if count <= len(pool):
            return pool[:count]
        return (pool * ((count // len(pool)) + 1))[:count]

    def _generate_single(self, idx: int, strategy: str) -> GeneratedLayout:
        bx = self.fp.boundary.min_point.x
        by = self.fp.boundary.min_point.y
        bw = self.fp.boundary.width
        bh = self.fp.boundary.height
        margin = 0.5

        names_map = {
            "perimeter_focused": "Perimeter-First Layout",
            "open_plan_center": "Open-Plan Central Layout",
            "pod_clusters": "Team Pod Clusters",
            "hybrid_flex": "Hybrid Flex Layout",
            "executive_wing": "Executive Wing Layout",
        }
        desc_map = {
            "perimeter_focused": "Services clustered on left and right walls; desks fill the naturally-lit centre strip.",
            "open_plan_center": "A single large open floor for maximum collaboration, with services tucked along the top edge.",
            "pod_clusters": "Headcount split into self-contained team pods, each in its own quadrant with desks and a whiteboard.",
            "hybrid_flex": "60/40 split: assigned desks on one half, bookable hot-desks and collab zones on the other.",
            "executive_wing": "Right wing reserved for leadership — private cabins and board room; open floor occupies the left.",
        }

        if strategy == "pod_clusters":
            zones = self._build_pod_layout(bx, by, bw, bh, margin)
        elif strategy == "executive_wing":
            zones = self._build_exec_wing_layout(bx, by, bw, bh, margin)
        elif strategy == "open_plan_center":
            zones = self._build_open_plan_layout(bx, by, bw, bh, margin)
        elif strategy == "hybrid_flex":
            zones = self._build_hybrid_layout(bx, by, bw, bh, margin)
        else:
            zones = self._build_perimeter_layout(bx, by, bw, bh, margin)

        desk_count = sum(
            sum(1 for f in z.furniture if f.furniture_type in (FurnitureType.DESK, FurnitureType.STANDING_DESK))
            for z in zones
        )
        total_capacity = sum(z.capacity for z in zones)
        mr_count = sum(1 for z in zones if z.zone_type == ZoneType.MEETING_ROOM)
        allocated_area = sum(z.area for z in zones)
        efficiency = min(allocated_area / self.fp.usable_area, 1.0) if self.fp.usable_area > 0 else 0.7
        cost_per_sqm = {"compact": 800, "standard": 1200, "spacious": 1800}.get(self.prefs.density, 1200)

        return GeneratedLayout(
            layout_id=str(uuid.uuid4()),
            name=names_map.get(strategy, f"Layout {idx + 1}"),
            description=desc_map.get(strategy, "Auto-generated office layout."),
            zones=zones,
            total_area=self.fp.total_area,
            usable_area=self.fp.usable_area,
            total_capacity=total_capacity,
            desk_count=desk_count,
            meeting_room_count=mr_count,
            efficiency_score=round(efficiency * 100, 1),
            cost_estimate=round(self.fp.total_area * cost_per_sqm, 2),
            carbon_estimate=round(self.fp.total_area * 45, 2),
            style=self.prefs.design_style,
            floor_plan=self.fp,
        )

    # ------------------------------------------------------------------
    # Strategy-specific layout builders
    # ------------------------------------------------------------------

    def _build_perimeter_layout(self, bx, by, bw, bh, margin) -> list[Zone]:
        """Meeting rooms and services on left/right walls; desks fill the centre."""
        zones, allocated = [], []
        if self.prefs.has_reception:
            z = self._place_reception(bx, by, bw, bh, margin, "perimeter_focused")
            zones.append(z); allocated.append(z.boundary)
        for i in range(self.prefs.meeting_room_count):
            z = self._place_meeting_room(bx, by, bw, bh, margin, allocated, i, "left")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_pantry:
            z = self._place_pantry(bx, by, bw, bh, margin, allocated, "left")
            zones.append(z); allocated.append(z.boundary)
        for i in range(self.prefs.executive_cabin_count):
            z = self._place_exec_cabin(bx, by, bw, bh, margin, allocated, i, "right")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_server_room:
            z = self._place_server_room(bx, by, bw, bh, margin, allocated, "right")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_phone_booths:
            for i in range(self.prefs.phone_booth_count):
                z = self._place_phone_booth(bx, by, bw, bh, margin, allocated, i, "any")
                zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_wellness_room:
            z = self._place_wellness_room(bx, by, bw, bh, margin, allocated, "right")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_collaboration_zones:
            z = self._place_collab_zone(bx, by, bw, bh, margin, allocated, "any")
            zones.append(z); allocated.append(z.boundary)
        zones.append(self._place_work_area(bx, by, bw, bh, margin, allocated, "perimeter_focused"))
        return zones

    def _build_open_plan_layout(self, bx, by, bw, bh, margin) -> list[Zone]:
        """Minimal services along top edge; work area dominates the floor."""
        zones, allocated = [], []
        # Only a couple of meeting rooms along the top edge
        for i in range(min(self.prefs.meeting_room_count, 2)):
            z = self._place_meeting_room(bx, by, bw, bh, margin, allocated, i, "top")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_pantry:
            z = self._place_pantry(bx, by, bw, bh, margin, allocated, "top")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_server_room:
            z = self._place_server_room(bx, by, bw, bh, margin, allocated, "top")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_reception:
            z = self._place_reception(bx, by, bw, bh, margin, "open_plan_center")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_phone_booths:
            for i in range(min(self.prefs.phone_booth_count, 1)):
                z = self._place_phone_booth(bx, by, bw, bh, margin, allocated, i, "any")
                zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_collaboration_zones:
            z = self._place_collab_zone(bx, by, bw, bh, margin, allocated, "any")
            zones.append(z); allocated.append(z.boundary)
        # No exec cabins competing for space — work area gets the floor
        zones.append(self._place_work_area(bx, by, bw, bh, margin, allocated, "open_plan_center"))
        return zones

    def _build_hybrid_layout(self, bx, by, bw, bh, margin) -> list[Zone]:
        """60/40 split: assigned desks on one half, collab/hot-desk on the other."""
        zones, allocated = [], []
        if self.prefs.has_reception:
            z = self._place_reception(bx, by, bw, bh, margin, "hybrid_flex")
            zones.append(z); allocated.append(z.boundary)
        for i in range(self.prefs.meeting_room_count):
            z = self._place_meeting_room(bx, by, bw, bh, margin, allocated, i, "top")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_pantry:
            z = self._place_pantry(bx, by, bw, bh, margin, allocated, "top")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_server_room:
            z = self._place_server_room(bx, by, bw, bh, margin, allocated, "right")
            zones.append(z); allocated.append(z.boundary)
        # Hybrid gets extra phone booths
        booth_count = max(self.prefs.phone_booth_count, 3) if self.prefs.has_phone_booths else 0
        for i in range(booth_count):
            z = self._place_phone_booth(bx, by, bw, bh, margin, allocated, i, "any")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_wellness_room:
            z = self._place_wellness_room(bx, by, bw, bh, margin, allocated, "left")
            zones.append(z); allocated.append(z.boundary)
        # Two collab zones instead of one
        collab_count = 2 if self.prefs.has_collaboration_zones else 0
        for _ in range(collab_count):
            z = self._place_collab_zone(bx, by, bw, bh, margin, allocated, "any")
            zones.append(z); allocated.append(z.boundary)
        zones.append(self._place_work_area(bx, by, bw, bh, margin, allocated, "hybrid_flex"))
        return zones

    def _build_exec_wing_layout(self, bx, by, bw, bh, margin) -> list[Zone]:
        """Right ~35% of floor is the executive wing; open floor occupies the left."""
        zones, allocated = [], []
        # --- Executive wing: right side ---
        for i in range(self.prefs.executive_cabin_count):
            z = self._place_exec_cabin(bx, by, bw, bh, margin, allocated, i, "right")
            zones.append(z); allocated.append(z.boundary)
        # Board room in exec wing
        z = self._place_meeting_room(bx, by, bw, bh, margin, allocated, 0, "right")
        zones.append(z); allocated.append(z.boundary)
        # Exec lounge
        z = self._place_collab_zone(bx, by, bw, bh, margin, allocated, "right")
        zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_server_room:
            z = self._place_server_room(bx, by, bw, bh, margin, allocated, "right")
            zones.append(z); allocated.append(z.boundary)
        # --- Open floor: left/centre ---
        if self.prefs.has_reception:
            z = self._place_reception(bx, by, bw, bh, margin, "executive_wing")
            zones.append(z); allocated.append(z.boundary)
        for i in range(1, self.prefs.meeting_room_count):
            z = self._place_meeting_room(bx, by, bw, bh, margin, allocated, i, "top")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_pantry:
            z = self._place_pantry(bx, by, bw, bh, margin, allocated, "left")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_phone_booths:
            for i in range(self.prefs.phone_booth_count):
                z = self._place_phone_booth(bx, by, bw, bh, margin, allocated, i, "any")
                zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_wellness_room:
            z = self._place_wellness_room(bx, by, bw, bh, margin, allocated, "left")
            zones.append(z); allocated.append(z.boundary)
        zones.append(self._place_work_area(bx, by, bw, bh, margin, allocated, "executive_wing"))
        return zones

    def _build_pod_layout(self, bx, by, bw, bh, margin) -> list[Zone]:
        """Split headcount into N self-contained team pods across four quadrants."""
        zones, allocated = [], []
        # Shared services first
        if self.prefs.has_reception:
            z = self._place_reception(bx, by, bw, bh, margin, "pod_clusters")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_pantry:
            z = self._place_pantry(bx, by, bw, bh, margin, allocated, "top")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_server_room:
            z = self._place_server_room(bx, by, bw, bh, margin, allocated, "right")
            zones.append(z); allocated.append(z.boundary)
        for i in range(self.prefs.meeting_room_count):
            z = self._place_meeting_room(bx, by, bw, bh, margin, allocated, i, "top")
            zones.append(z); allocated.append(z.boundary)
        if self.prefs.has_phone_booths:
            for i in range(self.prefs.phone_booth_count):
                z = self._place_phone_booth(bx, by, bw, bh, margin, allocated, i, "any")
                zones.append(z); allocated.append(z.boundary)
        # Pod clusters: split headcount across quadrants
        pod_count = min(4, max(2, self.prefs.headcount // 12))
        desks_per_pod = max(self.prefs.headcount // pod_count, 4)
        quadrants = [
            (bx,              by,              bw * 0.5, bh * 0.5),  # bottom-left
            (bx + bw * 0.5,  by,              bw * 0.5, bh * 0.5),  # bottom-right
            (bx,              by + bh * 0.5,  bw * 0.5, bh * 0.5),  # top-left
            (bx + bw * 0.5,  by + bh * 0.5,  bw * 0.5, bh * 0.5),  # top-right
        ]
        for pod_idx in range(pod_count):
            qbx, qby, qbw, qbh = quadrants[pod_idx % 4]
            z = self._place_pod_cluster(qbx, qby, qbw, qbh, margin, allocated, pod_idx, desks_per_pod)
            if z:
                zones.append(z); allocated.append(z.boundary)
        return zones

    def _place_pod_cluster(
        self, bx, by, bw, bh, margin, allocated, idx, desk_count
    ) -> Optional[Zone]:
        """A single team pod: a compact desk cluster with a whiteboard."""
        pod_w = min(bw * 0.8, max(desk_count * 1.8, 5.0))
        pod_h = min(bh * 0.8, 6.0)
        rect = self._find_free_rect(bx, by, bw, bh, margin, allocated, pod_w, pod_h, prefer_edge="any")

        furniture: list[FurnitureItem] = []
        placed_boxes: list[BoundingBox] = []
        desk_spacing_x = DESK_SIZE["width"] + 0.4
        desk_spacing_y = DESK_SIZE["depth"] * 2 + 0.8
        cols = max(int(pod_w / desk_spacing_x), 1)
        rows = math.ceil(desk_count / cols)
        placed = 0
        # The pod rect is already clear of other zones, but the plan's own
        # interior walls can still run through it, so each desk is tested.
        for row in range(rows * 2):
            for col in range(cols):
                if placed >= desk_count:
                    break
                dx = rect.min_point.x + 0.3 + col * desk_spacing_x
                dy = rect.min_point.y + 0.5 + row * desk_spacing_y
                if dx + DESK_SIZE["width"] > rect.max_point.x or dy + DESK_SIZE["depth"] > rect.max_point.y:
                    continue
                if not self._spot_is_free(
                    dx, dy - 0.6, DESK_SIZE["width"], DESK_SIZE["depth"] + 0.6,
                    allocated, placed_boxes,
                ):
                    continue
                self._commit(
                    placed_boxes, dx, dy - 0.6,
                    DESK_SIZE["width"], DESK_SIZE["depth"] + 0.6,
                )
                furniture.append(FurnitureItem(
                    furniture_type=FurnitureType.DESK,
                    position=Point3D(x=dx + DESK_SIZE["width"] / 2, y=dy + DESK_SIZE["depth"] / 2, z=0),
                    width=DESK_SIZE["width"], depth=DESK_SIZE["depth"], height=DESK_SIZE["height"],
                    color=self.palette["desk"],
                ))
                furniture.append(FurnitureItem(
                    furniture_type=FurnitureType.CHAIR,
                    position=Point3D(x=dx + DESK_SIZE["width"] / 2, y=dy - 0.3, z=0),
                    width=CHAIR_SIZE["width"], depth=CHAIR_SIZE["depth"], height=CHAIR_SIZE["height"],
                    color=self.palette["chair"],
                ))
                placed += 1
        furniture.append(FurnitureItem(
            furniture_type=FurnitureType.WHITEBOARD,
            position=Point3D(x=rect.center.x, y=rect.max_point.y - 0.1, z=1.0),
            width=1.2, depth=0.05, height=1.0, color="#FAFAFA",
        ))
        furniture.append(FurnitureItem(
            furniture_type=FurnitureType.PLANT,
            position=Point3D(x=rect.min_point.x + 0.4, y=rect.max_point.y - 0.4, z=0),
            width=0.4, depth=0.4, height=1.0, color="#4CAF50",
        ))
        team_names = ["Engineering", "Design", "Product", "Sales", "Marketing", "Operations"]
        return Zone(
            zone_type=ZoneType.WORK_AREA,
            name=f"{team_names[idx % len(team_names)]} Pod",
            boundary=rect,
            area=round(rect.area, 2),
            furniture=furniture,
            capacity=placed,
            color=ZONE_COLORS[ZoneType.WORK_AREA],
        )

    def _find_free_rect(
        self, bx: float, by: float, bw: float, bh: float,
        margin: float, allocated: list[BoundingBox],
        req_w: float, req_h: float,
        prefer_edge: str = "any",
    ) -> BoundingBox:
        """Find a non-overlapping rectangle within the floor boundary."""
        # Clamp request to fit within boundary at all
        req_w = min(req_w, bw - 2 * margin)
        req_h = min(req_h, bh - 2 * margin)

        max_x = bx + bw - req_w - margin
        max_y = by + bh - req_h - margin
        min_x = bx + margin
        min_y = by + margin

        # Try preferred edge first, then fall back to random anywhere
        edge_orders = [prefer_edge] + (["any"] * 400 if prefer_edge != "any" else [])

        for attempt in range(400):
            edge = prefer_edge if attempt < 50 else "any"

            if edge == "top":
                x = min_x + self._rng.random() * max(max_x - min_x, 0)
                y = max_y
            elif edge == "bottom":
                x = min_x + self._rng.random() * max(max_x - min_x, 0)
                y = min_y
            elif edge == "left":
                x = min_x
                y = min_y + self._rng.random() * max(max_y - min_y, 0)
            elif edge == "right":
                x = max_x
                y = min_y + self._rng.random() * max(max_y - min_y, 0)
            else:
                x = min_x + self._rng.random() * max(max_x - min_x, 0)
                y = min_y + self._rng.random() * max(max_y - min_y, 0)

            # Clamp to ensure we never exceed boundary
            x = max(min_x, min(x, max_x))
            y = max(min_y, min(y, max_y))

            candidate = BoundingBox(
                min_point=Point2D(x=round(x, 2), y=round(y, 2)),
                max_point=Point2D(x=round(x + req_w, 2), y=round(y + req_h, 2)),
            )
            if not self._blocked(candidate, allocated):
                return candidate

        # Fallback: scan a grid to find any free spot. Two passes — the first
        # respects interior walls, the second ignores them. A zone clipping a
        # wall is bad, but a zone landing on top of another zone is worse, so
        # wall avoidance is the constraint we relax first on a tight plan.
        steps = 14
        for respect_walls in (True, False):
            for row in range(steps):
                for col in range(steps):
                    x = min_x + col * (max_x - min_x) / max(steps - 1, 1)
                    y = min_y + row * (max_y - min_y) / max(steps - 1, 1)
                    x = max(min_x, min(x, max_x))
                    y = max(min_y, min(y, max_y))
                    candidate = BoundingBox(
                        min_point=Point2D(x=round(x, 2), y=round(y, 2)),
                        max_point=Point2D(x=round(x + req_w, 2), y=round(y + req_h, 2)),
                    )
                    blocked = (
                        self._blocked(candidate, allocated)
                        if respect_walls
                        else self._overlaps_any(candidate, allocated)
                    )
                    if not blocked:
                        return candidate

        # Last resort: place at origin (will overlap, but at least stays in bounds)
        return BoundingBox(
            min_point=Point2D(x=min_x, y=min_y),
            max_point=Point2D(x=min_x + req_w, y=min_y + req_h),
        )

    def _anchored_rect(
        self, anchor: Point2D, req_w: float, req_h: float,
        bx, by, bw, bh, margin,
        allocated: list[BoundingBox], prefer_edge: str,
    ) -> BoundingBox:
        """
        Place a zone on an MEP fixture, but not on top of something else.

        The pantry wants to sit on plumbing and the server room on an
        electrical panel. Both used to be positioned from the fixture alone,
        consulting neither the already-allocated zones nor the walls — so they
        happily landed on top of a neighbouring room.

        We try the fixture first, then nudge along each axis to keep the zone
        near its service, and only fall back to generic placement if the whole
        neighbourhood is taken.
        """
        base = self._clamp_rect(
            BoundingBox(
                min_point=Point2D(x=anchor.x - req_w / 2, y=anchor.y - req_h / 2),
                max_point=Point2D(x=anchor.x + req_w / 2, y=anchor.y + req_h / 2),
            ),
            bx, by, bw, bh, margin,
        )
        if not self._blocked(base, allocated):
            return base

        # Spiral outwards from the fixture in half-zone steps before giving up.
        step_w, step_h = max(req_w * 0.5, 0.5), max(req_h * 0.5, 0.5)
        for ring in range(1, 7):
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)):
                shifted = self._clamp_rect(
                    BoundingBox(
                        min_point=Point2D(
                            x=base.min_point.x + dx * step_w * ring,
                            y=base.min_point.y + dy * step_h * ring,
                        ),
                        max_point=Point2D(
                            x=base.max_point.x + dx * step_w * ring,
                            y=base.max_point.y + dy * step_h * ring,
                        ),
                    ),
                    bx, by, bw, bh, margin,
                )
                if not self._blocked(shifted, allocated):
                    return shifted

        return self._find_free_rect(
            bx, by, bw, bh, margin, allocated, req_w, req_h, prefer_edge=prefer_edge
        )

    @staticmethod
    def _clamp_rect(rect: BoundingBox, bx, by, bw, bh, margin) -> BoundingBox:
        """
        Keep a zone inside the floor plate, preserving its size.

        Zones anchored to an MEP fixture (pantry to plumbing, server room to an
        electrical panel) were built directly around that point. A fixture near
        the edge of the plan therefore produced a rectangle hanging off the
        floor, and the furniture inside it landed at negative coordinates —
        visibly floating outside the building in the 3D view.
        """
        lo_x, hi_x = bx + margin, bx + bw - margin
        lo_y, hi_y = by + margin, by + bh - margin

        w = min(rect.width, max(hi_x - lo_x, 0.1))
        h = min(rect.height, max(hi_y - lo_y, 0.1))

        x0 = min(max(rect.min_point.x, lo_x), max(hi_x - w, lo_x))
        y0 = min(max(rect.min_point.y, lo_y), max(hi_y - h, lo_y))

        return BoundingBox(
            min_point=Point2D(x=x0, y=y0),
            max_point=Point2D(x=x0 + w, y=y0 + h),
        )

    @staticmethod
    def _overlaps(a: BoundingBox, b: BoundingBox) -> bool:
        return not (
            a.max_point.x <= b.min_point.x
            or a.min_point.x >= b.max_point.x
            or a.max_point.y <= b.min_point.y
            or a.min_point.y >= b.max_point.y
        )

    def _overlaps_any(self, candidate: BoundingBox, allocated: list[BoundingBox]) -> bool:
        return any(self._overlaps(candidate, a) for a in allocated)

    def _place_reception(self, bx, by, bw, bh, margin, strategy) -> Zone:
        rw = min(bw * 0.25, 8)
        rh = min(bh * 0.2, 5)
        # Position entry based on strategy
        if strategy in ("open_plan_center", "hybrid_flex"):
            # Bottom centre — main entry flows into open floor
            rx = bx + bw / 2 - rw / 2
            ry = by + margin
        elif strategy == "executive_wing":
            # Left wall entry for the open-floor side
            rx = bx + margin
            ry = by + bh / 2 - rh / 2
        else:
            # Default: bottom-left corner
            rx = bx + margin
            ry = by + margin
        rx = max(bx + margin, min(rx, bx + bw - rw - margin))
        ry = max(by + margin, min(ry, by + bh - rh - margin))
        rect = BoundingBox(
            min_point=Point2D(x=round(rx, 2), y=round(ry, 2)),
            max_point=Point2D(x=round(rx + rw, 2), y=round(ry + rh, 2)),
        )
        furniture = [
            FurnitureItem(
                furniture_type=FurnitureType.RECEPTION_DESK,
                position=Point3D(x=rect.center.x, y=rect.center.y, z=0),
                width=2.0, depth=0.8, height=1.1,
                color=self.palette["desk"],
            ),
            FurnitureItem(
                furniture_type=FurnitureType.SOFA,
                position=Point3D(x=rect.center.x + 2, y=rect.center.y - 1, z=0),
                width=1.8, depth=0.8, height=0.85,
                color=self.palette["accent"],
            ),
            FurnitureItem(
                furniture_type=FurnitureType.PLANT,
                position=Point3D(x=rect.min_point.x + 0.5, y=rect.min_point.y + 0.5, z=0),
                width=0.5, depth=0.5, height=1.2,
                color="#4CAF50",
            ),
        ]
        return Zone(
            zone_type=ZoneType.RECEPTION,
            name="Reception",
            boundary=rect,
            area=round(rect.area, 2),
            furniture=furniture,
            capacity=2,
            color=ZONE_COLORS[ZoneType.RECEPTION],
        )

    def _place_meeting_room(self, bx, by, bw, bh, margin, allocated, idx, strategy) -> Zone:
        is_large = idx == 0
        mw = 5.0 if is_large else 3.5
        mh = 4.0 if is_large else 3.0
        # Use strategy as explicit edge hint if it's a direction; otherwise rotate
        if strategy in ("top", "bottom", "left", "right", "any"):
            edge = strategy
        else:
            edge = ["right", "top", "left"][idx % 3]
        rect = self._find_free_rect(bx, by, bw, bh, margin, allocated, mw, mh, prefer_edge=edge)

        table_spec = CONF_TABLE_LARGE if is_large else CONF_TABLE_SMALL
        seat_count = 10 if is_large else 6
        furniture = [
            FurnitureItem(
                furniture_type=FurnitureType.CONFERENCE_TABLE,
                position=Point3D(x=rect.center.x, y=rect.center.y, z=0),
                width=table_spec["width"], depth=table_spec["depth"], height=table_spec["height"],
                color=self.palette["desk"],
            ),
            FurnitureItem(
                furniture_type=FurnitureType.TV_SCREEN,
                position=Point3D(x=rect.center.x, y=rect.max_point.y - 0.1, z=1.2),
                width=1.2, depth=0.05, height=0.7,
                color="#212121",
            ),
            FurnitureItem(
                furniture_type=FurnitureType.WHITEBOARD,
                position=Point3D(x=rect.min_point.x + 0.1, y=rect.center.y, z=1.0),
                width=0.05, depth=1.5, height=1.2,
                color="#FAFAFA",
            ),
        ]
        for s in range(seat_count):
            angle = (2 * math.pi * s) / seat_count
            cx = rect.center.x + (table_spec["width"] / 2 + 0.3) * math.cos(angle)
            cy = rect.center.y + (table_spec["depth"] / 2 + 0.3) * math.sin(angle)
            furniture.append(FurnitureItem(
                furniture_type=FurnitureType.CHAIR,
                position=Point3D(x=cx, y=cy, z=0),
                rotation=math.degrees(angle) + 180,
                width=CHAIR_SIZE["width"], depth=CHAIR_SIZE["depth"], height=CHAIR_SIZE["height"],
                color=self.palette["chair"],
            ))

        label = "Board Room" if is_large else f"Meeting Room {idx + 1}"
        return Zone(
            zone_type=ZoneType.MEETING_ROOM,
            name=label,
            boundary=rect,
            area=round(rect.area, 2),
            furniture=furniture,
            capacity=seat_count,
            color=ZONE_COLORS[ZoneType.MEETING_ROOM],
        )

    def _place_pantry(self, bx, by, bw, bh, margin, allocated, strategy) -> Zone:
        pw = min(bw * 0.18, 6)
        ph = min(bh * 0.2, 5)
        prefer = "left" if strategy in ("perimeter_focused", "executive_wing") else "top"

        if self.fp.mep.plumbing_points:
            rect = self._anchored_rect(
                self.fp.mep.plumbing_points[0], pw, ph,
                bx, by, bw, bh, margin, allocated, prefer,
            )
        else:
            rect = self._find_free_rect(bx, by, bw, bh, margin, allocated, pw, ph, prefer_edge=prefer)

        furniture = [
            FurnitureItem(
                furniture_type=FurnitureType.KITCHEN_COUNTER,
                position=Point3D(x=rect.min_point.x + 0.4, y=rect.center.y, z=0),
                width=0.6, depth=2.5, height=0.9,
                color="#795548",
            ),
            FurnitureItem(
                furniture_type=FurnitureType.REFRIGERATOR,
                position=Point3D(x=rect.min_point.x + 0.4, y=rect.max_point.y - 0.5, z=0),
                width=0.7, depth=0.7, height=1.8,
                color="#B0BEC5",
            ),
            FurnitureItem(
                furniture_type=FurnitureType.COFFEE_MACHINE,
                position=Point3D(x=rect.min_point.x + 0.3, y=rect.min_point.y + 0.4, z=0.9),
                width=0.4, depth=0.35, height=0.45,
                color="#3E2723",
            ),
            FurnitureItem(
                furniture_type=FurnitureType.DINING_TABLE,
                position=Point3D(x=rect.center.x + 0.5, y=rect.center.y, z=0),
                width=1.6, depth=0.8, height=0.75,
                color=self.palette["desk"],
            ),
        ]
        for ci in range(4):
            furniture.append(FurnitureItem(
                furniture_type=FurnitureType.CHAIR,
                position=Point3D(
                    x=rect.center.x + 0.5 + (0.6 if ci % 2 == 0 else -0.6),
                    y=rect.center.y + (0.7 if ci < 2 else -0.7),
                    z=0,
                ),
                width=0.45, depth=0.45, height=0.85,
                color=self.palette["chair"],
            ))

        return Zone(
            zone_type=ZoneType.PANTRY,
            name="Pantry / Cafeteria",
            boundary=rect,
            area=round(rect.area, 2),
            furniture=furniture,
            capacity=8,
            color=ZONE_COLORS[ZoneType.PANTRY],
        )

    def _place_exec_cabin(self, bx, by, bw, bh, margin, allocated, idx, strategy) -> Zone:
        ew = 4.0
        eh = 3.0
        prefer = "right" if strategy == "executive_wing" else "top"
        rect = self._find_free_rect(bx, by, bw, bh, margin, allocated, ew, eh, prefer_edge=prefer)

        furniture = [
            FurnitureItem(
                furniture_type=FurnitureType.DESK,
                position=Point3D(x=rect.center.x, y=rect.center.y + 0.3, z=0),
                width=1.8, depth=0.8, height=0.75,
                color=self.palette["desk"],
            ),
            FurnitureItem(
                furniture_type=FurnitureType.CHAIR,
                position=Point3D(x=rect.center.x, y=rect.center.y - 0.3, z=0),
                width=0.6, depth=0.6, height=1.2,
                color=self.palette["accent"],
            ),
            FurnitureItem(
                furniture_type=FurnitureType.BOOKSHELF,
                position=Point3D(x=rect.max_point.x - 0.3, y=rect.center.y, z=0),
                width=0.35, depth=1.5, height=1.8,
                color="#5D4037",
            ),
            FurnitureItem(
                furniture_type=FurnitureType.PLANT,
                position=Point3D(x=rect.min_point.x + 0.4, y=rect.min_point.y + 0.4, z=0),
                width=0.4, depth=0.4, height=1.0,
                color="#388E3C",
            ),
        ]

        return Zone(
            zone_type=ZoneType.EXECUTIVE_CABIN,
            name=f"Executive Cabin {idx + 1}",
            boundary=rect,
            area=round(rect.area, 2),
            furniture=furniture,
            capacity=1,
            color=ZONE_COLORS[ZoneType.EXECUTIVE_CABIN],
        )

    def _place_server_room(self, bx, by, bw, bh, margin, allocated, strategy) -> Zone:
        sw, sh = 3.0, 3.0
        prefer = "right"
        if self.fp.mep.electrical_panels:
            rect = self._anchored_rect(
                self.fp.mep.electrical_panels[0], sw, sh,
                bx, by, bw, bh, margin, allocated, prefer,
            )
        else:
            rect = self._find_free_rect(bx, by, bw, bh, margin, allocated, sw, sh, prefer_edge=prefer)

        furniture = [
            FurnitureItem(
                furniture_type=FurnitureType.FILING_CABINET,
                position=Point3D(x=rect.center.x - 0.5, y=rect.center.y, z=0),
                width=0.6, depth=0.6, height=2.0,
                color="#455A64",
            ),
            FurnitureItem(
                furniture_type=FurnitureType.FILING_CABINET,
                position=Point3D(x=rect.center.x + 0.5, y=rect.center.y, z=0),
                width=0.6, depth=0.6, height=2.0,
                color="#455A64",
            ),
        ]

        return Zone(
            zone_type=ZoneType.SERVER_ROOM,
            name="Server / IT Room",
            boundary=rect,
            area=round(rect.area, 2),
            furniture=furniture,
            capacity=0,
            color=ZONE_COLORS[ZoneType.SERVER_ROOM],
        )

    def _place_phone_booth(self, bx, by, bw, bh, margin, allocated, idx, strategy) -> Zone:
        pw, ph = 1.5, 1.8
        rect = self._find_free_rect(bx, by, bw, bh, margin, allocated, pw, ph, prefer_edge="any")
        furniture = [
            FurnitureItem(
                furniture_type=FurnitureType.PHONE_BOOTH_POD,
                position=Point3D(x=rect.center.x, y=rect.center.y, z=0),
                width=1.2, depth=1.2, height=2.2,
                color=self.palette["accent"],
            ),
        ]
        return Zone(
            zone_type=ZoneType.PHONE_BOOTH,
            name=f"Phone Booth {idx + 1}",
            boundary=rect,
            area=round(rect.area, 2),
            furniture=furniture,
            capacity=1,
            color=ZONE_COLORS[ZoneType.PHONE_BOOTH],
        )

    def _place_wellness_room(self, bx, by, bw, bh, margin, allocated, strategy) -> Zone:
        ww, wh = 3.0, 3.0
        rect = self._find_free_rect(bx, by, bw, bh, margin, allocated, ww, wh, prefer_edge="left")
        furniture = [
            FurnitureItem(
                furniture_type=FurnitureType.SOFA,
                position=Point3D(x=rect.center.x, y=rect.center.y, z=0),
                width=1.8, depth=0.8, height=0.8,
                color=self.palette["accent"],
            ),
            FurnitureItem(
                furniture_type=FurnitureType.PLANT,
                position=Point3D(x=rect.min_point.x + 0.4, y=rect.max_point.y - 0.4, z=0),
                width=0.5, depth=0.5, height=1.0,
                color="#388E3C",
            ),
        ]
        return Zone(
            zone_type=ZoneType.WELLNESS_ROOM,
            name="Wellness Room",
            boundary=rect,
            area=round(rect.area, 2),
            furniture=furniture,
            capacity=2,
            color=ZONE_COLORS[ZoneType.WELLNESS_ROOM],
        )

    def _place_collab_zone(self, bx, by, bw, bh, margin, allocated, strategy) -> Zone:
        cw = min(bw * 0.2, 6)
        ch = min(bh * 0.2, 5)
        rect = self._find_free_rect(bx, by, bw, bh, margin, allocated, cw, ch, prefer_edge="any")
        furniture = [
            FurnitureItem(
                furniture_type=FurnitureType.SOFA,
                position=Point3D(x=rect.center.x - 0.8, y=rect.center.y, z=0),
                width=1.6, depth=0.8, height=0.8,
                color=self.palette["accent"],
            ),
            FurnitureItem(
                furniture_type=FurnitureType.BEAN_BAG,
                position=Point3D(x=rect.center.x + 1, y=rect.center.y - 0.5, z=0),
                width=0.8, depth=0.8, height=0.6,
                color=self.palette["accent"],
            ),
            FurnitureItem(
                furniture_type=FurnitureType.WHITEBOARD,
                position=Point3D(x=rect.max_point.x - 0.1, y=rect.center.y, z=0.8),
                width=0.05, depth=1.8, height=1.2,
                color="#FAFAFA",
            ),
            FurnitureItem(
                furniture_type=FurnitureType.PLANT,
                position=Point3D(x=rect.min_point.x + 0.5, y=rect.min_point.y + 0.5, z=0),
                width=0.5, depth=0.5, height=1.2,
                color="#4CAF50",
            ),
        ]
        return Zone(
            zone_type=ZoneType.COLLABORATION_ZONE,
            name="Collaboration Zone",
            boundary=rect,
            area=round(rect.area, 2),
            furniture=furniture,
            capacity=6,
            color=ZONE_COLORS[ZoneType.COLLABORATION_ZONE],
        )

    def _place_work_area(self, bx, by, bw, bh, margin, allocated, strategy) -> Zone:
        """Fill remaining space with the open work area and desks."""
        min_x = bx + margin
        min_y = by + margin
        max_x = bx + bw - margin
        max_y = by + bh - margin

        # The work area spans the whole plate and desks are filtered per-cell
        # against rooms and walls by _spot_is_free.
        #
        # This used to shrink the region by pushing its edges away from every
        # allocated zone, which is a poor approximation of "the space that is
        # left": rooms in the middle of the plate collapsed the rectangle to
        # nothing, so it reset to the full plate anyway and desks were placed
        # straight through rooms. Where it did shrink, it discarded large
        # usable areas and starved the desk count (50 requested, 32 placed).
        # Per-cell occupancy testing is both more accurate and simpler.

        sqm_pp = _sq_m_per_person(self.prefs.density)
        target_desks = self.prefs.headcount
        open_desks = int(target_desks * self.prefs.open_desk_ratio)
        standing_desks = target_desks - open_desks

        zone_w = max_x - min_x
        zone_h = max_y - min_y
        zone_x = min_x
        zone_y = min_y

        rect = BoundingBox(
            min_point=Point2D(x=round(zone_x, 2), y=round(zone_y, 2)),
            max_point=Point2D(x=round(zone_x + zone_w, 2), y=round(zone_y + zone_h, 2)),
        )

        furniture: list[FurnitureItem] = []
        # Footprints committed in this zone, so each pass routes around the
        # previous ones instead of laying an independent overlapping grid.
        placed_boxes: list[BoundingBox] = []

        desk_spacing_x = DESK_SIZE["width"] + 0.4
        desk_spacing_y = DESK_SIZE["depth"] * 2 + 1.0
        cols = max(int(zone_w / desk_spacing_x), 1)
        rows_needed = math.ceil(open_desks / cols)

        # Scan beyond the nominal row count: cells that collide with a room or
        # wall are skipped, so extra rows are needed to still reach the desk
        # target. Capped by what actually fits in the rect.
        max_rows = max(int((zone_h - 0.5) / desk_spacing_y), 1)
        placed = 0
        for row in range(min(max(rows_needed * 3, rows_needed), max_rows)):
            for col in range(cols):
                if placed >= open_desks:
                    break
                dx = rect.min_point.x + 0.3 + col * desk_spacing_x
                dy = rect.min_point.y + 0.5 + row * desk_spacing_y
                if dx + DESK_SIZE["width"] > rect.max_point.x or dy + DESK_SIZE["depth"] > rect.max_point.y:
                    continue
                # Desk plus the chair tucked in behind it.
                if not self._spot_is_free(
                    dx, dy - 0.6, DESK_SIZE["width"], DESK_SIZE["depth"] + 0.6,
                    allocated, placed_boxes,
                ):
                    continue
                self._commit(
                    placed_boxes, dx, dy - 0.6,
                    DESK_SIZE["width"], DESK_SIZE["depth"] + 0.6,
                )
                furniture.append(FurnitureItem(
                    furniture_type=FurnitureType.DESK,
                    position=Point3D(x=dx + DESK_SIZE["width"] / 2, y=dy + DESK_SIZE["depth"] / 2, z=0),
                    width=DESK_SIZE["width"], depth=DESK_SIZE["depth"], height=DESK_SIZE["height"],
                    color=self.palette["desk"],
                ))
                furniture.append(FurnitureItem(
                    furniture_type=FurnitureType.CHAIR,
                    position=Point3D(x=dx + DESK_SIZE["width"] / 2, y=dy - 0.3, z=0),
                    width=CHAIR_SIZE["width"], depth=CHAIR_SIZE["depth"], height=CHAIR_SIZE["height"],
                    color=self.palette["chair"],
                ))
                placed += 1

        standing_placed = 0
        # Start the standing-desk band below everything already placed, not at
        # a position derived from the *nominal* row count. Open desks skip
        # cells around rooms and walls, so the two grids used to interleave —
        # a row of standing desks half a metre from a row of sitting desks,
        # with stragglers scattered into leftover gaps. Banding them reads as
        # a deliberate layout instead of a strewn floor.
        occupied_to = max(
            (b.max_point.y for b in placed_boxes),
            default=rect.min_point.y + 0.5,
        )
        standing_start_y = occupied_to + 1.0

        # Standing desks go in pods of four (2 x 2) rather than one continuous
        # row.
        #
        # Columns used to be derived from the full zone width, so on a 39 m
        # plate fifteen desks fitted in a single eighteen-wide row: one long
        # line of desks pinned against a wall, spanning the whole floor. Pods
        # with circulation between them are how open-plan floors are actually
        # laid out, and they leave the middle of the plate legible.
        sw = STANDING_DESK_SIZE["width"]
        sd = STANDING_DESK_SIZE["depth"]
        POD_COLS, POD_ROWS = 2, 2
        INNER_GAP = 0.4        # between desks inside a pod
        AISLE_X, AISLE_Y = 2.0, 1.8   # circulation between pods

        pod_w = POD_COLS * sw + (POD_COLS - 1) * INNER_GAP
        pod_d = POD_ROWS * sd + (POD_ROWS - 1) * INNER_GAP
        pitch_x = pod_w + AISLE_X
        pitch_y = pod_d + AISLE_Y

        pods_across = max(int((zone_w - 0.6) / pitch_x), 1)
        pods_down = max(int((rect.max_point.y - standing_start_y) / pitch_y), 1)

        for pod_row in range(pods_down):
            for pod_col in range(pods_across):
                if standing_placed >= standing_desks:
                    break
                pod_x = rect.min_point.x + 0.3 + pod_col * pitch_x
                pod_y = standing_start_y + pod_row * pitch_y

                # Keep a pod whole: if it will not fit intact, skip it rather
                # than leaving one or two desks stranded on their own.
                if (
                    pod_x + pod_w > rect.max_point.x
                    or pod_y + pod_d > rect.max_point.y
                    or not self._spot_is_free(
                        pod_x, pod_y, pod_w, pod_d, allocated, placed_boxes
                    )
                ):
                    continue

                for r in range(POD_ROWS):
                    for c in range(POD_COLS):
                        if standing_placed >= standing_desks:
                            break
                        dx = pod_x + c * (sw + INNER_GAP)
                        dy = pod_y + r * (sd + INNER_GAP)
                        self._commit(placed_boxes, dx, dy, sw, sd)
                        furniture.append(FurnitureItem(
                            furniture_type=FurnitureType.STANDING_DESK,
                            position=Point3D(x=dx + sw / 2, y=dy + sd / 2, z=0),
                            width=sw, depth=sd, height=STANDING_DESK_SIZE["height"],
                            color=self.palette["desk"],
                        ))
                        standing_placed += 1

        for pi in range(min(4, int(zone_w / 3))):
            px = rect.min_point.x + (pi + 1) * (zone_w / 5)
            py = rect.max_point.y - 0.4
            if not self._spot_is_free(px - 0.2, py - 0.2, 0.4, 0.4, allocated, placed_boxes):
                continue
            self._commit(placed_boxes, px - 0.2, py - 0.2, 0.4, 0.4)
            furniture.append(FurnitureItem(
                furniture_type=FurnitureType.PLANT,
                position=Point3D(x=px, y=py, z=0),
                width=0.4, depth=0.4, height=1.0,
                color="#4CAF50",
            ))

        return Zone(
            zone_type=ZoneType.WORK_AREA,
            name="Open Work Area",
            boundary=rect,
            area=round(rect.area, 2),
            furniture=furniture,
            capacity=placed + standing_placed,
            color=ZONE_COLORS[ZoneType.WORK_AREA],
        )
