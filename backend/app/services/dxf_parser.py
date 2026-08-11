"""DXF file parser — extracts architectural elements from AutoCAD DXF files."""

from __future__ import annotations

import math
import os
import tempfile

import ezdxf
from ezdxf import recover
from ezdxf.entities import DXFGraphic

from app.models.schemas import (
    BoundingBox,
    Column,
    Door,
    FloorPlan,
    MEPAnalysis,
    MEPElement,
    Point2D,
    Wall,
    Window,
)

WALL_LAYERS = {
    "wall", "walls", "a-wall", "a-walls", "arch-wall",
    "a_wall", "s_wall", "structure", "structural",
    # Revit/BIM exports routinely call interior walls "partition" and never
    # use the word "wall" at all (e.g. "20 01 Partition - OPAC Segment").
    "partition", "drywall", "gypsum wall", "blockwork", "masonry",
}
DOOR_LAYERS = {
    "door", "doors", "a-door", "a-doors", "arch-door", "a_door",
}
WINDOW_LAYERS = {
    "window", "windows", "a-window", "a-windows", "a_window", "glazing",
    # Curtain wall / glazed partitions are commonly just "Glass".
    "glass", "curtain wall", "curtainwall",
}
COLUMN_LAYERS = {
    "column", "columns", "a-column", "s-column", "pillar", "s_column",
}
MEP_MECHANICAL_LAYERS = {
    "hvac", "mechanical", "m-hvac", "m_hvac", "duct", "m-duct",
    "aircon", "ventilation", "airterminal", "air terminal", "diffuser",
}
MEP_ELECTRICAL_LAYERS = {
    "electrical", "e-power", "e_power", "e-light", "e_light",
    "lighting", "power", "data", "e-data", "socket", "raceway",
    "junction box", "db-", "distribution board",
}
MEP_PLUMBING_LAYERS = {
    "plumbing", "p-sanitary", "p_sanitary", "p-water",
    "p_water", "drainage", "water", "sanitary",
}
MEP_FIRE_LAYERS = {
    "fire", "fire-exit", "fire_exit", "sprinkler", "f-sprinkler",
    "fire-protection", "f_prot", "smoke detector",
}

# Layers that are annotation/reference rather than building fabric. These are
# excluded from the boundary computation because title blocks, legends and
# north arrows are frequently parked kilometres from the actual plan.
NON_GEOMETRY_LAYERS = {
    "legend", "legends", "title", "titleblock", "title block",
    "north", "scale bar", "revision", "notes", "annotation",
    "dimension", "dims", "text", "grid line", "defpoints",
    "area summary", "project name", "drawing", "sheet", "logo",
}

# $INSUNITS -> metres. AutoCAD stores drawing units in the header; ignoring it
# is a silent 1000x error on any millimetre file, which is most of the world.
INSUNITS_TO_METRES = {
    1: 0.0254,      # inches
    2: 0.3048,      # feet
    3: 1609.344,    # miles
    4: 0.001,       # millimetres
    5: 0.01,        # centimetres
    6: 1.0,         # metres
    7: 1000.0,      # kilometres
    8: 2.54e-8,     # microinches
    9: 2.54e-5,     # mils
    10: 0.9144,     # yards
    14: 0.1,        # decimetres
    15: 10.0,       # decametres
    16: 100.0,      # hectometres
}

# An office floor plate is realistically 5 m to 500 m across. If a drawing
# reports unitless (INSUNITS=0) we fall back to guessing from raw extent.
_PLAUSIBLE_PLAN_EXTENT_M = (5.0, 500.0)


def _layer_matches(layer_name: str, keywords: set[str]) -> bool:
    normalized = layer_name.lower().strip()
    return any(kw in normalized for kw in keywords)


