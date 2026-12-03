"""W.LI-01 crew shuttle: faceted lifting body with aft-folding wings. Blender 4.2, headless.

  Blender -b --factory-startup -P design/blender/build_shuttle.py -- \
      design/blender/shuttle.blend public/models/shuttle.glb [preview_dir]

Layout (metres, Blender axes: +X right, +Y nose, +Z up; ground = Z 0, cabin deck = Z 0.72)
  length  -6.0 (tail) .. +7.60 (nose)     hull width 4.5      fin height 8.40
  cabin   y -5.6 .. 2.3  (4 rows x 2 seats, side windows)     cockpit y 2.3 .. 6.6 (2 seats, dash, canopy)
Collections / glTF group nodes: Hull Wings Fin Cockpit Cabin Ramp Gear Engines Lights Anchors
Animated nodes: Ramp, Gear, Shuttle, Engines, Cabin, EngineGlowL/R and the navigation lamps.
Opening anchors: CamSeat, CamRampTop, CamRampBottom, CamCockpit, PilotSeat and Light_*.
"""
import math
import os
from random import Random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bl_common import *  # noqa

ARGS = sys.argv[sys.argv.index("--") + 1:]
BLEND_OUT, GLB_OUT = ARGS[0], ARGS[1]
PREVIEW = ARGS[2] if len(ARGS) > 2 else None

DECK = 0.72
reset()

# ------------------------------------------------------------------ materials (named by role)
M = {
    "hull_paint": mat("hull_paint", (0.50, 0.54, 0.55), 0.25, 0.38),
    "hull_panel": mat("hull_panel", (0.26, 0.31, 0.34), 0.40, 0.44),
    "hull_chine": mat("hull_chine", (0.100, 0.130, 0.161), 0.65, 0.34),
    "weather_soot": mat("weather_soot", (0.22, 0.24, 0.25), 0.15, 0.61, alpha=.38),
    "weather_chip": mat("weather_chip", (0.40, 0.43, 0.44), 0.55, 0.48, alpha=.65),
    "hull_dark": mat("hull_dark", (0.07, 0.08, 0.1), 0.65, 0.42),
    "hull_accent": mat("hull_accent", (0.81, 0.22, 0.014), 0.25, 0.43),
    "panel_line": mat("panel_line", (0.015, 0.018, 0.025), 0.4, 0.6),
    "gear_metal": mat("gear_metal", (0.34, 0.36, 0.4), 0.9, 0.3),
    "glass_canopy": mat("glass_canopy", (0.028, 0.055, 0.071), 0.28, 0.16, alpha=0.48),
    "glass_window": mat("glass_window", (0.08, 0.2, 0.3), 0.2, 0.04, alpha=0.16),
    "interior_wall": mat("interior_wall", (0.5, 0.52, 0.56), 0.1, 0.55),
    "interior_trim": mat("interior_trim", (0.2, 0.22, 0.26), 0.8, 0.35),
    "interior_floor": mat("interior_floor", (0.07, 0.075, 0.09), 0.3, 0.7),
    "interior_ceiling": mat("interior_ceiling", (0.72, 0.74, 0.78), 0.05, 0.6),
    "seat_fabric": mat("seat_fabric", (0.07, 0.11, 0.2), 0.0, 0.85),
    "seat_trim": mat("seat_trim", (0.9, 0.48, 0.06), 0.1, 0.5),
    "console_body": mat("console_body", (0.1, 0.11, 0.14), 0.4, 0.5),
    "screen_cyan": mat("screen_cyan", (0.0, 0.7, 0.9), 0, 0.3, emit=(0.0, 0.85, 1.0), strength=3.2),
    "screen_amber": mat("screen_amber", (1.0, 0.6, 0.1), 0, 0.3, emit=(1.0, 0.6, 0.1), strength=3.0),
    "screen_magenta": mat("screen_magenta", (.04,.64,.80), 0, .3, emit=(.04,.64,.80), strength=2.6),
    "screen_dark": mat("screen_dark", (0.01, 0.03, 0.05), 0.5, 0.2, emit=(.025,.50,.74), strength=1.5),
    "led_green": mat("led_green", (0.1, 1.0, 0.35), 0, 0.4, emit=(0.1, 1.0, 0.35), strength=4),
    # Independent overhead practical: keep pedestal status indicators green.
    "led_overhead": mat("led_overhead", (0.48, 0.62, 0.72), 0, 0.4, emit=(0.48, 0.62, 0.72), strength=0.65),
    "led_red": mat("led_red", (1.0, 0.1, 0.1), 0, 0.4, emit=(1.0, 0.08, 0.08), strength=4),
    "light_nav_amber": mat("light_nav_amber", (1, 0.48, 0.09), 0, 0.4, emit=(1, 0.40, 0.05), strength=6),
    "light_nav_cyan": mat("light_nav_cyan", (0.07, 0.65, 1), 0, 0.4, emit=(0.03, 0.62, 1), strength=6),
    "light_landing": mat("light_landing", (1, 0.97, 0.9), 0, 0.3, emit=(1, 0.96, 0.88), strength=14),
    "light_cabin": mat("light_cabin", (1, 0.9, 0.78), 0, 0.4, emit=(1.0, 0.86, 0.66), strength=3.5),
    "light_ramp": mat("light_ramp", (1.0, 0.7, 0.2), 0, 0.4, emit=(1.0, 0.62, 0.1), strength=5),
    "engine_glow": mat("engine_glow", (0.012, 0.035, 0.055), 0.26, 0.38, emit=(0.012, 0.36, 0.76), strength=.18),
    "engine_flame": mat("engine_flame", (0.2, 0.8, 1.0), 0, 0.4, emit=(0.1, 0.8, 1.0), strength=2.3, alpha=.30),
    "engine_inner": mat("engine_inner", (0.013, 0.017, 0.022), 0.75, 0.45),
}

# ------------------------------------------------------------------ collections + group nodes
ROOT = empty("Shuttle", (0, 0, 0), display="ARROWS", size=1.0)
C = {n: coll(n) for n in ("Hull", "Wings", "Fin", "Cockpit", "Cabin", "Ramp", "Gear", "Engines", "Lights", "Anchors")}
CUT = coll("_Cutters")
G = {n: empty(n, (0, 0, 0), ROOT, C[n], size=0.3) for n in C if n not in ("Ramp", "Gear")}
# Ramp and Gear are the animated pivots themselves (hinge at the deck sill / belly), so the group node IS the pivot
G["Ramp"] = empty("Ramp", (0, -5.96, DECK), ROOT, C["Ramp"], "ARROWS", 0.4)
G["Gear"] = empty("Gear", (0, 0, 0.52), ROOT, C["Gear"], "ARROWS", 0.4)


def P(name):  # (collection, parent) pair
    return C[name], G[name]


# ------------------------------------------------------------------ hull loft
OUTER = [  # y, half-width, underside, crown, squareness
    (-6.0, 2.02, .53, 3.62, 5.1),
    (-5.28, 2.19, .43, 3.90, 5.1),
    (-3.25, 2.26, .41, 3.93, 5.0),
    (-.2, 2.23, .43, 3.83, 4.9),
    (2.32, 2.15, .48, 3.78, 4.8),
    (3.42, 1.96, .53, 3.42, 4.6),
    (4.77, 1.59, .65, 2.94, 4.2),
    (5.98, 1.26, .79, 2.35, 3.8),
    (6.67, .91, .98, 1.96, 3.7),
    (7.60, .36, 1.22, 1.47, 4.2),
]
CAVITY = [
    (-5.75, 1.62, DECK - 0.02, 3.2, 4.0),
    (-5.0, 1.74, DECK - 0.02, 3.34, 4.0),
    (-1.0, 1.80, DECK - 0.02, 3.5, 4.0),
    (2.0, 1.74, DECK - 0.02, 3.42, 3.8),
    (3.8, 1.42, DECK - 0.02, 2.94, 3.6),
    (5.25, 0.98, 0.84, 2.30, 3.2),
    (6.12, 0.5, 1.02, 1.99, 2.8),
    (6.62, .57, 1.08, 1.79, 4.2),
    (6.80, .48, 1.19, 1.64, 4.2),
]


