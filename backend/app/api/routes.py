"""API routes for the Office Layout AI backend."""

from __future__ import annotations

import io
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, File, HTTPException, Query, UploadFile

from app.models.schemas import (
    FloorPlan,
    GeneratedLayout,
    LayoutPreferences,
    LayoutResponse,
    MEPAnalysis,
    ProjectSummary,
    DesignStyle,
    BoundingBox,
    Point2D,
    Wall,
    Door,
    Window,
)
from app.services.dxf_parser import DXFParser
from app.services.layout_engine import LayoutEngine
from app.services.mep_analyzer import MEPAnalyzer

router = APIRouter()

_projects: dict[str, dict] = {}


@router.get("/health")
async def api_health():
    """
    Health check reachable through the frontend's /api proxy.

    The app-level /health lives outside /api, so Vite never proxies it and the
    frontend cannot use it to tell "backend is down" apart from a real error.
    """
    return {"status": "ok", "service": "office-layout-ai"}


@router.post("/upload-dxf", response_model=LayoutResponse)
async def upload_dxf(
    file: UploadFile = File(...),
    headcount: int = Query(50, ge=1, le=500),
    meeting_rooms: int = Query(3, ge=0, le=20),
    has_pantry: bool = Query(True),
    has_reception: bool = Query(True),
    has_phone_booths: bool = Query(True),
    phone_booth_count: int = Query(2, ge=0, le=10),
    has_wellness_room: bool = Query(False),
    has_server_room: bool = Query(True),
    has_collaboration_zones: bool = Query(True),
    executive_cabins: int = Query(2, ge=0, le=10),
    open_desk_ratio: float = Query(0.7, ge=0.0, le=1.0),
    design_style: DesignStyle = Query(DesignStyle.MODERN),
    density: str = Query("standard"),
    layout_count: int = Query(3, ge=1, le=5),
):
    if not file.filename or not file.filename.lower().endswith(".dxf"):
        raise HTTPException(status_code=400, detail="Only .dxf files are accepted.")

    try:
        content = await file.read()
        
        parser = DXFParser(content)
        floor_plan = parser.parse()
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Failed to parse DXF file: {exc}")

    mep_analyzer = MEPAnalyzer(floor_plan)
    enriched_mep = mep_analyzer.analyze()
    floor_plan.mep = enriched_mep

    prefs = LayoutPreferences(
        headcount=headcount,
        meeting_room_count=meeting_rooms,
        has_pantry=has_pantry,
        has_reception=has_reception,
        has_phone_booths=has_phone_booths,
        phone_booth_count=phone_booth_count,
        has_wellness_room=has_wellness_room,
        has_server_room=has_server_room,
        has_collaboration_zones=has_collaboration_zones,
        executive_cabin_count=executive_cabins,
        open_desk_ratio=open_desk_ratio,
        design_style=design_style,
        density=density,
    )

    engine = LayoutEngine(floor_plan, prefs)
    layouts = engine.generate(count=layout_count)

    project_id = str(uuid.uuid4())
    _projects[project_id] = {
        "project_id": project_id,
        "filename": file.filename,
        "floor_plan": floor_plan,
        "layouts": layouts,
        "mep_analysis": enriched_mep,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    return LayoutResponse(
        project_id=project_id,
        floor_plan=floor_plan,
        layouts=layouts,
        mep_analysis=enriched_mep,
    )


@router.post("/generate-demo", response_model=LayoutResponse)
async def generate_demo(
    width: float = Query(40.0, ge=10, le=200),
    height: float = Query(25.0, ge=10, le=200),
    headcount: int = Query(50, ge=1, le=500),
    meeting_rooms: int = Query(3, ge=0, le=20),
    has_pantry: bool = Query(True),
    has_reception: bool = Query(True),
    has_phone_booths: bool = Query(True),
    phone_booth_count: int = Query(2, ge=0, le=10),
    has_wellness_room: bool = Query(False),
    has_server_room: bool = Query(True),
    has_collaboration_zones: bool = Query(True),
    executive_cabins: int = Query(2, ge=0, le=10),
    open_desk_ratio: float = Query(0.7, ge=0.0, le=1.0),
    design_style: DesignStyle = Query(DesignStyle.MODERN),
    density: str = Query("standard"),
    layout_count: int = Query(3, ge=1, le=5),
):
    """Generate layouts from a synthetic rectangular floor plan (no DXF needed)."""

    boundary = BoundingBox(
        min_point=Point2D(x=0, y=0),
        max_point=Point2D(x=width, y=height),
    )
    walls = [
        Wall(start=Point2D(x=0, y=0), end=Point2D(x=width, y=0), is_exterior=True),
        Wall(start=Point2D(x=width, y=0), end=Point2D(x=width, y=height), is_exterior=True),
        Wall(start=Point2D(x=width, y=height), end=Point2D(x=0, y=height), is_exterior=True),
        Wall(start=Point2D(x=0, y=height), end=Point2D(x=0, y=0), is_exterior=True),
    ]
    doors = [
        Door(position=Point2D(x=width / 2, y=0), width=1.2, is_main_entry=True),
    ]
    windows = [
        Window(position=Point2D(x=i * 3, y=height), width=1.5)
        for i in range(1, int(width / 3))
    ]

    floor_plan = FloorPlan(
        walls=walls,
        doors=doors,
        windows=windows,
        boundary=boundary,
        total_area=round(width * height, 2),
        usable_area=round(width * height * 0.85, 2),
    )

    mep_analyzer = MEPAnalyzer(floor_plan)
    enriched_mep = mep_analyzer.analyze()
    floor_plan.mep = enriched_mep

    prefs = LayoutPreferences(
        headcount=headcount,
        meeting_room_count=meeting_rooms,
        has_pantry=has_pantry,
        has_reception=has_reception,
        has_phone_booths=has_phone_booths,
        phone_booth_count=phone_booth_count,
        has_wellness_room=has_wellness_room,
        has_server_room=has_server_room,
        has_collaboration_zones=has_collaboration_zones,
        executive_cabin_count=executive_cabins,
        open_desk_ratio=open_desk_ratio,
        design_style=design_style,
        density=density,
    )

    engine = LayoutEngine(floor_plan, prefs)
    layouts = engine.generate(count=layout_count)

    project_id = str(uuid.uuid4())
    _projects[project_id] = {
        "project_id": project_id,
        "filename": f"demo_{width}x{height}.dxf",
        "floor_plan": floor_plan,
        "layouts": layouts,
        "mep_analysis": enriched_mep,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    return LayoutResponse(
        project_id=project_id,
        floor_plan=floor_plan,
        layouts=layouts,
        mep_analysis=enriched_mep,
    )


@router.get("/projects", response_model=list[ProjectSummary])
async def list_projects():
    return [
        ProjectSummary(
            project_id=p["project_id"],
            filename=p["filename"],
            total_area=p["floor_plan"].total_area,
            layout_count=len(p["layouts"]),
            created_at=p["created_at"],
        )
        for p in _projects.values()
    ]


@router.get("/projects/{project_id}", response_model=LayoutResponse)
async def get_project(project_id: str):
    p = _projects.get(project_id)
    if not p:
        raise HTTPException(status_code=404, detail="Project not found")
    return LayoutResponse(
        project_id=p["project_id"],
        floor_plan=p["floor_plan"],
        layouts=p["layouts"],
        mep_analysis=p["mep_analysis"],
    )


@router.get("/projects/{project_id}/mep-report")
async def get_mep_report(project_id: str):
    p = _projects.get(project_id)
    if not p:
        raise HTTPException(status_code=404, detail="Project not found")
    analyzer = MEPAnalyzer(p["floor_plan"])
    return analyzer.generate_report()


@router.get("/projects/{project_id}/layouts/{layout_id}", response_model=GeneratedLayout)
async def get_layout(project_id: str, layout_id: str):
    p = _projects.get(project_id)
    if not p:
        raise HTTPException(status_code=404, detail="Project not found")
    for layout in p["layouts"]:
        if layout.layout_id == layout_id:
            return layout
    raise HTTPException(status_code=404, detail="Layout not found")