def _entity_points(entity: DXFGraphic) -> list[tuple[float, float]]:
    """Extract 2-D coordinate pairs from common DXF entity types."""
    dxftype = entity.dxftype()
    pts: list[tuple[float, float]] = []

    if dxftype == "LINE":
        pts.append((entity.dxf.start.x, entity.dxf.start.y))
        pts.append((entity.dxf.end.x, entity.dxf.end.y))
    elif dxftype in ("LWPOLYLINE", "POLYLINE"):
        try:
            for x, y, *_ in entity.get_points(format="xy"):
                pts.append((x, y))
        except Exception:
            pass
    elif dxftype == "CIRCLE":
        cx, cy = entity.dxf.center.x, entity.dxf.center.y
        pts.append((cx, cy))
    elif dxftype == "ARC":
        cx, cy = entity.dxf.center.x, entity.dxf.center.y
        pts.append((cx, cy))
    elif dxftype == "INSERT":
        ix, iy = entity.dxf.insert.x, entity.dxf.insert.y
        pts.append((ix, iy))
    elif dxftype in ("SPLINE",):
        try:
            for pt in entity.control_points:
                pts.append((pt[0], pt[1]))
        except Exception:
            pass

    return pts


def _distance(p1: tuple[float, float], p2: tuple[float, float]) -> float:
    return math.hypot(p2[0] - p1[0], p2[1] - p1[1])


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = int(pct / 100.0 * (len(sorted_vals) - 1))
    return sorted_vals[max(0, min(idx, len(sorted_vals) - 1))]


def _robust_range(values: list[float], margin: float = 0.5) -> tuple[float, float]:
    """
    Min/max with outlier rejection.

    Real CAD files contain stray entities far outside the building — a legend
    parked 2 km to the left will otherwise stretch the bounding box 25x and
    make every downstream area calculation meaningless.

    We take the 0.5-99.5 percentile band as the "core" of the drawing, then
    widen it by `margin` x its own span and keep every value that survives.
    That preserves legitimate geometry sitting just outside the core while
    discarding the far-flung strays.
    """
    if not values:
        return 0.0, 0.0
    ordered = sorted(values)
    if len(ordered) < 20:
        return ordered[0], ordered[-1]

    lo = _percentile(ordered, 0.5)
    hi = _percentile(ordered, 99.5)
    span = hi - lo
    if span <= 0:
        return ordered[0], ordered[-1]

    accept_lo = lo - span * margin
    accept_hi = hi + span * margin
    kept = [v for v in ordered if accept_lo <= v <= accept_hi]
    if not kept:
        return lo, hi
    return kept[0], kept[-1]


def _angle(p1: tuple[float, float], p2: tuple[float, float]) -> float:
    return math.degrees(math.atan2(p2[1] - p1[1], p2[0] - p1[0]))


def _read_dxf(raw_bytes: bytes) -> ezdxf.document.Drawing:
    """Read a DXF document from raw bytes (ASCII or binary)."""
    with tempfile.NamedTemporaryFile(suffix=".dxf", delete=False) as tmp:
        tmp.write(raw_bytes)
        tmp_path = tmp.name
    try:
        try:
            return ezdxf.readfile(tmp_path)
        except (ezdxf.DXFStructureError, IOError, UnicodeError):
            doc, _auditor = recover.readfile(tmp_path)
            return doc
    finally:
        os.unlink(tmp_path)


