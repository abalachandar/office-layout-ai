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
}
DOOR_LAYERS = {
    "door", "doors", "a-door", "a-doors", "arch-door", "a_door",
}
WINDOW_LAYERS = {
    "window", "windows", "a-window", "a-windows", "a_window", "glazing",
}
COLUMN_LAYERS = {
    "column", "columns", "a-column", "s-column", "pillar", "s_column",
}
MEP_MECHANICAL_LAYERS = {
    "hvac", "mechanical", "m-hvac", "m_hvac", "duct", "m-duct",
    "aircon", "ac", "ventilation",
}
MEP_ELECTRICAL_LAYERS = {
    "electrical", "e-power", "e_power", "e-light", "e_light",
    "lighting", "power", "data", "e-data",
}
MEP_PLUMBING_LAYERS = {
    "plumbing", "p-sanitary", "p_sanitary", "p-water",
    "p_water", "drainage", "water",
}
MEP_FIRE_LAYERS = {
    "fire", "fire-exit", "fire_exit", "sprinkler", "f-sprinkler",
    "fire-protection", "f_prot",
}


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

    def parse(self) -> FloorPlan:
        self._classify_entities()
        boundary = self._compute_boundary()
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
            pts = _entity_points(entity)
            self._all_points.extend(pts)

            if _layer_matches(layer, WALL_LAYERS):
                self._extract_walls(entity, pts, layer)
            elif _layer_matches(layer, DOOR_LAYERS):
                self._extract_doors(entity, pts)
            elif _layer_matches(layer, WINDOW_LAYERS):
                self._extract_windows(entity, pts)
            elif _layer_matches(layer, COLUMN_LAYERS):
                self._extract_columns(entity, pts)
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

        for pt in pts:
            self._mep_elements.append(MEPElement(
                element_type=etype,
                position=Point2D(x=pt[0], y=pt[1]),
                layer=layer,
            ))

    def _infer_from_geometry(self, entity: DXFGraphic, pts: list[tuple[float, float]], layer: str) -> None:
        """Heuristic: if no layer match, infer walls from long lines on default/0 layer."""
        if entity.dxftype() == "LINE" and len(pts) == 2:
            length = _distance(pts[0], pts[1])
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
        xs = [p[0] for p in self._all_points]
        ys = [p[1] for p in self._all_points]
        return BoundingBox(
            min_point=Point2D(x=min(xs), y=min(ys)),
            max_point=Point2D(x=max(xs), y=max(ys)),
        )

    def _build_mep_analysis(self) -> MEPAnalysis:
        mep = MEPAnalysis()
        for elem in self._mep_elements:
            pt = elem.position
            if elem.element_type == "mechanical":
                mep.hvac_zones.append(BoundingBox(
                    min_point=Point2D(x=pt.x - 1, y=pt.y - 1),
                    max_point=Point2D(x=pt.x + 1, y=pt.y + 1),
                ))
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