def sect(tab, y):
    ys = [r[0] for r in tab]
    y = min(max(y, ys[0]), ys[-1])
    i = max(0, min(len(tab) - 2, next(k for k in range(len(tab) - 1) if y <= ys[k + 1])))
    y0, y1 = ys[i], ys[i + 1]
    t = (y - y0) / (y1 - y0)

    def tan(k, c):
        a, b = max(0, k - 1), min(len(tab) - 1, k + 1)
        return (tab[b][c] - tab[a][c]) / (ys[b] - ys[a]) if ys[b] != ys[a] else 0

    out = []
    for c in range(1, 5):
        p0, p1 = tab[i][c], tab[i + 1][c]
        m0, m1 = tan(i, c) * (y1 - y0), tan(i + 1, c) * (y1 - y0)
        h00, h10, h01, h11 = 2 * t**3 - 3 * t**2 + 1, t**3 - 2 * t**2 + t, -2 * t**3 + 3 * t**2, t**3 - t**2
        out.append(h00 * p0 + h10 * m0 + h01 * p1 + h11 * m1)
    return out  # hw, zb, zt, n


def ring(tab, y, seg=32, scale=1.0, th0=0.0, th1=2 * math.pi):
    hw, zb, zt, n = sect(tab, y)
    zc, hh = (zb + zt) / 2, (zt - zb) / 2
    pts = []
    for k in range(seg + (0 if th1 - th0 >= 2 * math.pi - 1e-6 else 1)):
        th = th0 + (th1 - th0) * k / seg
        cth, sth = math.cos(th), math.sin(th)
        x = hw * math.copysign(abs(cth) ** (2 / n), cth)
        z = zc + hh * math.copysign(abs(sth) ** (2 / n), sth)
        pts.append((x * scale, y, zc + (z - zc) * scale))
    return pts


def surface_z(tab, x, y, top=True):
    hw, zb, zt, n = sect(tab, y)
    zc, hh = (zb + zt) / 2, (zt - zb) / 2
    t = min(1.0, (abs(x) / hw)) ** n
    return zc + (hh if top else -hh) * (1 - t) ** (1 / n)


