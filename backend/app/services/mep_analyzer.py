"""MEP (Mechanical, Electrical, Plumbing) architecture analyzer.

Evaluates MEP data from DXF files to produce design constraints that the
layout engine should respect, and generates a summary report.
"""

from __future__ import annotations

from app.models.schemas import FloorPlan, MEPAnalysis, Point2D, BoundingBox


class MEPAnalyzer:
    """Analyses MEP data and emits placement constraints."""

    def __init__(self, floor_plan: FloorPlan):
        self.fp = floor_plan
        self.mep = floor_plan.mep

    def analyze(self) -> MEPAnalysis:
        enriched = self.mep.model_copy(deep=True)

        if not enriched.hvac_zones:
            enriched.hvac_zones = self._infer_hvac_zones()

        if not enriched.electrical_points and not enriched.electrical_panels:
            enriched.electrical_points = self._infer_electrical_points()

        self._add_clearance_constraints(enriched)
        self._add_code_compliance_constraints(enriched)
        return enriched

    def _infer_hvac_zones(self) -> list[BoundingBox]:
        """When no explicit HVAC data, assume even zone coverage across the floor."""
        bx = self.fp.boundary.min_point.x
        by = self.fp.boundary.min_point.y
        bw = self.fp.boundary.width
        bh = self.fp.boundary.height

        cols = max(int(bw / 8), 1)
        rows = max(int(bh / 8), 1)
        zone_w = bw / cols
        zone_h = bh / rows

        zones: list[BoundingBox] = []
        for r in range(rows):
            for c in range(cols):
                zones.append(BoundingBox(
                    min_point=Point2D(x=bx + c * zone_w, y=by + r * zone_h),
                    max_point=Point2D(x=bx + (c + 1) * zone_w, y=by + (r + 1) * zone_h),
                ))
        return zones

    def _infer_electrical_points(self) -> list[Point2D]:
        """Assume perimeter electrical outlets every ~3m along exterior walls."""
        points: list[Point2D] = []
        for wall in self.fp.walls:
            if wall.is_exterior:
                dx = wall.end.x - wall.start.x
                dy = wall.end.y - wall.start.y
                length = (dx ** 2 + dy ** 2) ** 0.5
                if length < 0.5:
                    continue
                count = max(int(length / 3), 1)
                for i in range(count):
                    t = (i + 0.5) / count
                    points.append(Point2D(
                        x=wall.start.x + dx * t,
                        y=wall.start.y + dy * t,
                    ))
        return points

    def _add_clearance_constraints(self, mep: MEPAnalysis) -> None:
        if mep.electrical_panels:
            mep.constraints.append(
                "Maintain minimum 1m clearance in front of all electrical panels per IEC 60364."
            )
        if mep.fire_exits:
            mep.constraints.append(
                "Corridors to fire exits must be >= 1.2m wide with no obstructions (fire code)."
            )
        if mep.sprinkler_heads:
            mep.constraints.append(
                f"{len(mep.sprinkler_heads)} sprinkler heads detected — "
                "keep 0.5m clearance below ceiling at each sprinkler location."
            )

    def _add_code_compliance_constraints(self, mep: MEPAnalysis) -> None:
        area = self.fp.total_area
        if area > 0:
            max_occupancy = int(area / 4.6)
            mep.constraints.append(
                f"Maximum occupancy per fire code: ~{max_occupancy} persons "
                f"(based on {area:.0f} m² at 4.6 m²/person)."
            )
        exit_count = len(mep.fire_exits)
        if exit_count < 2 and area > 100:
            mep.constraints.append(
                "Warning: fewer than 2 fire exits detected for a floor > 100 m². "
                "Verify compliance with local fire regulations."
            )

    def generate_report(self) -> dict:
        mep = self.analyze()
        return {
            "hvac_zone_count": len(mep.hvac_zones),
            "electrical_point_count": len(mep.electrical_points),
            "electrical_panel_count": len(mep.electrical_panels),
            "plumbing_point_count": len(mep.plumbing_points),
            "fire_exit_count": len(mep.fire_exits),
            "sprinkler_count": len(mep.sprinkler_heads),
            "data_point_count": len(mep.data_points),
            "constraints": mep.constraints,
            "recommendation": self._generate_recommendation(mep),
        }

    def _generate_recommendation(self, mep: MEPAnalysis) -> str:
        parts: list[str] = []

        if mep.plumbing_points:
            parts.append(
                "Pantry and restrooms should be positioned near existing plumbing risers "
                "to minimise fit-out cost."
            )
        if mep.electrical_panels:
            parts.append(
                "Server/IT room placement near electrical panels will reduce cable runs."
            )
        if mep.hvac_zones:
            parts.append(
                f"Floor is divided into {len(mep.hvac_zones)} HVAC zones; "
                "high-density work areas should sit within well-served zones."
            )
        if not parts:
            parts.append(
                "No MEP fixtures detected in the DXF. The layout engine will use "
                "standard assumptions for services placement."
            )

        return " ".join(parts)