class DXFParser:
    """Parses a DXF file and extracts architectural + MEP elements."""

    def __init__(self, raw_bytes: bytes):
        self._doc = _read_dxf(raw_bytes)
        self._msp = self._doc.modelspace()
        self._all_points: list[tuple[float, float]] = []
        self._walls: list[Wall] = []
        self._doors: list[Door] = []
        self._windows: list[Window] = []
        self._columns: list[Column] = []
        self._mep_elements: list[MEPElement] = []
        self._duct_routes: list[list[Point2D]] = []
        self._scale = self._determine_scale()

    def _determine_scale(self) -> float:
        """
        Metres per drawing unit.

        Prefers the $INSUNITS header. When that is absent or unitless (0) we
        infer from the drawing's own extent, since a plan measuring 84,100
        units across is millimetres and one measuring 84 is metres.
        """
        try:
            insunits = int(self._doc.header.get("$INSUNITS", 0) or 0)
        except (ValueError, TypeError):
            insunits = 0

        if insunits in INSUNITS_TO_METRES:
            return INSUNITS_TO_METRES[insunits]

        # Unitless: guess from raw extent against a plausible plan size.
        raw_pts: list[tuple[float, float]] = []
        for entity in self._msp:
            raw_pts.extend(_entity_points(entity))
            if len(raw_pts) > 5000:
                break
        if not raw_pts:
            return 1.0

        lo_x, hi_x = _robust_range([p[0] for p in raw_pts])
        lo_y, hi_y = _robust_range([p[1] for p in raw_pts])
        extent = max(hi_x - lo_x, hi_y - lo_y)
        if extent <= 0:
            return 1.0

        min_m, max_m = _PLAUSIBLE_PLAN_EXTENT_M
        for candidate in (1.0, 0.001, 0.01, 0.3048, 0.0254):
            if min_m <= extent * candidate <= max_m:
                return candidate
        return 1.0

    def _points(self, entity: DXFGraphic) -> list[tuple[float, float]]:
        """Entity coordinates converted to metres."""
        s = self._scale
        if s == 1.0:
            return _entity_points(entity)
        return [(x * s, y * s) for x, y in _entity_points(entity)]

    def parse(self) -> FloorPlan:
        self._classify_entities()
        boundary = self._compute_boundary()
        self._mark_exterior_walls(boundary)
        total_area = boundary.width * boundary.height
        column_area = sum(c.width * c.depth for c in self._columns)
        wall_area = sum(
            _distance(
                (w.start.x, w.start.y), (w.end.x, w.end.y)
            ) * w.thickness
            for w in self._walls
        )
        usable = max(total_area - column_area - wall_area, total_area * 0.75)

        mep = self._build_mep_analysis()

        return FloorPlan(
            walls=self._walls,
            doors=self._doors,
            windows=self._windows,
            columns=self._columns,
            boundary=boundary,
            total_area=round(total_area, 2),
            usable_area=round(usable, 2),
            mep=mep,
        )

    def _classify_entities(self) -> None:
        for entity in self._msp:
            layer = entity.dxf.layer if hasattr(entity.dxf, "layer") else ""
            pts = self._points(entity)

            # Annotation layers are still classified (a legend never matches a
            # building keyword anyway) but must not drive the boundary.
            if not _layer_matches(layer, NON_GEOMETRY_LAYERS):
                self._all_points.extend(pts)

            # Order matters. BIM layer names qualify a general element with a
            # specific suffix — "20 02 Partition - Door Segment" is a door, not
            # a wall — so the specific tests must run before the general one.
            if _layer_matches(layer, DOOR_LAYERS):
                self._extract_doors(entity, pts)
            elif _layer_matches(layer, WINDOW_LAYERS):
                self._extract_windows(entity, pts)
            elif _layer_matches(layer, COLUMN_LAYERS):
                self._extract_columns(entity, pts)
            elif _layer_matches(layer, WALL_LAYERS):
                self._extract_walls(entity, pts, layer)
            elif _layer_matches(layer, MEP_MECHANICAL_LAYERS | MEP_ELECTRICAL_LAYERS | MEP_PLUMBING_LAYERS | MEP_FIRE_LAYERS):
                self._extract_mep(entity, pts, layer)
            else:
                self._infer_from_geometry(entity, pts, layer)

    def _extract_walls(self, entity: DXFGraphic, pts: list[tuple[float, float]], layer: str) -> None:
        if len(pts) >= 2:
            for i in range(len(pts) - 1):
                is_ext = "ext" in layer.lower() or "outer" in layer.lower()
                self._walls.append(Wall(
                    start=Point2D(x=pts[i][0], y=pts[i][1]),
                    end=Point2D(x=pts[i + 1][0], y=pts[i + 1][1]),
                    is_exterior=is_ext,
                ))

    def _extract_doors(self, entity: DXFGraphic, pts: list[tuple[float, float]]) -> None:
        if pts:
            mid = pts[0] if len(pts) == 1 else (
                (pts[0][0] + pts[-1][0]) / 2,
                (pts[0][1] + pts[-1][1]) / 2,
            )
            width = _distance(pts[0], pts[-1]) if len(pts) >= 2 else 0.9
            angle = _angle(pts[0], pts[-1]) if len(pts) >= 2 else 0.0
            self._doors.append(Door(
                position=Point2D(x=mid[0], y=mid[1]),
                width=max(width, 0.7),
                angle=angle,
            ))

    def _extract_windows(self, entity: DXFGraphic, pts: list[tuple[float, float]]) -> None:
        if pts:
            mid = pts[0] if len(pts) == 1 else (
                (pts[0][0] + pts[-1][0]) / 2,
                (pts[0][1] + pts[-1][1]) / 2,
            )
            width = _distance(pts[0], pts[-1]) if len(pts) >= 2 else 1.2
            angle = _angle(pts[0], pts[-1]) if len(pts) >= 2 else 0.0
            self._windows.append(Window(
                position=Point2D(x=mid[0], y=mid[1]),
                width=max(width, 0.5),
                angle=angle,
            ))

    def _extract_columns(self, entity: DXFGraphic, pts: list[tuple[float, float]]) -> None:
        if pts:
            pos = pts[0]
            self._columns.append(Column(
                position=Point2D(x=pos[0], y=pos[1]),
            ))

    def _extract_mep(self, entity: DXFGraphic, pts: list[tuple[float, float]], layer: str) -> None:
        if not pts:
            return
        etype = "unknown"
        if _layer_matches(layer, MEP_MECHANICAL_LAYERS):
            etype = "mechanical"
        elif _layer_matches(layer, MEP_ELECTRICAL_LAYERS):
            etype = "electrical"
        elif _layer_matches(layer, MEP_PLUMBING_LAYERS):
            etype = "plumbing"
        elif _layer_matches(layer, MEP_FIRE_LAYERS):
            etype = "fire"

        # Ductwork is drawn as long polylines. Recording the run itself is both
        # more faithful than a cloud of points and directly usable as duct
        # geometry downstream.
        if etype == "mechanical" and len(pts) >= 2:
            self._duct_routes.append([Point2D(x=p[0], y=p[1]) for p in pts])

        # One element per entity, not per vertex. Per-vertex made an 8,700-run
        # duct layer produce ~20,000 "HVAC zones".
        anchor = pts[0] if len(pts) == 1 else (
            sum(p[0] for p in pts) / len(pts),
            sum(p[1] for p in pts) / len(pts),
        )
        self._mep_elements.append(MEPElement(
            element_type=etype,
            position=Point2D(x=anchor[0], y=anchor[1]),
            layer=layer,
        ))

    def _infer_from_geometry(self, entity: DXFGraphic, pts: list[tuple[float, float]], layer: str) -> None:
        """Heuristic: if no layer match, infer walls from long lines on default/0 layer."""
        if _layer_matches(layer, NON_GEOMETRY_LAYERS):
            return
        if entity.dxftype() == "LINE" and len(pts) == 2:
            length = _distance(pts[0], pts[1])
            # Metres now that coordinates are scaled. Below ~1 m a line is
            # furniture detail or hatching, not a wall.
            if length > 1.0:
                self._walls.append(Wall(
                    start=Point2D(x=pts[0][0], y=pts[0][1]),
                    end=Point2D(x=pts[1][0], y=pts[1][1]),
                ))

    def _compute_boundary(self) -> BoundingBox:
        if not self._all_points:
            return BoundingBox(
                min_point=Point2D(x=0, y=0),
                max_point=Point2D(x=30, y=20),
            )
        min_x, max_x = _robust_range([p[0] for p in self._all_points])
        min_y, max_y = _robust_range([p[1] for p in self._all_points])

        # Degenerate guard: a drawing with no usable spread still has to yield
        # a floor plate the layout engine can work in.
        if max_x - min_x < 1.0 or max_y - min_y < 1.0:
            return BoundingBox(
                min_point=Point2D(x=0, y=0),
                max_point=Point2D(x=30, y=20),
            )

        return BoundingBox(
            min_point=Point2D(x=min_x, y=min_y),
            max_point=Point2D(x=max_x, y=max_y),
        )

    def _mark_exterior_walls(self, boundary: BoundingBox) -> None:
        """
        Flag walls lying on the building perimeter.

        The layer name almost never says whether a wall is exterior, but
        position does: a wall whose midpoint sits on the boundary edge is an
        envelope wall. This also gives the Pascal converter what it needs to
        resolve interior vs exterior wall faces.
        """
        if not self._walls:
            return
        span = max(boundary.width, boundary.height)
        tol = max(span * 0.02, 0.5)  # 2% of the plate, at least 0.5 m

        for wall in self._walls:
            mx = (wall.start.x + wall.end.x) / 2
            my = (wall.start.y + wall.end.y) / 2
            on_edge = (
                abs(mx - boundary.min_point.x) <= tol
                or abs(mx - boundary.max_point.x) <= tol
                or abs(my - boundary.min_point.y) <= tol
                or abs(my - boundary.max_point.y) <= tol
            )
            if on_edge:
                wall.is_exterior = True

    def _build_mep_analysis(self) -> MEPAnalysis:
        mep = MEPAnalysis()
        mechanical: list[Point2D] = []

        for elem in self._mep_elements:
            pt = elem.position
            if elem.element_type == "mechanical":
                mechanical.append(pt)
            elif elem.element_type == "electrical":
                mep.electrical_points.append(pt)
                if "panel" in elem.layer.lower():
                    mep.electrical_panels.append(pt)
                if "data" in elem.layer.lower():
                    mep.data_points.append(pt)
            elif elem.element_type == "plumbing":
                mep.plumbing_points.append(pt)
            elif elem.element_type == "fire":
                if "exit" in elem.layer.lower():
                    mep.fire_exits.append(pt)
                else:
                    mep.sprinkler_heads.append(pt)

        # Cluster mechanical points onto a coarse grid so a dense duct layer
        # yields a handful of meaningful coverage zones rather than thousands
        # of overlapping 2 m boxes.
        mep.hvac_zones = self._cluster_zones(mechanical, cell=6.0)
        mep.duct_routes = self._simplify_routes(self._duct_routes)

        if mep.plumbing_points:
            mep.constraints.append(
                "Plumbing wet points detected — pantry/restroom placement should align with existing plumbing."
            )
        if mep.electrical_panels:
            mep.constraints.append(
                "Electrical panel locations detected — maintain clearance and route server room nearby."
            )
        if mep.fire_exits:
            mep.constraints.append(
                "Fire exits detected — ensure corridor paths remain unobstructed to all exits."
            )
        if mep.hvac_zones:
            mep.constraints.append(
                "HVAC zone data found — zone layout aligned with air-handling coverage."
            )

        return mep

    @staticmethod
    def _cluster_zones(points: list[Point2D], cell: float) -> list[BoundingBox]:
        """Collapse a point cloud into one bounding box per occupied grid cell."""
        if not points:
            return []
        buckets: dict[tuple[int, int], list[Point2D]] = {}
        for p in points:
            key = (int(p.x // cell), int(p.y // cell))
            buckets.setdefault(key, []).append(p)

        zones: list[BoundingBox] = []
        for members in buckets.values():
            xs = [p.x for p in members]
            ys = [p.y for p in members]
            zones.append(BoundingBox(
                min_point=Point2D(x=min(xs), y=min(ys)),
                max_point=Point2D(x=max(xs), y=max(ys)),
            ))
        return zones

    @staticmethod
    def _simplify_routes(
        routes: list[list[Point2D]], max_routes: int = 400
    ) -> list[list[Point2D]]:
        """Keep the longest duct runs; short stubs add noise, not information."""
        scored: list[tuple[float, list[Point2D]]] = []
        for route in routes:
            if len(route) < 2:
                continue
            length = sum(
                _distance((route[i].x, route[i].y), (route[i + 1].x, route[i + 1].y))
                for i in range(len(route) - 1)
            )
            if length > 0.5:
                scored.append((length, route))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [route for _length, route in scored[:max_routes]]