def loft(name, tab, y0, y1, step=0.3, seg=32, cap=True, scale=1.0):
    bm = bmesh.new()
    n = max(2, int(round((y1 - y0) / step)) + 1)
    ys = [row[0] for row in tab] if tab is OUTER else [y0 + (y1-y0)*i/(n-1) for i in range(n)]
    rings = []
    for y in ys:
        rings.append([bm.verts.new(p) for p in ring(tab, y, seg, scale)])
    for i in range(len(rings) - 1):
        for k in range(seg):
            a, b = rings[i][k], rings[i][(k + 1) % seg]
            c, d = rings[i + 1][(k + 1) % seg], rings[i + 1][k]
            bm.faces.new((a, b, c, d))
    if cap:
        bm.faces.new(rings[0])
        bm.faces.new(list(reversed(rings[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm)


SKIN_RINGS = [ring(OUTER, y, 16) for y, *_ in OUTER]


def skin(y, angle, offset=.003):
    """Point on the outer loft. The glass, inlays and weathering share this skin."""
    y = min(max(y, OUTER[0][0]), OUTER[-1][0])
    row = next(i for i in range(len(OUTER)-1) if y <= OUTER[i+1][0])
    sector = (angle % math.tau) * 16 / math.tau
    j, v = int(sector), sector % 1
    a, b = SKIN_RINGS[row:row+2]
    t = (y-OUTER[row][0]) / (OUTER[row+1][0]-OUTER[row][0])
    a0, a1 = Vector(a[j]), Vector(a[(j+1) % 16])
    b0, b1 = Vector(b[j]), Vector(b[(j+1) % 16])
    point = a0.lerp(b0, t).lerp(a1.lerp(b1, t), v)
    point += Vector((math.cos(angle), 0, math.sin(angle))) * offset
    return point


def skin_strip(name, rows, material, group="Hull", offset=.008):
    bm = bmesh.new()
    grid = [[bm.verts.new(skin(y, angle, offset)) for y, angle in row] for row in rows]
    for a, b in zip(grid, grid[1:]):
        for k in range(len(a)-1):
            bm.faces.new((a[k], b[k], b[k+1], a[k+1]))
    return finish(mesh_obj(name, bm), material, *P(group), smooth=False)


def ring_band(name, y0, y1, start, end, material, offset=.010):
    angles = [start, *(i*math.tau/16 for i in range(-8, 25) if start < i*math.tau/16 < end), end]
    ys = [y0, *(row[0] for row in OUTER if y0 < row[0] < y1), y1]
    return skin_strip(name, [[(y, a) for a in angles] for y in ys], material, offset=offset)


def bool_diff(target, cutters, name_prefix="Cut"):
    for i, cu in enumerate(cutters):
        md = target.modifiers.new(f"{name_prefix}{i}", "BOOLEAN")
        md.operation = "DIFFERENCE"
        md.object = cu
        md.solver = "EXACT"
        try:
            md.material_mode = "TRANSFER"
        except Exception:
            pass
        cu.display_type = "WIRE"
        cu.hide_render = True
        to_coll(cu, CUT)
        if cu.parent is None:
            setparent(cu, G["Hull"])
        cu.hide_set(True)  # stays evaluated for the modifier, but glTF export skips hidden objects


# ---- the Hull object: exterior shell, cavity + window/canopy cut-outs applied as live modifiers
cH, gH = P("Hull")
hull = loft("HullShell", OUTER, -6.0, 7.60, .58, 16)
finish(hull, M["hull_paint"], cH, gH, smooth=False)
for key in ("hull_panel", "hull_chine"):
    hull.data.materials.append(M[key])
for poly in hull.data.polygons:
    if poly.center.z < 1.28:
        poly.material_index = 2
    elif poly.center.z < 1.91 or (poly.center.y > 5.8 and poly.center.z < 2.4):
        poly.material_index = 1

cavity = loft("Cut_Cavity", CAVITY, -5.75, 6.80, 0.48, 20)
cavity.data.materials.append(M["interior_wall"])
cavity.data.materials.append(M["hull_chine"])
for poly in cavity.data.polygons:
    if poly.center.y > 4.27:
        poly.material_index = 1


def cutbox(name, loc, half, rot=(0, 0, 0), mat_=None, bevel=0.0):
    o = cube(name, loc, half, mat_ or M["interior_trim"], None, None, bevel, 1, rot)
    return o


cutters = [cavity]
WIN_Y = [-4.0, -2.7, -1.4, -0.1]
for s in (-1, 1):
    for i, wy in enumerate(WIN_Y):
        cutters.append(cutbox(f"Cut_Window{'L' if s < 0 else 'R'}{i}", (s * 2.1, wy, 2.0), (0.7, 0.4, 0.34), mat_=M["interior_trim"], bevel=0.08))
    cutters.append(cutbox(f"Cut_CockpitWindow{'L' if s < 0 else 'R'}", (s * 1.55, 3.6, 2.45), (0.5, 0.6, 0.38), (0, 0, 0.15 * s), M["interior_trim"], 0.08))
# The windshield's shoulders lead the crown. A narrow split mullion follows the facets.
def windscreen(name, start, end):
    angles = [start, *(i*math.tau/16 for i in range(1,8) if start < i*math.tau/16 < end), end]

    def outline(v, trim):
        return [(2.98 + .77*abs(math.cos(a)) + v*(3.64 - .61*abs(math.cos(a))), a + trim)
                for a in angles]

    # Keep the cutter dense enough to follow every shoulder chine reliably.
    rows = [outline(i/22, 0) for i in range(23)]
    bm = bmesh.new()
    skins = [[[bm.verts.new(skin(y, a, offset)) for y,a in row] for row in rows] for offset in (-.64,.23)]
    for grid in skins:
        for a,b in zip(grid,grid[1:]):
            for j in range(len(a)-1):
                bm.faces.new((a[j],a[j+1],b[j+1],b[j]))
    nr,nc = len(rows),len(angles)
    perimeter = ([(0,j) for j in range(nc)] + [(i,nc-1) for i in range(1,nr)] +
                 [(nr-1,j) for j in range(nc-2,-1,-1)] + [(i,0) for i in range(nr-2,0,-1)])
    inner, outer = skins
    for (r,j),(s,k) in zip(perimeter,perimeter[1:]+perimeter[:1]):
        bm.faces.new((inner[r][j],outer[r][j],outer[s][k],inner[s][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    cutter = mesh_obj("Cut_Canopy" + name, bm)
    cutter.data.materials.append(M["interior_trim"])
    glass_rows = []
    for i in range(23):
        row = outline(-.016+i/22*1.033, 0)
        row[0] = (row[0][0], row[0][1]-.013)
        row[-1] = (row[-1][0], row[-1][1]+.013)
        glass_rows.append(row)
    skin_strip("Glass_Canopy" + name, glass_rows, M["glass_canopy"], "Cockpit", .028)
    for label, frame_rows in (
        ("Brow", [outline(-.024, 0), outline(-.002, 0)]),
        ("Sill", [outline(.996, 0), outline(1.025, 0)]),
        ("Outboard", [[(row[j][0],row[j][1]+bias) for bias in (-.035,.018)]
                      for row in rows for j in [0 if name == "Starboard" else -1]]),
    ):
        skin_strip("Canopy" + name + label, frame_rows, M["hull_dark"], "Cockpit", .037)
    return cutter


cutters.extend((windscreen("Port", 1.602, 3.137), windscreen("Starboard", .004, 1.54)))
cutters.append(cutbox("Cut_RampOpening", (0, -5.95, 2.0), (1.28, 0.5, 1.28 + 0.0), (0, 0, 0), M["interior_trim"], 0.06))
cutters[-1].location.z = DECK + 1.28

# Joint lines trace the deck plates. Separate louver cassettes sit on the crown and on the pods.
for y in (-5.27,-3.25,-.20,2.32):
    for start,end in ((.55,2.59),(3.55,5.88)):
        ring_band("Shell expansion joint", y-.02, y+.02, start,end,M["panel_line"])
for angle in (.61,2.53,3.68,5.75):
    ring_band("Chine seam", -5.87, 2.32, angle, angle+.018,M["panel_line"])
for a in (.51,math.pi-.54):
    ring_band("Rescue service stripe", -4.81,-1.96,a,a+.026,M["hull_accent"],.016)
    ring_band("Nose recognition patch", 2.34,3.29,a+.09,a+.185,M["hull_panel"],.012)

# Readable markings follow the facets instead of floating over the skin.
def hull_stencil(name, body, y, z, side, size):
    font = bpy.data.curves.new(name,"FONT")
    font.body,font.size,font.resolution_u = body,size,2
    mark = bpy.data.objects.new(name,font)
    bpy.context.scene.collection.objects.link(mark)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = mark
    mark.select_set(True)
    bpy.ops.object.convert(target="MESH")
    mark = bpy.context.object
    for v in mark.data.vertices:
        yy,zz = y+side*v.co.x,z+v.co.y
        lo,hi = -.5,.65
        for _ in range(12):
            a = (lo+hi)*.5
            p = skin(yy,a if side > 0 else math.pi-a)
            if p.z < zz:
                lo = a
            else:
                hi = a
        v.co = skin(yy,hi if side > 0 else math.pi-hi,.018)
    finish(mark,M["hull_chine"],cH,gH,smooth=False)


for side in (-1,1):
    a = .36 if side > 0 else math.pi-.374
    ring_band("Over-window join", -5.28,1.94,a,a+.014,M["panel_line"],.014)
    for y0,y1,v in ((-5.20,-4.54,.27),(-3.44,-3.01,.31),(-2.32,-1.87,.27),(.36,1.74,.37)):
        angle = v if side > 0 else math.pi-v-.077
        ring_band("Service access panel",y0,y1,angle,angle+.077,M["hull_panel"],.013)
    hull_stencil("Registration","W.LI  /  01",.58 if side > 0 else 1.44,2.74,side,.175)
    hull_stencil("Service ID","RESEARCH TRANSIT",.57 if side > 0 else 1.45,2.62,side,.083)

rng = Random(3901)
for bank in range(8):
    y = (-4.91,-3.03,-.03,2.55)[bank % 4]
    a = .63 if bank < 4 else 2.47
    for i in range(9):
        a0 = a + rng.uniform(-.12,.16)
        y0 = y + rng.uniform(-.14,.16)
        span = rng.uniform(.08,.39)
        width = rng.uniform(.003,.014)
        skin_strip("Weather streak", [[(y0,a0),(y0,a0+width)],
                   [(y0-span,a0+width*.13),(y0-span,a0+width*.32)]],
                   M["weather_soot" if i%3 else "weather_chip"], offset=.019)

for s in (-1,1):
    side = "L" if s < 0 else "R"
    for i,wy in enumerate(WIN_Y):
        cube(f"Glass_Window{side}{i}", (s * 2.15, wy, 2.0), (.018,.408,.345),
             M["glass_window"], *P("Cabin"), .049, 1)
        for z in (1.67,2.33):
            cube("Inset glazing liner", (s*2.078,wy,z), (.091,.360,.023), M["hull_dark"], cH,gH,.012,1)
        for y in (wy-.383,wy+.383):
            cube("Inset glazing jamb", (s*2.082,y,2.0), (.089,.018,.291),M["hull_dark"],cH,gH,.012,1)
    cube(f"Glass_CockpitWindow{side}", (s * 1.84, 3.6, 2.45), (.021,.61,.39),
         M["glass_window"], *P("Cockpit"), .02,1,(0,0,.15*s))
ring_band("WindscreenMullion", 2.95,6.66,1.534,1.608,M["hull_dark"],.040)

for s in (-1,1):
    for y in (-4.96,-1.74,1.12):
        angle = .99 if s > 0 else math.pi-.99
        ring_band("Recessed service cassette",y-.40,y+.40,angle-.115,angle+.115,M["hull_dark"],.025)
        for i in range(6):
            d = y-.32+i*.11
            ring_band("Louver",d,d+.048,angle-.093,angle+.093,M["gear_metal"],.045)
        for a in (angle-.115,angle+.115):
            p = skin(y+.33,a,.060)
            cyl("Cassette fastener", p, .026,.029,M["hull_panel"],cH,gH,8,(0,s*.39,0))
    for y, a, dy, da in ((.68,.73,.43,.24),(1.24,.93,.21,.23),(1.92,1.15,.25,.20),
                         (-3.08,1.17,.91,.21),(-2.2,.71,.31,.20),(-.28,1.03,.32,.23)):
        y += .24 if s < 0 else 0
        start = a if s > 0 else math.pi-a-da
        ring_band("Staggered flush inspection cover",y,y+dy,start,start+da,M["hull_panel"],.020)

# Bolted forward of the wing hinges, the narrow dorsal stabilizer carries the beacon.
fc, fg = P("Fin")
prism("FinSaddle", [(-2.63,3.61),(1.10,3.66),(.77,4.02),(-.40,4.25),(-2.59,3.99)],
      -.28,.28,M["hull_chine"],fc,fg,.055,"X")
prism("DorsalStabilizer", [(-2.34,3.78),(-1.90,4.38),(-1.50,6.83),(-1.27,7.94),
      (-.81,8.40),(-.30,8.37),(-.17,7.94),(-.43,6.02),(.67,4.19),(.97,3.91)],
      -.102,.102,M["hull_paint"],fc,fg,.042,"X")
prism("StabilizerRudder", [(-2.10,4.13),(-1.78,4.47),(-1.47,6.27),(-1.22,6.05),(-1.40,4.60),(-1.72,4.18)],
      -.115,.115,M["hull_chine"],fc,fg,.023,"X")
prism("Stabilizer landing recognition band",[(-1.32,7.03),(-.33,6.94),(-.37,6.74),(-1.35,6.82)],
      -.108,.108,M["hull_accent"],fc,fg,.007,"X")
for i in range(4):
    cube("Stabilizer hinge slot",(0,-.90+i*.125,4.50-i*.09),(.108,.034,.104),
         M["panel_line"],fc,fg,.012,1,(.23,0,0))

# Twin fixed, flattened nacelles leave the entire rear ramp clear.
ec, eg = P("Engines")
def engine_section(x, z, half_width, half_height, y):
    profile = [(-.68,-1),(.62,-1),(1,-.48),(1,.39),(.73,1),(-.70,1),(-1,.53),(-1,-.50)]
    return [(x+half_width*u,y,z+half_height*v) for u,v in profile]


def loft_sections(name, sections, material, collection, parent, bevel=0):
    bm = bmesh.new()
    rings = [[bm.verts.new(p) for p in section] for section in sections]
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1][::-1])
    for a,b in zip(rings,rings[1:]):
        for i in range(len(a)):
            j = (i+1)%len(a)
            bm.faces.new((a[i],a[j],b[j],b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(mesh_obj(name,bm),material,collection,parent,bevel,1,False)


def center_geometry(obj, center):
    offset = Vector(center)
    obj.data.transform(Matrix.Translation(-offset))
    obj.location += offset


for s in (-1,1):
    side = "L" if s < 0 else "R"
    x = s*2.51
    prism("Nacelle shoulder", [(s*1.65,1.33),(s*2.34,.27),(s*2.97,-2.30),
          (s*3.02,-5.79),(s*1.75,-5.95)],1.07,1.68,M["hull_chine"],ec,eg,.045)
    def pod(name, slices, material, bevel=0.0):
        return loft_sections(name+side, [engine_section(x+s*dx,z,w,h,y) for y,dx,z,w,h in slices],
                             M[material],ec,eg,bevel)
    pod("Nacelle",[(.20,-.22,1.20,.41,.22),(-.66,-.03,1.18,.64,.37),
                  (-2.10,0,1.24,.67,.52),(-5.55,0,1.28,.68,.59),(-6.23,0,1.31,.60,.52)],
        "hull_paint",.032)
    pod("Intake rim",[(.177,-.22,1.22,.427,.244),(.269,-.22,1.22,.379,.214)],
        "hull_chine",.018)
    pod("Intake throat",[(-.24,-.22,1.22,.327,.169),(.255,-.22,1.22,.326,.164)],
        "engine_inner",.009)
    for i in range(5):
        u = (i-2)*.112
        cube("Intake baffle",(x-s*.22+u,-.12,1.22),(.029,.096,.141-.1*abs(u)),
             M["gear_metal"],ec,eg,.009,1,(0,0,.24*s))
    pod("Hot panel", [(-4.93,0,1.27,.694,.55),(-5.59,0,1.28,.692,.61),
                      (-6.30,0,1.30,.617,.53)],"hull_chine",.017)
    pod("Nozzle guard", [(-6.18,0,1.30,.644,.53),(-6.42,0,1.30,.64,.495)],"gear_metal",.026)
    pod("Nozzle recess", [(-6.39,0,1.30,.54,.427),(-6.47,0,1.30,.525,.40)],"engine_inner",.018)
    glow = pod("EngineGlow", [(-6.465,0,1.30,.46,.224),(-6.491,0,1.30,.46,.224)],"engine_glow")
    center_geometry(glow,(x,-6.478,1.30))
    thrust = empty("Thrust"+side, (x,-6.49,1.3),eg,ec)
    flame = loft_sections("Flame"+side, [engine_section(x,1.30,w,h,y) for y,w,h in
                [(-6.485,.37,.19),(-6.68,.37,.20),(-6.95,.28,.16),(-7.26,.17,.11),(-7.57,.041,.040)]],M["engine_flame"],ec,thrust)
    fade = flame.data.color_attributes.new(name="Exhaust falloff", type="FLOAT_COLOR", domain="POINT")
    for vertex,val in zip(flame.data.vertices,fade.data):
        progress = min(1,max(0,(-6.485-vertex.co.y)/1.085))
        val.color = (.62,.84,1,(1-progress)**2)
    flame.data.color_attributes.active_color = fade
    thrust.scale.y = .035
    for i in range(9):
        u = (i-4)*.092
        cube("Canted nozzle stator", (x+u,-6.524,1.30), (.032,.090,.216-.16*abs(u)),
             M["engine_inner"],ec,eg,.012,1,(0,.21*s,0))
    cube("Nozzle central splitter",(x,-6.502,1.30),(.463,.096,.036),M["hull_chine"],ec,eg,.012,1)
    for i in range(7):
        y = -1.27-i*.157
        cube("Intake gill recess", (s*3.103,y,1.335),(.036,.054,.177),M["engine_inner"],ec,eg,.018,1,(.33,0,0))
        cube("Intake gill lip", (s*3.145,y,1.308),(.019,.021,.171),M["gear_metal"],ec,eg,.009,1,(.33,0,0))
    for i in range(5):
        y = -3.56-i*.29
        cube("Heat shield vent", (s*3.195,y,.94),(.024,.087,.048),M["hull_dark"],ec,eg,.009,1)
    for y in (-2.77,-5.28):
        cube("Nacelle service marker",(s*3.145,y,1.46),(.02,.14,.042),M["hull_accent"],ec,eg,.009,1)
    for i in range(3):
        cube("Belly radiator", (s*(1.82+i*.19),-2.65,.55),( .052,1.29,.033),M["gear_metal"],ec,eg,.018,1)

# The wing spars turn on fore–aft trunnions. The actuator is pinned to the spar at one end.
lc, lg = P("Lights")
wc, wg = P("Wings")
wing_rigs = []
for s in (-1,1):
    side = "L" if s < 0 else "R"
    pivot = empty("WingPivot"+side,(s*3.17,-3.97,1.94),wg,wc,"ARROWS",.30)
    pivot.rotation_mode = "XYZ"
    def span(x):
        return 3.17 + (x-3.17)*2.16

    def wing(name, outline, bottom, top, material, bevel=0):
        return prism(name+side,[(s*span(x),y) for x,y in outline],bottom,top,M[material],wc,pivot,bevel)
    wing("WingSpar", [(3.12,-1.96),(3.73,-1.99),(5.69,-3.59),(5.81,-4.17),
         (5.13,-5.40),(3.60,-5.66),(3.12,-5.51)],1.84,2.03,"hull_chine",.045)
    wing("WingUpperSkin", [(3.29,-2.08),(3.74,-2.11),(5.52,-3.60),(5.60,-3.96),
         (4.23,-4.35),(3.29,-4.40)],2.007,2.117,"hull_paint",.042)
    wing("WingHingeFlap", [(3.29,-4.48),(4.13,-4.43),(5.57,-4.05),(5.68,-4.25),
         (5.06,-5.28),(3.60,-5.53),(3.29,-5.45)],2.019,2.083,"hull_panel",.024)
    wing("WingBellySkin", [(3.25,-2.09),(3.77,-2.13),(5.45,-3.66),(5.65,-4.11),
         (5.03,-5.30),(3.66,-5.52),(3.25,-5.43)],1.790,1.87,"hull_paint",.030)
    wing("WingLeadingEdge", [(3.45,-2.03),(3.78,-2.00),(5.70,-3.58),(5.79,-3.98),
         (5.62,-3.89),(5.52,-3.65)],1.90,2.068,"gear_metal",.021)
    wing("WingTipFender", [(5.47,-3.70),(5.72,-3.65),(5.85,-4.18),(5.60,-4.60),
         (5.38,-4.60),(5.61,-4.17)],1.824,2.074,"hull_dark",.033)
    for i in range(3):
        dx = .19*i
        stripe = [(4.44+dx,-3.10-dx*.67),(4.54+dx,-3.16-dx*.67),
                  (4.72+dx,-3.92-dx*.18),(4.61+dx,-3.97-dx*.18)]
        wing("Outer wing warning bars",stripe,2.116,2.122,"hull_accent")
        wing("Inner wing warning bars",stripe,1.785,1.790,"hull_accent")
    for i in range(5):
        y = -4.83+i*.18
        cube("Spoiler slot",(s*span(4.40-i*.065),y,2.085),(.221,.032,.009),M["hull_dark"],wc,pivot,.009,1,(0,0,.15*s))
    for y in (-2.68,-5.34):
        cube("Static knuckle",(s*3.025,y,1.91),(.211,.192,.16),M["hull_dark"],wc,wg,.028,1)
        cyl("Trunnion"+side,(s*3.17,y,1.94),.148,.43,M["gear_metal"],wc,wg,16,(math.pi/2,0,0))
        cyl("Rotating bearing"+side,(s*3.17,y+.27,1.94),.178,.113,M["hull_dark"],wc,pivot,16,(math.pi/2,0,0))
        cyl("Trunnion cap"+side,(s*3.17,y-.23,1.94),.106,.054,M["hull_accent"],wc,wg,12,(math.pi/2,0,0))
    for j,y in enumerate((-3.26,-4.95)):
        a = Vector((s*2.69,y,2.20))
        b = Vector((s*4.15,y,2.10))
        suffix = side+str(j)
        cyl("Hydraulic fixed pin"+suffix,a,.158,.23,M["gear_metal"],wc,wg,12,(math.pi/2,0,0))
        cyl("Hydraulic wing pin"+suffix,b,.126,.20,M["hull_dark"],wc,pivot,12,(math.pi/2,0,0))
        barrel = empty("HydraulicBarrel"+suffix,a,wg,wc)
        cyl("Actuator body"+suffix,a+Vector((0,0,.27)),.102,.54,M["hull_dark"],wc,barrel,14)
        cyl("Actuator collar"+suffix,a+Vector((0,0,.51)),.116,.078,M["hull_accent"],wc,barrel,14)
        rod = empty("HydraulicRod"+suffix,b,wg,wc)
        cyl("Piston steel"+suffix,b+Vector((0,0,.50)),.050,1,M["gear_metal"],wc,rod,16)
        wing_rigs.append((s,pivot,barrel,rod,a,b))

    nav = "light_nav_amber" if s < 0 else "light_nav_cyan"
    cube("NavLight"+side,(s*span(5.775),-4.088,1.968),(.083,.170,.039),M[nav],lc,pivot,.028,2)
    cube("Wing service lamp",(s*span(3.44),-4.83,1.783),(.10,.046,.014),M["light_nav_cyan"],lc,pivot)
    cube("Forward position lamp",(s*1.04,6.26,1.53),(.095,.137,.042),M[nav],lc,lg,.025,1,(0,0,-s*.48))
    cube("LandingLight"+side,(s*.72,6.57,1.28),(.115,.095,.036),M["light_landing"],lc,lg,.021,1,(0,0,-s*.33))
    cube("Thruster cooling louver",(s*2.51,-6.08,.746),(.21,.085,.012),M["engine_glow"],ec,eg,.01,1)
    cube("CabinStrip"+side,(s*1.42,-.8,.84),(.03,5.2,.025),M["light_cabin"],lc,lg)
beacon = prism("Beacon", [(-.83,8.362),(-.39,8.385),(-.39,8.316),(-.85,8.300)],
      -.104,.104,M["light_nav_amber"],lc,lg,.006,"X")
center_geometry(beacon,(0,-.61,8.35))
cube("TailLight",(0,-5.99,3.51),(.42,.023,.054),M["light_nav_amber"],lc,lg,.014,1)

# ------------------------------------------------------------------ Ramp (hinge empty "Ramp" = pivot at the deck sill)
rc, rg = P("Ramp")
ramp = rg
RL, RW = 2.62, 1.2
cube("RampPanel", (0, -5.96, DECK + RL / 2), (RW, 0.07, RL / 2), M["hull_paint"], rc, ramp, 0.03, 2)
cube("RampInner", (0, -5.885, DECK + RL / 2), (RW - 0.12, 0.012, RL / 2 - 0.1), M["interior_floor"], rc, ramp)
for k in range(9):
    cube(f"RampTread{k}", (0, -5.872, DECK + 0.25 + k * 0.28), (RW - 0.16, 0.008, 0.035), M["gear_metal"], rc, ramp)
for s in (-1, 1):
    cube(f"RampLight{'L' if s < 0 else 'R'}", (s * (RW - 0.08), -5.875, DECK + RL / 2), (0.025, 0.008, RL / 2 - 0.12), M["light_ramp"], rc, ramp)
cube("RampStripe", (0, -6.04, DECK + RL * 0.8), (RW - 0.1, 0.01, 0.06), M["hull_accent"], rc, ramp)
cube("RampHandle", (0,-6.046,DECK+RL-.2),(.27,.039,.043),M["hull_dark"],rc,ramp,.016,1)
for s in (-1,1):
    cube("Recessed hatch latch",(s*.906,-6.043,DECK+RL*.62),(.127,.030,.092),
         M["hull_chine"],rc,ramp,.015,1)
    cube("Latch bar",(s*.902,-6.083,DECK+RL*.62),(.090,.018,.025),M["gear_metal"],rc,ramp,.006,1)
# lit sill + door frame (static)
hg = G["Hull"]
cube("RampSill", (0, -5.78, DECK + 0.01), (RW, 0.18, 0.02), M["light_ramp"], rc, hg)
for s in (-1, 1):
    cube(f"RampFrame{'L' if s < 0 else 'R'}", (s * (RW + 0.1), -5.92, DECK + 1.32), (0.07, 0.12, 1.4), M["hull_dark"], rc, hg, 0.02, 1)
cube("RampFrameTop", (0, -5.92, DECK + 2.68), (RW + 0.17, 0.12, 0.07), M["hull_dark"], rc, hg, 0.02, 1)

ramp_actuators = []
for s in (-1,1):
    side = "L" if s < 0 else "R"
    a = Vector((s*1.37,-5.83,2.65))
    b = Vector((s*1.18,-5.89,1.46))
    barrel = empty("RampBarrel"+side,a,ROOT,rc)
    rod = empty("RampRod"+side,b,ROOT,rc)
    barrel.rotation_mode = rod.rotation_mode = "QUATERNION"
    cyl("Ramp hydraulic jacket"+side,a+Vector((0,0,.39)),.054,.78,M["hull_dark"],rc,barrel,12)
    cyl("Ramp hydraulic collar"+side,a+Vector((0,0,.738)),.063,.074,M["hull_accent"],rc,barrel,12)
    cyl("Ramp hydraulic piston"+side,b+Vector((0,0,.5)),.027,1,M["gear_metal"],rc,rod,12)
    ramp_actuators.append((barrel,rod,a,b))
    cube("Ramp clevis"+side,b,(.048,.041,.072),M["gear_metal"],rc,ramp,.010,1)

# ------------------------------------------------------------------ Gear
gc, gear = P("Gear")
for i, (x,y) in enumerate(((0,4.90),(-1.55,-3.40),(1.55,-3.40))):
    sign = 1 if i != 1 else -1
    if i == 0:
        for sign2 in (-1,1):
            a,b = Vector((sign2*.153,y-.13,.51)),Vector((.31+sign2*.095,y+.06,.108))
            axis = b-a
            cyl("Nose gear brace",(a+b)*.5,.042,axis.length,M["gear_metal"],gc,gear,12,
                axis.to_track_quat("Z","Y").to_euler())
    upper = Vector((x,y,.54))
    joint = Vector((x+sign*.20,y-.075,.269))
    ankle = Vector((x+sign*.31,y+.083,.117))
    cube(f"Gear bay{i}",(x,y,.583),(.242,.375,.070),M["engine_inner"],gc,G["Hull"],.048,1)
    for name,a,b,r,material in (
        ("Oleo barrel",upper,joint,.105,"hull_dark"),
        ("Oleo piston",joint,ankle,.062,"gear_metal"),
        ("Torque link",upper+Vector((0,-.157,0)),ankle,.037,"gear_metal"),
    ):
        axis = b-a
        cyl(name+str(i),(a+b)*.5,r,axis.length,M[material],gc,gear,12,axis.to_track_quat("Z","Y").to_euler())
    cyl("Knuckle"+str(i),joint,.083,.216,M["gear_metal"],gc,gear,12,(math.pi/2,0,0))
    cx,cy = ankle.x,ankle.y
    skid = [(cx+u,cy+v) for u,v in ((-.24,-.27),(.21,-.28),(.29,-.15),(.27,.23),
                                   (.18,.39),(-.22,.36),(-.29,.18))]
    prism("Armored skid pad"+str(i),skid,.0,.107,M["hull_chine"],gc,gear,.029)
    cube("Skid wear plate"+str(i),(cx,cy,.109),(.153,.175,.017),M["gear_metal"],gc,gear,.020,1)
    cube(f"GearDoor{i}",(x-sign*.19,y,.504),(.055,.312,.019),M["hull_panel"],gc,gear,.020,1,(0,.19*sign,0))

# ------------------------------------------------------------------ Cabin interior
cc, cg = P("Cabin")
seat_mesh = {}


def seat(name, loc, parent, c, pilot=False):
    x, y, z = loc
    if pilot in seat_mesh:
        o = bpy.data.objects.new(name, seat_mesh[pilot])
        c.objects.link(o)
        o.location = (x, y, z + 0.17)
        setparent(o, parent)
        return o
    k = 1.15 if pilot else 1.0
    parts = []
    parts.append(cube(f"{name}_base", (x, y, z + 0.17), (0.12, 0.2, 0.17), M["interior_trim"], None, None, 0, 1))
    parts.append(cube(f"{name}_pad", (x, y + 0.02, z + 0.40), (0.26 * k, 0.26 * k, 0.065), M["seat_fabric"], None, None, 0.045, 1))
    back = cube(f"{name}_back", (x, y - 0.25 * k, z + 0.8), (0.25 * k, 0.07, 0.38 * k), M["seat_fabric"], None, None, 0.04, 1, (-0.12, 0, 0))
    parts.append(back)
    parts.append(cube(f"{name}_head", (x, y - 0.29 * k, z + 1.28), (0.14, 0.055, 0.1), M["seat_fabric"], None, None, 0, 1, (-0.12, 0, 0)))
    parts.append(cube(f"{name}_trim", (x, y - 0.325 * k, z + 0.8), (0.04, 0.012, 0.36 * k), M["seat_trim"], None, None, 0, 1, (-0.12, 0, 0)))
    for sx in (-1, 1):
        parts.append(cube(f"{name}_arm{sx}", (x + sx * 0.3 * k, y + 0.02, z + 0.55), (0.03, 0.2, 0.025), M["interior_trim"], None, None, 0, 1))
    for o in parts:
        apply_modifiers(o)
    o = join(parts, name)
    to_coll(o, c)
    setparent(o, parent)
    seat_mesh[pilot] = o.data
    return o


SEAT_ROWS = [-4.0, -2.7, -1.4, -0.1]
for i, ry in enumerate(SEAT_ROWS):
    for sx in (-1, 1):
        seat(f"Seat_Pax_{i + 1}{'L' if sx < 0 else 'R'}", (sx * 1.1, ry, DECK), cg, cc)
# floor deck + aisle lighting
cube("FloorDeck", (0, -1.7, DECK - 0.04), (1.62, 3.9, 0.04), M["interior_floor"], cc, cg, 0.01, 1)
cube("CockpitDeck", (0, 3.18, DECK - 0.032), (1.18, 1.27, 0.032), M["interior_floor"], C["Cockpit"], G["Cockpit"])
for s in (-1, 1):
    cube(f"AisleLight{'L' if s < 0 else 'R'}", (s * 0.4, -1.8, DECK + 0.005), (0.015, 3.6, 0.004), M["light_cabin"], lc, lg)
# ceiling panels + overhead bins
cube("CeilingPanel", (0, -1.6, 3.325), (1.3, 4.0, 0.04), M["interior_ceiling"], cc, cg, 0.02, 1)
for i, ly in enumerate((-4.2, -2.6, -1.0, 0.6)):
    for s in (-1, 1):
        cube(f"CeilingLight{i}_{s}", (s * 0.44, ly, 3.28), (0.085, 0.39, 0.013), M["light_cabin"], lc, lg)
for s in (-1, 1):
    side = "L" if s < 0 else "R"
    cube(f"OverheadBins{side}", (s * 1.34, -2.05, 3.0), (0.4, 2.58, 0.2),
         M["interior_wall"], cc, cg, 0.045, 1)
    for i, ry in enumerate(SEAT_ROWS):
        if i:
            cube(f"OverheadBinSeam{side}{i}", (s * .939, ry-.65, 3.01), (0.006, 0.013, 0.15),
                 M["interior_trim"], cc, cg)
        cube(f"OverheadBinLatch{side}{i}", (s * 0.96, ry, 2.9), (0.012, 0.35, 0.02), M["seat_trim"], cc, cg)
        cube(f"ReadingLight{side}{i}", (s * 1.0, ry - 0.2, 2.78), (0.04, 0.04, 0.012), M["light_cabin"], lc, lg)
    for i, y in enumerate((-4.67,-3.36,-2.05,-.76,.66,1.96)):
        prism("Cabin structural frame",[(y-.082,.78),(y+.082,.78),(y+.082,2.78),
              (y+.018,3.17),(y-.082,3.17)],min(s*1.79,s*1.68),max(s*1.79,s*1.68),
              M["interior_trim"],cc,cg,.017,"X")
    # wall panels / window surrounds + sills
    cube(f"WallPanel{side}", (s * 1.72, -1.8, 1.0), (0.03, 3.9, 0.22), M["interior_trim"], cc, cg, 0.02, 1)
    for i, wy in enumerate(WIN_Y):
        cube(f"WindowSill{side}{i}", (s * 1.68, wy, 1.53), (0.07, 0.5, 0.02), M["interior_trim"], cc, cg)
        cube(f"WindowLight{side}{i}", (s * 1.7, wy, 2.5), (0.015, 0.45, 0.012), M["light_cabin"], lc, lg)
# bulkhead + cockpit doorway at y = 2.3
for s in (-1, 1):
    cube(f"Bulkhead{'L' if s < 0 else 'R'}", (s * 1.17, 2.3, 2.05), (0.58, 0.07, 1.4), M["interior_wall"], cc, cg, 0.02, 1)
    cube(f"DoorJamb{'L' if s < 0 else 'R'}", (s * 0.62, 2.3, 2.05), (0.04, 0.09, 1.4), M["hull_accent"], cc, cg)
cube("BulkheadTop", (0, 2.3, 3.2), (0.65, 0.07, 0.28), M["interior_wall"], cc, cg, 0.02, 1)
cube("DoorLight", (0, 2.22, 2.89), (0.55, 0.01, 0.015), M["light_ramp"], lc, lg)
# rear cargo net + status display above the ramp
cube("Recessed ramp status housing", (0,-5.39,3.02),(.55,.067,.114),M["hull_dark"],cc,cg,.038,2)
for i in range(5):
    cube("Ramp lock indicator",(i*.149-.30,-5.463,3.031),(.048,.007,.020),M["light_ramp"],cc,cg,.008,1)
cube("SafetyPlacard", (-1.6, -4.6, 2.3), (0.012, 0.18, 0.12), M["screen_cyan"], cc, cg)

# ------------------------------------------------------------------ Cockpit
kc, kg = P("Cockpit")


def screen(name, loc, size, color, rotation=(0, 0, 0), variant=0):
    material = M[color].copy()
    material.name = "screen_" + name.removeprefix("Screen_").lower()
    width, height = 96, 48
    image = bpy.data.images.new(name + " instruments", width, height)
    palette = tuple(M[color].node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value)[:3]
    pixels = []
    for y in range(height):
        for x in range(width):
            grid = (x % 12 == 0 or y % 9 == 0) and 5 < x < 91 and 5 < y < 39
            circle = abs(math.hypot(x-26,y-23)-13)<.65 and variant%3==0
            trace = 43<x<89 and abs(y-22-5*math.sin(x*.17+variant))<1.15 and variant!=2
            bars = variant==2 and 21<x<78 and x%8<4 and 13<y<22+(x*7%13)
            marks = bars or (y in (7,42) and (8<x<39 or 67<x<87)) or (x<17 and 10<y<34 and y%4==0)
            brightness = .85 if circle or trace or marks else .13 if grid else .025
            pixels.extend((*[.02 + brightness * v for v in palette], 1))
    image.pixels.foreach_set(pixels)
    image.pack()
    nodes = material.node_tree.nodes
    image_node = nodes.new("ShaderNodeTexImage")
    image_node.image = image
    material.node_tree.links.new(image_node.outputs["Color"], nodes["Principled BSDF"].inputs["Emission Color"])
    nodes["Principled BSDF"].inputs["Base Color"].default_value = (.007, .012, .018, 1)
    nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.35
    bpy.ops.mesh.primitive_plane_add(size=2, location=loc, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    for v in obj.data.vertices:
        v.co.x *= size[0]
        v.co.y *= size[1]
    finish(obj, material, kc, kg, smooth=False)


for s, nm in ((-1, "Pilot"), (1, "CoPilot")):
    seat(f"Seat_{nm}", (s * 0.62, 3.55, DECK), kg, kc, pilot=True)
# dash console (angled), glare shield and screens
cube("DashConsole", (0, 5.05, 1.35), (1.08, 0.5, 0.42), M["console_body"], kc, kg, 0.06, 1, (0.55, 0, 0))
prism("Anti-glare coaming",[(-1.10,4.81),(-.84,4.68),(.82,4.68),(1.10,4.85),
       (.81,5.57),(-.81,5.57)],1.76,1.84,M["engine_inner"],kc,kg,.047)
prism("Forward anti-glare binnacle",[(-.96,5.15),(.96,5.15),(.61,6.50),
       (.44,6.72),(-.44,6.72),(-.61,6.50)],1.65,1.91,M["engine_inner"],kc,kg,.048)
for x in (-.62,.62):
    cube("HUD combiner", (x,5.085,1.987),(.225,.009,.124),M["glass_canopy"],kc,kg,.012,1,(-.27,0,0))
    cube("HUD projector hood",(x,5.10,1.819),(.242,.075,.022),M["hull_dark"],kc,kg,.018,1)
    hud = mat("HUD pitch ladder",(.04,.64,.8),emit=(.025,.56,.75),strength=1.8)
    for j in (-2,-1,0,1,2):
        z = 1.985+j*.043
        y = 5.072+(z-1.985)*.277
        for sx in (-1,1):
            cube("HUD ladder tick",(x+sx*.076,y,z),(.040 if j%2==0 else .026,.001,.0019),hud,kc,kg)
    cube("HUD horizon pip",(x,5.072,1.985),(.008,.001,.002),hud,kc,kg)
    for i in range(9):
        cube("Dash mode switch",(x+(i-4)*.050,4.509,1.55),(.012,.012,.007),
             M["light_ramp" if i%3==0 else "gear_metal"],kc,kg,.003,1,(.85,0,0))
scr = [(-0.72, "screen_cyan"), (-0.24, "screen_dark"), (0.24, "screen_amber"), (0.72, "screen_cyan")]
for i, (sx, mn) in enumerate(scr):
    rot = (1.07, 0, 0)
    cube(f"ScreenFrame{i}", (sx, 4.716, 1.605), (0.226, 0.165, 0.02), M["hull_dark"], kc, kg, 0, 0, rot)
    screen(f"Screen_Dash{i}", (sx, 4.692, 1.618), (0.201, 0.14), mn, rot, i)
# centre pedestal (throttles + small screens)
cube("Pedestal", (0, 3.9, 1.0), (0.2, 0.62, 0.28), M["console_body"], kc, kg, 0.04, 2)
for i in range(3):
    cyl(f"Throttle{i}", (-0.155 + i * 0.07, 3.67, 1.38), 0.016, 0.22, M["gear_metal"], kc, kg, 8, (0.3, 0, 0))
    sphere(f"ThrottleKnob{i}", (-0.155 + i * 0.07, 3.63, 1.5), (0.03, 0.03, 0.03), M["seat_trim"], kc, kg, 8, 5)
screen("Screen_Nav", (0, 4.15, 1.289), (0.15, 0.2), "screen_magenta", variant=4)
for i in range(6):
    cube(f"PedestalLed{i}", (-0.12 + i * 0.048, 3.78, 1.285), (0.012, 0.012, 0.005), M["led_green" if i % 2 else "led_red"], kc, kg)
# yokes (column + wheel with two grips) and rudder pedals
for s, nm in ((-1, "Pilot"), (1, "CoPilot")):
    x = s * 0.62
    cyl(f"Yoke{nm}Column", (x, 4.40, 1.53), 0.041, 0.52, M["hull_dark"], kc, kg, 10, (1.18, 0, 0))
    cube(f"Yoke{nm}Bar", (x, 4.177, 1.57), (.20,.038,.032), M["hull_dark"],kc,kg,.020,2)
    cube(f"Yoke{nm}Hub", (x,4.155,1.592),(.107,.034,.047), M["console_body"],kc,kg,.022,2)
    cube(f"Yoke{nm}Trim", (x,4.117,1.603),(.042,.006,.011),M["light_ramp"],kc,kg,.005,1)
    for gx in (-1, 1):
        cyl(f"Yoke{nm}Grip{gx}", (x + gx * 0.2, 4.186, 1.625), 0.037, 0.13, M["seat_fabric"], kc, kg, 12)
    cube(f"Pedals{nm}", (x, 4.28, 0.80), (0.2, 0.07, 0.03), M["gear_metal"], kc, kg, 0.01, 1, (0.5, 0, 0))
# overhead panel with switch rows
cube("OverheadPanel", (0, 4.25, 3.04), (0.52, 0.62, 0.046), M["console_body"], kc, kg, 0.025, 1, (-0.19, 0, 0))
sw_dark, sw_led = [], []
for r in range(3):
    for k in range(10):
        sx, sy = -0.44 + k * 0.097, 4.23 + r * 0.23
        o = cube(f"sw{r}_{k}", (sx, sy, 2.98 - (sy - 4.25) * 0.19), (0.014, 0.014, 0.014), M["led_green"] if (r + k) % 3 == 0 else M["seat_trim"] if (r + k) % 5 == 0 else M["gear_metal"], None, None)
        (sw_led if (r + k) % 3 == 0 or (r + k) % 5 == 0 else sw_dark).append(o)
for lst, nm, mm in ((sw_dark, "OverheadSwitches", M["gear_metal"]), (sw_led, "OverheadLeds", M["led_overhead"])):
    if lst:
        o = join(lst, nm)
        o.data.materials.clear()
        o.data.materials.append(mm)
        to_coll(o, kc)
        setparent(o, kg)
screen("Screen_Overhead", (0, 3.93, 2.991), (0.28, 0.11), "screen_cyan", (math.pi - 0.19, 0, 0), 5)
# side consoles
for s in (-1, 1):
    cube(f"SideConsole{'L' if s < 0 else 'R'}", (s * 1.2, 4.2, 1.1), (0.14, 0.85, 0.3), M["console_body"], kc, kg, 0.04, 2)
    screen(f"Screen_Side{'L' if s < 0 else 'R'}", (s * 1.2, 4.2, 1.406), (0.10, 0.31), "screen_amber" if s < 0 else "screen_cyan", variant=6)
cube("CockpitCeiling", (0, 3.19, 3.15), (0.86, 0.42, 0.033), M["interior_ceiling"], kc, kg, 0.02, 1, (-0.12, 0, 0))

# ------------------------------------------------------------------ Anchors (empties; read by the game and by the cinematics tools)
ac, ag = P("Anchors")
ANCH = {
    "PilotSeat": (-0.62, 3.55, DECK + 0.46),
    "CoPilotSeat": (0.62, 3.55, DECK + 0.46),
    "CamSeat": (-1.1, -1.46, DECK + 1.2),
    "CamCopilot": (0.62, 3.55, DECK + 1.2),
    "ExitSeatRise": (0.62, 3.55, DECK + 1.65),
    "ExitStand": (0.62, 2.65, DECK + 1.65),
    "ExitCockpitDoor": (0, 2.3, DECK + 1.65),
    "ExitAisle": (0, -1.0, DECK + 1.65),
    "ExitRearDoor": (0, -5.70, DECK + 1.65),
    "ExitRampHinge": (0, -6.03, DECK + .087 + 1.65),
    "ExitRampTip": (0, -8.46, .183 + 1.65),
    "ExitRampFoot": (0, -8.50, 1.68),
    "CamCockpit": (0.0, 3.70, DECK + 1.65),
    "CamStand": (0.0, -1.0, DECK + 1.65),
    "CamRampTop": (0, -5.70, DECK + 1.65),
    "CamRampBottom": (0, -8.50, 1.68),
    "Light_Cabin": (0, -1.6, 3.12),
    "Light_Cockpit": (0, 4.3, 2.58),
    "Light_Ramp": (0, -6.3, 1.6),
    "Light_Landing": (0, 6.67, 1.3),
}
for n, p in ANCH.items():
    empty(n, p, ag, ac, "SPHERE", 0.12)

# ------------------------------------------------------------------ animation clips (NLA track = glTF clip name)
sc = bpy.context.scene
F = 24


FOLDED = 78
# Lock release, main hydraulic sweep, overtravel and damper settle.
wing_angles = {
    "WingsFold": [(0,0),(4,-.6),(10,2),(19,13),(40,59),(50,75),(55,79.8),(61,77.6),(67,FOLDED)],
    "WingsDeploy": [(0,FOLDED),(4,78.6),(10,76),(19,65),(40,19),(50,3),(55,-1.8),(61,.4),(67,0)],
}


def hydraulic_pose(s, pivot, barrel, rod, a, b, degrees):
    angle = math.radians(-s*degrees)
    pin = pivot.location + Matrix.Rotation(angle,3,"Y") @ (b-pivot.location)
    axis = pin-a
    barrel.rotation_mode = rod.rotation_mode = "QUATERNION"
    return (angle, axis.to_track_quat("Z","Y"), pin, (-axis).to_track_quat("Z","Y"),
            (1,1,axis.length-.40))


for name, stops in wing_angles.items():
    poses = []
    for index, ((f0,d0),(f1,d1)) in enumerate(zip(stops, stops[1:])):
        span = f1-f0
        slope = (d1-d0)/span
        prev = (d0-stops[index-1][1])/(f0-stops[index-1][0]) if index else 0
        after = (stops[index+2][1]-d1)/(stops[index+2][0]-f1) if index+2 < len(stops) else 0
        tangent0,tangent1 = [2*d*slope/(d+slope) if d*slope > 0 else 0 for d in (prev,after)]
        for f in range(f0,f1):
            u = (f-f0)/span
            angle = d0+(d1-d0)*u*u*(3-2*u)+span*u*(1-u)*(tangent0*(1-u)-tangent1*u)
            poses.append((f+1,angle))
    poses.append((stops[-1][0]+1,stops[-1][1]))
    for s, pivot, barrel, rod, a, b in wing_rigs:
        keyframes = [hydraulic_pose(s,pivot,barrel,rod,a,b,deg) for _,deg in poses]
        if barrel.name.endswith("0"):
            clip(pivot,name,[(f,{("rotation_euler",1): values[0]}) for (f,_),values in zip(poses,keyframes)])
        clip(barrel,name,[(f,{("rotation_quaternion",None): values[1]}) for (f,_),values in zip(poses,keyframes)])
        clip(rod,name,[(f,{("location",None): values[2],("rotation_quaternion",None): values[3],
                            ("scale",None): values[4]}) for (f,_),values in zip(poses,keyframes)])

for s,pivot,barrel,rod,a,b in wing_rigs:
    angle, barrel_q, tip, rod_q, scale = hydraulic_pose(s,pivot,barrel,rod,a,b,FOLDED)
    pivot.rotation_euler.y, barrel.rotation_quaternion = angle,barrel_q
    rod.location, rod.rotation_quaternion, rod.scale = tip,rod_q,scale

ramp.rotation_mode = "XYZ"
OPEN = math.radians(104)
ramp_angles = {
    "RampOpen": [(1,0),(5,0),(9,.16),(21,1.21),(30,OPEN-.21),(37,OPEN-.03),(43,OPEN)],
    "RampClose": [(1,OPEN),(5,OPEN),(15,1.21),(24,.16),(30,0)],
}
for name, stops in ramp_angles.items():
    # Export whole frames; optimize_acceptance retimes these takes to exactly
    # 1.30s because Blender's forced glTF sampler truncates fractional frames.
    span = stops[-1][0]-1
    stops = [(1+(f-1)/span*31,a) for f,a in stops]
    clip(ramp,name,[(f,{("rotation_euler",0):a}) for f,a in stops])
    curve = ramp.animation_data.nla_tracks[name].strips[0].action.fcurves[0]
    for barrel,rod,a,b in ramp_actuators:
        piv = ramp.location.copy()
        barrel_frames, rod_frames = [], []
        for f in range(1,33):
            pin = piv + Matrix.Rotation(curve.evaluate(f),3,"X") @ (b-piv)
            d = pin-a
            barrel_frames.append((f,{("rotation_quaternion",None):d.to_track_quat("Z","Y")}))
            rod_frames.append((f,{("location",None):pin,("rotation_quaternion",None):(-d).to_track_quat("Z","Y"),
                                  ("scale",2):d.length-.64}))
        clip(barrel,name,barrel_frames)
        clip(rod,name,rod_frames)
ramp.rotation_euler = (0,0,0)
gear.rotation_mode = "XYZ"
gear.scale = (1, 1, 0.03)
clip(gear, "GearDown", [(1, {("scale", 2): 0.03}), (16, {("scale", 2): 0.94}), (25, {("scale", 2): 1.0})])
gear.scale = (1, 1, 1)
clip(gear, "GearUp", [(1, {("scale", 2): 1.0}), (9, {("scale", 2): 0.91}), (25, {("scale", 2): 0.03})])
gear.scale = (1, 1, 1)
ROOT.rotation_mode = "XYZ"
clip(ROOT, "Hover", [(1, {("location", 2): 0.0, ("rotation_euler", 0): 0.0, ("rotation_euler", 1): 0.0}),
                     (49, {("location", 2): 0.14, ("rotation_euler", 0): 0.012, ("rotation_euler", 1): -0.01}),
                     (97, {("location", 2): 0.0, ("rotation_euler", 0): 0.0, ("rotation_euler", 1): 0.0}),
                     (145, {("location", 2): -0.1, ("rotation_euler", 0): -0.01, ("rotation_euler", 1): 0.01}),
                     (193, {("location", 2): 0.0, ("rotation_euler", 0): 0.0, ("rotation_euler", 1): 0.0})], loop=True)
ROOT.location = (0, 0, 0)
ROOT.rotation_euler = (0, 0, 0)
clip(cg, "CabinShake", [(1, {("location", None): (0, 0, 0)}),
    (9, {("location", None): (.005, 0, .008)}), (17, {("location", None): (-.006, 0, -.005)}),
    (25, {("location", None): (0, 0, 0)})], loop=True)
for side in ("L", "R"):
    g = bpy.data.objects[f"EngineGlow{side}"]
    clip(g, "EngineGlow", [(1, {("scale", 0): 1.0, ("scale", 2): 1.0}), (13, {("scale", 0): 1.14, ("scale", 2): 1.0}), (25, {("scale", 0): 1.0, ("scale", 2): 1.0})], loop=True)
    g.scale = (1, 1, 1)
    thrust = bpy.data.objects[f"Thrust{side}"]
    clip(thrust, "EngineSpool", [(1, {("scale", 1): .035}), (12, {("scale", 1): .25}),
        (26, {("scale", 1): .9}), (34, {("scale", 1): 1.08}), (43, {("scale", 1): 1.0})])
    thrust.scale.y = .035
for nm, ph in (("NavLightL", 0), ("NavLightR", 12), ("Beacon", 24)):
    o = bpy.data.objects[nm]
    clip(o, "NavBlink", [(1, {("scale", 0): 1.0, ("scale", 1): 1.0, ("scale", 2): 1.0}), (6 + ph % 24, {("scale", 0): 1.0, ("scale", 1): 1.0, ("scale", 2): 1.0}),
                         (9 + ph % 24, {("scale", 0): 0.01, ("scale", 1): 0.01, ("scale", 2): 0.01}), (30 + ph % 24, {("scale", 0): 0.01, ("scale", 1): 0.01, ("scale", 2): 0.01}),
                         (33 + ph % 24, {("scale", 0): 1.0, ("scale", 1): 1.0, ("scale", 2): 1.0}), (60, {("scale", 0): 1.0, ("scale", 1): 1.0, ("scale", 2): 1.0})], loop=True)
    o.scale = (1, 1, 1)

bool_diff(hull, cutters)
sc.frame_start, sc.frame_end = 1, 193
mute_clips()
sc.frame_set(1)

# ------------------------------------------------------------------ outputs
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    shots = {
        "ext34": ((11, 14, 6), (0, 0, 2), 35),
        "extrear": ((6, -14, 3.5), (0, -2, 1.8), 35),
        "top": ((0, 0, 22), (0, 0.5, 0), 40),
        "cabin": ((-1.1, -5.2, 2.5), (0.3, 3, 1.8), 24),
        "cockpit": ((0.0, 2.0, 2.4), (0, 5.5, 1.6), 28),
        "cockpit2": ((-1.0, 2.6, 2.8), (0.6, 5.5, 1.6), 22),
    }
    for nm, (loc, look, lens) in shots.items():
        preview_render(os.path.join(PREVIEW, nm + ".png"), loc, look, lens)
    cam = bpy.data.objects.get("_PreviewCam")
    if cam:
        bpy.data.objects.remove(cam)
for o in list(bpy.data.objects):
    if o.name.startswith("_PreviewCam"):
        bpy.data.objects.remove(o)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(BLEND_OUT), compress=True)

# Apply hull cuts once and batch small static pieces before sampling NLA.
from collections import defaultdict

batches = defaultdict(list)
for obj in list(sc.objects):
    if obj.type != "MESH" or obj.hide_get():
        continue
    for modifier in list(obj.modifiers):
        if modifier.type == "BEVEL":
            if modifier.width <= .04:
                obj.modifiers.remove(modifier)
            else:
                modifier.segments = 1
    if obj.modifiers:
        apply_modifiers(obj)
    if obj == hull:
        # Collapse coplanar Boolean subdivisions, retaining the dense, robust
        # cutter above and every real shoulder/window/material boundary.
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.dissolve_limit(bm, angle_limit=.001, verts=list(bm.verts),
                                edges=list(bm.edges), delimit={"MATERIAL", "NORMAL"})
        bm.to_mesh(obj.data)
        bm.free()
    if (not obj.animation_data and obj.parent and len(obj.data.materials) == 1
        and not obj.name.startswith(("Screen_", "Glass_", "Flame"))):
        batches[obj.parent, obj.data.materials[0]].append(obj)
for (parent, material), parts in batches.items():
    if len(parts) > 1:
        join(parts, f"{parent.name}_{material.name}")
export_glb(os.path.abspath(GLB_OUT))
print("SHUTTLE DONE", BLEND_OUT, GLB_OUT)
