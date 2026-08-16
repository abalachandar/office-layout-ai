# Office Layout AI

An AI-powered senior interior design architect that generates multiple 3D office layouts from DXF floor plans. Upload your AutoCAD DXF file, configure preferences, and get instant layout options with work areas, meeting rooms, pantry, collaboration zones, and more.

Inspired by [laiout.co](https://laiout.co/).

## Features

### DXF Floor Plan Parsing
- Reads AutoCAD DXF files and auto-detects walls, doors, windows, and structural columns
- Supports standard AEC (Architecture, Engineering, Construction) layer naming conventions
- Infers geometry from unnamed layers using heuristics

### MEP Architecture Analysis
- Identifies HVAC zones, ductwork routes, and air-handling coverage
- Detects electrical points, panels, lighting grids, and data outlets
- Locates plumbing wet points for pantry/restroom placement
- Reads fire exits, sprinkler heads, and fire protection systems
- Generates compliance constraints (fire code, clearances, occupancy limits)

### AI Layout Generation
- Generates up to 5 distinct layout variants per floor plan
- Layout strategies: Perimeter-First, Open-Plan Central, Team Pod Clusters, Hybrid Flex, Executive Wing
- 14 zone types: Work Area, Meeting Room, Pantry, Reception, Executive Cabin, Phone Booth, Server Room, Collaboration Zone, Wellness Room, and more
- 18 furniture types with accurate dimensions
- 7 design styles: Modern, Industrial, Minimalist, Biophilic, Corporate, Startup, Coworking
- MEP-aware placement (aligns pantry with plumbing, server room with electrical panels)
- Cost and carbon estimates per layout

### 3D Visualisation
- Interactive 3D scene with orbit controls (rotate, pan, zoom)
- Detailed furniture rendering (desks, chairs, conference tables, plants, etc.)
- Zone colour-coding with labels
- Wall rendering with transparency for interior walls
- Switchable 2D plan view

### Comparison & Metrics
- Side-by-side layout gallery with mini floor plan previews
- Per-layout metrics: capacity, desk count, meeting rooms, efficiency score
- Cost estimation and carbon footprint
- MEP constraint report with recommendations

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19 + TypeScript + Vite |
| 3D Engine | Three.js 0.185 via @react-three/fiber 9 + @react-three/drei 10 |
| Alt. 3D Engine | [Pascal editor](https://github.com/pascalorg/editor) (`@pascal-app/viewer`, WebGPU) |
| Styling | Tailwind CSS |
| Backend | Python FastAPI |
| DXF Parsing | ezdxf |
| Geometry | Shapely, NumPy, SciPy |

## Pascal Editor Integration

Layouts can be rendered either by the built-in `Scene3D` or by the
[Pascal editor](https://github.com/pascalorg/editor)'s 3D runtime. The layout
detail view exposes both as tabs.

`frontend/src/utils/pascalConverter.ts` converts a `GeneratedLayout` into a
Pascal scene graph — synthesising the `Site → Building → Level` hierarchy Pascal
requires, generating a floor `Slab` from the plan boundary, and emitting `Wall`
and `Zone` nodes.

Two things to know if you work on it:

- **Coordinate systems differ.** This project is Z-up (DXF/AutoCAD convention);
  Pascal is Y-up (three.js). The transform negates the second plan axis —
  `(x, y, z) → [x, z, -y]` — to preserve handedness. Mapping `+Y → +Z` instead
  yields a scene that passes every schema check but is mirrored.
- **Furniture is not yet converted.** Pascal's `ItemNode` requires a GLB asset
  per furniture type; the 18 `FurnitureType` values have no counterparts yet, so
  the Pascal view shows walls and zones only.

Pascal renders via WebGPU, so its tab requires a browser that exposes
`navigator.gpu` (current Chrome or Edge).

### Verification

```bash
cd frontend
npm run validate:pascal   # converter output vs Pascal's Zod schemas + geometry assertions
npm run smoke:pascal      # loads the node registry and pushes scenes through Pascal's real store
```

`validate:pascal` checks schema conformance, referential integrity, the axis
flip, polygon winding, area preservation and determinism across every fixture in
`frontend/scripts/fixtures/` — all of which are genuine backend output rather
than hand-written JSON.

## Project Structure

```
office-layout-ai/
├── backend/
│   ├── app/
│   │   ├── api/routes.py           # REST API endpoints
│   │   ├── main.py                 # FastAPI application
│   │   ├── models/schemas.py       # Pydantic data models
│   │   └── services/
│   │       ├── dxf_parser.py       # DXF file parsing engine
│   │       ├── layout_engine.py    # AI layout generation
│   │       └── mep_analyzer.py     # MEP architecture analysis
│   ├── create_sample_dxf.py        # Generate test DXF files
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.tsx                 # Main application
│   │   ├── components/
│   │   │   ├── Header.tsx          # Navigation header
│   │   │   ├── Hero.tsx            # Landing section
│   │   │   ├── UploadPanel.tsx     # DXF drag-and-drop upload
│   │   │   ├── PreferencesPanel.tsx# Layout configuration UI
│   │   │   ├── LayoutGallery.tsx   # Layout cards with mini previews
│   │   │   ├── LayoutDetail.tsx    # Detail view with 3D/2D toggle
│   │   │   ├── Scene3D.tsx         # Built-in Three.js 3D scene
│   │   │   ├── PascalScene3D.tsx   # Pascal editor viewer
│   │   │   ├── MEPReport.tsx       # MEP analysis dashboard
│   │   │   └── Footer.tsx
│   │   ├── types/index.ts          # TypeScript type definitions
│   │   └── utils/
│   │       ├── api.ts              # API client
│   │       └── pascalConverter.ts  # GeneratedLayout → Pascal scene graph
│   ├── scripts/
│   │   ├── validate-pascal-scene.ts# Schema + geometry validation
│   │   ├── smoke-pascal-store.ts   # Pascal runtime smoke test
│   │   └── fixtures/               # Real backend output used as test data
│   ├── package.json
│   └── tailwind.config.js
└── sample-files/
    ├── sample_office.dxf           # Synthetic example DXF
    └── 02 Ascendas Bengalore-3F.dxf# Real-world Revit export (regression case)
```

## Getting Started

### Quick start

```bash
./start.sh
```

Starts the FastAPI backend and the Vite frontend together, creating the
virtualenv and installing dependencies on first run. Open
<http://localhost:5173>.

**Both halves must run.** The frontend proxies `/api` to the backend on port
8000; if only the frontend is running, Vite answers every API call with a bare
500 and the whole UI appears broken. The app probes the backend on load and
shows a banner when it is unreachable.

### Prerequisites

- Python 3.10+
- Node.js 18+
- npm 8+

### Backend Setup

```bash
cd office-layout-ai/backend
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

The API will be available at `http://localhost:8000`. API docs at `http://localhost:8000/docs`.

### Frontend Setup

```bash
cd office-layout-ai/frontend
npm install
npm run dev
```

The frontend will be available at `http://localhost:5173` and proxies API requests to the backend.

### Generate a Sample DXF

```bash
cd office-layout-ai/backend
python3 create_sample_dxf.py
```

This creates `sample-files/sample_office.dxf` — a 40m × 25m office floor plan with interior walls, doors, windows, structural columns, HVAC ducts, electrical grid, plumbing points, and fire exits.

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/upload-dxf` | Upload DXF file and generate layouts |
| `POST` | `/api/generate-demo` | Generate layouts from synthetic floor plan |
| `GET`  | `/api/projects` | List all generated projects |
| `GET`  | `/api/projects/{id}` | Get project details with layouts |
| `GET`  | `/api/projects/{id}/mep-report` | Get MEP analysis report |
| `GET`  | `/api/projects/{id}/layouts/{layout_id}` | Get specific layout |

### Example: Generate Demo Layout

```bash
curl -X POST "http://localhost:8000/api/generate-demo?width=40&height=25&headcount=50&meeting_rooms=3&design_style=modern"
```

### Example: Upload DXF

```bash
curl -X POST "http://localhost:8000/api/upload-dxf?headcount=80&design_style=biophilic" \
  -F "file=@sample-files/sample_office.dxf"
```

## Configuration Options

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `headcount` | int | 50 | Number of employees (5–500) |
| `meeting_rooms` | int | 3 | Number of meeting rooms (0–20) |
| `executive_cabins` | int | 2 | Number of executive cabins (0–10) |
| `phone_booth_count` | int | 2 | Number of phone booths (0–10) |
| `open_desk_ratio` | float | 0.7 | Ratio of open desks vs standing desks |
| `design_style` | enum | modern | modern, industrial, minimalist, biophilic, corporate, startup, coworking |
| `density` | enum | standard | compact, standard, spacious |
| `has_pantry` | bool | true | Include pantry/cafeteria |
| `has_reception` | bool | true | Include reception area |
| `has_server_room` | bool | true | Include server/IT room |
| `has_wellness_room` | bool | false | Include wellness room |
| `has_collaboration_zones` | bool | true | Include collaboration zones |
| `layout_count` | int | 3 | Number of layout variants (1–5) |

## DXF Layer Conventions

The parser recognises these layer naming patterns:

| Element | Recognised Layer Names |
|---------|----------------------|
| Walls | `wall`, `a-wall`, `a_wall`, `structure` |
| Doors | `door`, `a-door`, `a_door` |
| Windows | `window`, `a-window`, `glazing` |
| Columns | `column`, `s-column`, `pillar` |
| HVAC | `hvac`, `m-hvac`, `duct`, `ventilation` |
| Electrical | `electrical`, `e-power`, `e-light`, `power`, `data` |
| Plumbing | `plumbing`, `p-water`, `drainage`, `sanitary` |
| Fire | `fire`, `fire-exit`, `sprinkler`, `smoke detector` |

Real BIM exports rarely follow AIA naming, so the parser also handles common
Revit conventions — walls named `Partition`, windows named `Glass` — and
classifies specific suffixes before general ones, so
`20 02 Partition - Door Segment` is read as a door rather than a wall.

### Units and coordinates

Drawing units are read from the `$INSUNITS` header and converted to metres; a
millimetre file is otherwise interpreted 1000× too large. Files reporting
unitless fall back to inferring scale from the drawing's extent.

The plan boundary uses percentile-based outlier rejection. Real CAD files park
title blocks and legends far from the building — a single stray entity would
otherwise stretch the bounding box by orders of magnitude — and annotation
layers are excluded from the boundary entirely.
