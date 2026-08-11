"""Generate a sample office floor plan DXF file for testing."""

import ezdxf

doc = ezdxf.new("R2010")
msp = doc.modelspace()

doc.layers.add("A-WALL", color=7)
doc.layers.add("A-WALL-EXT", color=1)
doc.layers.add("A-DOOR", color=3)
doc.layers.add("A-WINDOW", color=5)
doc.layers.add("S-COLUMN", color=6)
doc.layers.add("M-HVAC", color=140)
doc.layers.add("E-POWER", color=2)
doc.layers.add("E-LIGHT", color=50)
doc.layers.add("P-WATER", color=150)
doc.layers.add("FIRE-EXIT", color=10)

# Exterior walls — 40m x 25m office floor
ext_pts = [(0, 0), (40, 0), (40, 25), (0, 25), (0, 0)]
for i in range(len(ext_pts) - 1):
    msp.add_line(ext_pts[i], ext_pts[i + 1], dxfattribs={"layer": "A-WALL-EXT"})

# Interior walls
interior_walls = [
    ((0, 8), (15, 8)),
    ((15, 0), (15, 8)),
    ((25, 0), (25, 10)),
    ((25, 10), (40, 10)),
    ((0, 18), (20, 18)),
    ((20, 18), (20, 25)),
    ((30, 15), (30, 25)),
    ((30, 15), (40, 15)),
]
for start, end in interior_walls:
    msp.add_line(start, end, dxfattribs={"layer": "A-WALL"})

# Doors
door_positions = [
    ((7, 8), (8.2, 8)),
    ((15, 4), (15, 5.2)),
    ((25, 5), (25, 6.2)),
    ((32, 10), (33.2, 10)),
    ((10, 18), (11.2, 18)),
    ((20, 21), (20, 22.2)),
    ((30, 20), (30, 21.2)),
    ((20, 0), (21.2, 0)),    # main entry
]
for start, end in door_positions:
    msp.add_line(start, end, dxfattribs={"layer": "A-DOOR"})

# Windows (along exterior walls)
for x in range(3, 38, 4):
    msp.add_line((x, 25), (x + 1.5, 25), dxfattribs={"layer": "A-WINDOW"})
for x in range(3, 38, 5):
    msp.add_line((x, 0), (x + 1.2, 0), dxfattribs={"layer": "A-WINDOW"})
for y in range(3, 23, 4):
    msp.add_line((0, y), (0, y + 1.2), dxfattribs={"layer": "A-WINDOW"})
for y in range(3, 23, 4):
    msp.add_line((40, y), (40, y + 1.2), dxfattribs={"layer": "A-WINDOW"})

# Structural columns
col_grid = [(10, 8), (20, 8), (30, 8), (10, 16), (20, 16), (30, 16)]
for cx, cy in col_grid:
    msp.add_circle((cx, cy), 0.2, dxfattribs={"layer": "S-COLUMN"})

# HVAC ducts
msp.add_line((2, 12), (38, 12), dxfattribs={"layer": "M-HVAC"})
msp.add_line((20, 2), (20, 23), dxfattribs={"layer": "M-HVAC"})

# Electrical points
for x in range(5, 40, 5):
    msp.add_circle((x, 1), 0.1, dxfattribs={"layer": "E-POWER"})
    msp.add_circle((x, 24), 0.1, dxfattribs={"layer": "E-POWER"})

# Lighting grid
for x in range(5, 40, 8):
    for y in range(4, 24, 6):
        msp.add_circle((x, y), 0.15, dxfattribs={"layer": "E-LIGHT"})

# Plumbing — wet area
for pt in [(2, 2), (3, 2), (4, 2), (2, 3), (3, 3)]:
    msp.add_circle(pt, 0.08, dxfattribs={"layer": "P-WATER"})

# Fire exits
msp.add_circle((0, 12), 0.3, dxfattribs={"layer": "FIRE-EXIT"})
msp.add_circle((40, 12), 0.3, dxfattribs={"layer": "FIRE-EXIT"})

doc.saveas("../sample-files/sample_office.dxf")
print("Created sample-files/sample_office.dxf")
