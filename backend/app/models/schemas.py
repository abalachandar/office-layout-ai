from __future__ import annotations

from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field


class ZoneType(str, Enum):
    WORK_AREA = "work_area"
    MEETING_ROOM = "meeting_room"
    PANTRY = "pantry"
    COMMON_AREA = "common_area"
    RECEPTION = "reception"
    EXECUTIVE_CABIN = "executive_cabin"
    SERVER_ROOM = "server_room"
    RESTROOM = "restroom"
    STORAGE = "storage"
    CORRIDOR = "corridor"
    PHONE_BOOTH = "phone_booth"
    COLLABORATION_ZONE = "collaboration_zone"
    WELLNESS_ROOM = "wellness_room"
    LOBBY = "lobby"


class FurnitureType(str, Enum):
    DESK = "desk"
    CHAIR = "chair"
    CONFERENCE_TABLE = "conference_table"
    SOFA = "sofa"
    BOOKSHELF = "bookshelf"
    FILING_CABINET = "filing_cabinet"
    WHITEBOARD = "whiteboard"
    TV_SCREEN = "tv_screen"
    KITCHEN_COUNTER = "kitchen_counter"
    REFRIGERATOR = "refrigerator"
    COFFEE_MACHINE = "coffee_machine"
    PLANT = "plant"
    PARTITION = "partition"
    RECEPTION_DESK = "reception_desk"
    PHONE_BOOTH_POD = "phone_booth_pod"
    STANDING_DESK = "standing_desk"
    BEAN_BAG = "bean_bag"
    DINING_TABLE = "dining_table"


class DesignStyle(str, Enum):
    MODERN = "modern"
    INDUSTRIAL = "industrial"
    MINIMALIST = "minimalist"
    BIOPHILIC = "biophilic"
    CORPORATE = "corporate"
    STARTUP = "startup"
    COWORKING = "coworking"


class Point2D(BaseModel):
    x: float
    y: float


class Point3D(BaseModel):
    x: float
    y: float
    z: float = 0.0


class BoundingBox(BaseModel):
    min_point: Point2D
    max_point: Point2D

    @property
    def width(self) -> float:
        return self.max_point.x - self.min_point.x

    @property
    def height(self) -> float:
        return self.max_point.y - self.min_point.y

    @property
    def area(self) -> float:
        return self.width * self.height

    @property
    def center(self) -> Point2D:
        return Point2D(
            x=(self.min_point.x + self.max_point.x) / 2,
            y=(self.min_point.y + self.max_point.y) / 2,
        )


class Wall(BaseModel):
    start: Point2D
    end: Point2D
    thickness: float = 0.15
    height: float = 3.0
    is_exterior: bool = False


class Door(BaseModel):
    position: Point2D
    width: float = 0.9
    height: float = 2.1
    angle: float = 0.0
    is_main_entry: bool = False


class Window(BaseModel):
    position: Point2D
    width: float = 1.2
    height: float = 1.5
    sill_height: float = 0.9
    angle: float = 0.0


class Column(BaseModel):
    position: Point2D
    width: float = 0.3
    depth: float = 0.3
    is_structural: bool = True


class MEPElement(BaseModel):
    element_type: str
    position: Point2D
    layer: str = ""
    properties: dict = Field(default_factory=dict)


class MEPAnalysis(BaseModel):
    hvac_zones: list[BoundingBox] = Field(default_factory=list)
    electrical_points: list[Point2D] = Field(default_factory=list)
    plumbing_points: list[Point2D] = Field(default_factory=list)
    fire_exits: list[Point2D] = Field(default_factory=list)
    sprinkler_heads: list[Point2D] = Field(default_factory=list)
    duct_routes: list[list[Point2D]] = Field(default_factory=list)
    electrical_panels: list[Point2D] = Field(default_factory=list)
    data_points: list[Point2D] = Field(default_factory=list)
    constraints: list[str] = Field(default_factory=list)


class FloorPlan(BaseModel):
    walls: list[Wall] = Field(default_factory=list)
    doors: list[Door] = Field(default_factory=list)
    windows: list[Window] = Field(default_factory=list)
    columns: list[Column] = Field(default_factory=list)
    boundary: BoundingBox
    total_area: float
    usable_area: float
    mep: MEPAnalysis = Field(default_factory=MEPAnalysis)
    floor_height: float = 3.0
    unit: str = "meters"


class FurnitureItem(BaseModel):
    furniture_type: FurnitureType
    position: Point3D
    rotation: float = 0.0
    width: float
    depth: float
    height: float
    color: str = "#808080"


class Zone(BaseModel):
    zone_type: ZoneType
    name: str
    boundary: BoundingBox
    area: float
    furniture: list[FurnitureItem] = Field(default_factory=list)
    capacity: int = 0
    color: str = "#CCCCCC"


class LayoutPreferences(BaseModel):
    headcount: int = 50
    meeting_room_count: int = Field(default=3, ge=0, le=20)
    has_pantry: bool = True
    has_reception: bool = True
    has_phone_booths: bool = True
    phone_booth_count: int = Field(default=2, ge=0, le=10)
    has_wellness_room: bool = False
    has_server_room: bool = True
    has_collaboration_zones: bool = True
    executive_cabin_count: int = Field(default=2, ge=0, le=10)
    open_desk_ratio: float = Field(default=0.7, ge=0.0, le=1.0)
    design_style: DesignStyle = DesignStyle.MODERN
    density: str = Field(default="standard", pattern="^(compact|standard|spacious)$")


class GeneratedLayout(BaseModel):
    layout_id: str
    name: str
    description: str
    zones: list[Zone]
    total_area: float
    usable_area: float
    total_capacity: int
    desk_count: int
    meeting_room_count: int
    efficiency_score: float
    cost_estimate: Optional[float] = None
    carbon_estimate: Optional[float] = None
    style: DesignStyle
    floor_plan: FloorPlan


class LayoutResponse(BaseModel):
    project_id: str
    floor_plan: FloorPlan
    layouts: list[GeneratedLayout]
    mep_analysis: MEPAnalysis


class ProjectSummary(BaseModel):
    project_id: str
    filename: str
    total_area: float
    layout_count: int
    created_at: str
