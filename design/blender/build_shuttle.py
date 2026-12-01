"""W.LI-01 crew shuttle, v5: hollow hull with a real cockpit + passenger cabin. Blender 4.2, headless.

  Blender -b --factory-startup -P design/blender/build_shuttle.py -- \
      design/blender/shuttle.blend public/models/shuttle.glb [preview_dir]

Layout (metres, Blender axes: +X right, +Y nose, +Z up; ground = Z 0, cabin deck = Z 0.72)
  length  -6.0 (tail) .. +6.94 (nose)     hull width 4.4      height 0.45 .. 3.95
  cabin   y -5.6 .. 2.3  (4 rows x 2 seats, side windows)     cockpit y 2.3 .. 6.6 (2 seats, dash, canopy)
Collections / glTF group nodes: Hull Cockpit Cabin Ramp Gear Engines Lights Anchors
Animated nodes: Ramp, Gear, Shuttle, Engines, Cabin, EngineGlowL/R and the navigation lamps.
Opening anchors: CamSeat, CamRampTop, CamRampBottom, CamCockpit, PilotSeat and Light_*.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bl_common import *  # noqa

ARGS = sys.argv[sys.argv.index("--") + 1:]
BLEND_OUT, GLB_OUT = ARGS[0], ARGS[1]
PREVIEW = ARGS[2] if len(ARGS) > 2 else None

DECK = 0.72
reset()

# ------------------------------------------------------------------ materials (named by role)
M = {
    "hull_paint": mat("hull_paint", (0.56, 0.62, 0.68), 0.42, 0.33),
    "hull_dark": mat("hull_dark", (0.07, 0.08, 0.1), 0.65, 0.42),
    "hull_accent": mat("hull_accent", (0.95, 0.5, 0.06), 0.25, 0.4),
    "panel_line": mat("panel_line", (0.015, 0.018, 0.025), 0.4, 0.6),
    "gear_metal": mat("gear_metal", (0.34, 0.36, 0.4), 0.9, 0.3),
    "glass_canopy": mat("glass_canopy", (0.06, 0.18, 0.26), 0.2, 0.04, emit=(0.05, 0.25, 0.4), strength=0.15, alpha=0.2),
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
    "screen_magenta": mat("screen_magenta", (1.0, 0.2, 0.8), 0, 0.3, emit=(1.0, 0.17, 0.84), strength=2.6),
    "screen_dark": mat("screen_dark", (0.01, 0.03, 0.05), 0.5, 0.2, emit=(0.0, 0.12, 0.18), strength=0.6),
    "led_green": mat("led_green", (0.1, 1.0, 0.35), 0, 0.4, emit=(0.1, 1.0, 0.35), strength=4),
    "led_red": mat("led_red", (1.0, 0.1, 0.1), 0, 0.4, emit=(1.0, 0.08, 0.08), strength=4),
    "light_nav_red": mat("light_nav_red", (1, 0.1, 0.1), 0, 0.4, emit=(1, 0.05, 0.05), strength=9),
    "light_nav_green": mat("light_nav_green", (0.1, 1, 0.3), 0, 0.4, emit=(0.1, 1, 0.3), strength=9),
    "light_landing": mat("light_landing", (1, 0.97, 0.9), 0, 0.3, emit=(1, 0.96, 0.88), strength=14),
    "light_cabin": mat("light_cabin", (1, 0.9, 0.78), 0, 0.4, emit=(1.0, 0.86, 0.66), strength=3.5),
    "light_ramp": mat("light_ramp", (1.0, 0.7, 0.2), 0, 0.4, emit=(1.0, 0.62, 0.1), strength=5),
    "light_underglow": mat("light_underglow", (1, 0.2, 0.85), 0, 0.4, emit=(1, 0.17, 0.84), strength=4),
    "engine_glow": mat("engine_glow", (0.1, 0.9, 1.0), 0, 0.4, emit=(0.0, 0.9, 1.0), strength=10),
    "engine_flame": mat("engine_flame", (0.2, 0.8, 1.0), 0, 0.4, emit=(0.1, 0.8, 1.0), strength=3, alpha=0.23),
    "engine_inner": mat("engine_inner", (0.02, 0.02, 0.03), 0.9, 0.3),
}

# ------------------------------------------------------------------ collections + group nodes
ROOT = empty("Shuttle", (0, 0, 0), display="ARROWS", size=1.0)
C = {n: coll(n) for n in ("Hull", "Cockpit", "Cabin", "Ramp", "Gear", "Engines", "Lights", "Anchors")}
CUT = coll("_Cutters")
G = {n: empty(n, (0, 0, 0), ROOT, C[n], size=0.3) for n in C if n not in ("Ramp", "Gear")}
# Ramp and Gear are the animated pivots themselves (hinge at the deck sill / belly), so the group node IS the pivot
G["Ramp"] = empty("Ramp", (0, -5.96, DECK), ROOT, C["Ramp"], "ARROWS", 0.4)
G["Gear"] = empty("Gear", (0, 0, 0.52), ROOT, C["Gear"], "ARROWS", 0.4)


def P(name):  # (collection, parent) pair
    return C[name], G[name]


# ------------------------------------------------------------------ hull loft
OUTER = [  # y, half-width, z-bottom, z-top, squareness
    (-6.0, 1.95, 0.55, 3.55, 3.4),
    (-5.0, 2.15, 0.48, 3.85, 3.1),
    (-1.0, 2.2, 0.45, 3.98, 3.0),
    (2.0, 2.15, 0.47, 3.92, 3.0),
    (4.0, 1.78, 0.62, 3.52, 2.9),
    (5.45, 1.22, 0.85, 2.87, 2.7),
    (6.32, 0.68, 1.08, 2.37, 2.5),
    (6.94, 0.26, 1.36, 1.92, 2.3),
]
CAVITY = [
    (-5.75, 1.62, DECK - 0.02, 3.2, 4.0),
    (-5.0, 1.74, DECK - 0.02, 3.34, 4.0),
    (-1.0, 1.80, DECK - 0.02, 3.5, 4.0),
    (2.0, 1.74, DECK - 0.02, 3.42, 3.8),
    (3.8, 1.42, DECK - 0.02, 3.12, 3.6),
    (5.25, 0.98, 0.84, 2.61, 3.2),
    (6.12, 0.5, 1.02, 2.24, 2.8),
    (6.60, 0.22, 1.25, 1.91, 2.5),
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
    rings = []
    for i in range(n):
        y = y0 + (y1 - y0) * i / (n - 1)
        rings.append([bm.verts.new(p) for p in ring(tab, y, seg, scale)])
    for i in range(n - 1):
        for k in range(seg):
            a, b = rings[i][k], rings[i][(k + 1) % seg]
            c, d = rings[i + 1][(k + 1) % seg], rings[i + 1][k]
            bm.faces.new((a, b, c, d))
    if cap:
        bm.faces.new(rings[0])
        bm.faces.new(list(reversed(rings[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm)


def band(name, tab, y0, y1, scale=1.0045, th0=0.0, th1=2 * math.pi, seg=32, rings_n=2):
    """Thin ribbon that hugs the hull (panel lines, accent stripes)."""
    bm = bmesh.new()
    rs = []
    for i in range(rings_n):
        y = y0 + (y1 - y0) * i / (rings_n - 1)
        rs.append([bm.verts.new(p) for p in ring(tab, y, seg, scale, th0, th1)])
    full = th1 - th0 >= 2 * math.pi - 1e-6
    for i in range(rings_n - 1):
        for k in range(seg if full else seg):
            a, b = rs[i][k], rs[i][(k + 1) % len(rs[i])]
            c, d = rs[i + 1][(k + 1) % len(rs[i])], rs[i + 1][k]
            if not full and k + 1 >= len(rs[i]):
                continue
            bm.faces.new((a, b, c, d))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm)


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
hull = loft("HullShell", OUTER, -6.0, 6.94, 0.58, 24)
hull.data.materials.append(M["hull_paint"])
finish(hull, None, cH, gH, 0.0, 0, True)

cavity = loft("Cut_Cavity", CAVITY, -5.75, 6.6, 0.69, 20)
cavity.data.materials.append(M["interior_wall"])


def cutbox(name, loc, half, rot=(0, 0, 0), mat_=None, bevel=0.0):
    o = cube(name, loc, half, mat_ or M["interior_trim"], None, None, bevel, 1, rot)
    return o


cutters = [cavity]
WIN_Y = [-4.0, -2.7, -1.4, -0.1]
for s in (-1, 1):
    for i, wy in enumerate(WIN_Y):
        cutters.append(cutbox(f"Cut_Window{'L' if s < 0 else 'R'}{i}", (s * 2.1, wy, 2.0), (0.7, 0.4, 0.46), mat_=M["interior_trim"], bevel=0.12))
    cutters.append(cutbox(f"Cut_CockpitWindow{'L' if s < 0 else 'R'}", (s * 1.55, 3.6, 2.45), (0.5, 0.6, 0.38), (0, 0, 0.15 * s), M["interior_trim"], 0.08))
# The glass sits on the same swept surface as its shell cut.
def windscreen(name, low_angle, high_angle):
    bm = bmesh.new()
    width_steps, length_steps = 8, 8
    start, end = 3.65, 6.66
    skins = []
    for scale in (.64, 1.23):
        layers = []
        for row in range(length_steps + 1):
            v = row / length_steps
            y = start + v * (end - start)
            edge = .12 * (2*v-1)**4
            layers.append([bm.verts.new(p) for p in ring(
                OUTER, y, width_steps, scale, low_angle + edge, high_angle - edge)])
        skins.append(layers)
        for a, b in zip(layers, layers[1:]):
            for col in range(width_steps):
                bm.faces.new((a[col], a[col+1], b[col+1], b[col]))
    inner, outer = skins
    perimeter = [(0,i) for i in range(width_steps + 1)]
    perimeter += [(i,width_steps) for i in range(1,length_steps + 1)]
    perimeter += [(length_steps,i) for i in reversed(range(width_steps))]
    perimeter += [(i,0) for i in reversed(range(1,length_steps))]
    for (r,c), (j,k) in zip(perimeter, perimeter[1:] + perimeter[:1]):
        bm.faces.new((inner[r][c], outer[r][c], outer[j][k], inner[j][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    cutter = mesh_obj("Cut_Canopy" + name, bm)
    cutter.data.materials.append(M["interior_trim"])

    bm = bmesh.new()
    rows = []
    for row in range(length_steps + 1):
        v = row / length_steps
        y = start - .035 + v * (end - start + .07)
        edge = .12 * (2*v-1)**4 - .028
        rows.append([bm.verts.new(p) for p in ring(
            OUTER, y, width_steps, 1.005, low_angle + edge, high_angle - edge)])
    for a, b in zip(rows, rows[1:]):
        for col in range(width_steps):
            bm.faces.new((a[col], a[col+1], b[col+1], b[col]))
    glass = mesh_obj("Glass_Canopy" + name, bm)
    finish(glass, M["glass_canopy"], C["Cockpit"], G["Cockpit"])
    return cutter


cutters.extend((windscreen("Port", 1.62, 3.11), windscreen("Starboard", .03, 1.52)))
cutters.append(cutbox("Cut_RampOpening", (0, -5.95, 2.0), (1.28, 0.5, 1.28 + 0.0), (0, 0, 0), M["interior_trim"], 0.06))
cutters[-1].location.z = DECK + 1.28
bool_diff(hull, cutters)

# ---- panel lines + accent stripes (ribbons hugging the hull, trimmed by the same windows)
pl = []
for y in (-5.2, -3.4, -2.0, -.70, .78, 2.2):
    pl.append(band(f"PL_ring{y}", OUTER, y, y + 0.042, 1.005, seg=24))
for th in (.72, 1.24, 1.9, 2.42):
    pl.append(band(f"PL_long{th}", OUTER, -5.87, 2.2, 1.008, th, th + .022, 1, 22))
panel_lines = join(pl, "PanelLines")
panel_lines.data.materials.clear()
panel_lines.data.materials.append(M["panel_line"])
finish(panel_lines, None, cH, gH)
stripes = []
for s in (-1, 1):
    th = 0.0 if s > 0 else math.pi
    stripes.append(band(f"Stripe{s}", OUTER, -5.6, 2.3, 1.006, th - 0.16, th - 0.07, 1, 20))
    stripes.append(band(f"StripeB{s}", OUTER, 2.6, 6.8, 1.006, th - 0.1, th - 0.02, 1, 20))
accent = join(stripes, "HullAccent")
accent.data.materials.clear()
accent.data.materials.append(M["hull_accent"])
finish(accent, None, cH, gH)

# ---- window glass (thin panes in the cut-outs) + canopy glass
for s in (-1, 1):
    for i, wy in enumerate(WIN_Y):
        cube(f"Glass_Window{'L' if s < 0 else 'R'}{i}", (s * 2.1, wy, 2.0), (0.025, 0.406, 0.465), M["glass_window"], C["Cabin"], G["Cabin"], 0.05, 1)
    cube(f"Glass_CockpitWindow{s}", (s * 1.65, 3.6, 2.45), (0.025, 0.61, 0.39), M["glass_window"], C["Cockpit"], G["Cockpit"], 0.02, 1, (0, 0, 0.15 * s))
center_seam = band("WindscreenMullion", OUTER, 3.61, 6.68, 1.011, 1.52, 1.62, 2, 13)
finish(center_seam, M["hull_dark"], C["Cockpit"], G["Cockpit"])

# ---- greebles on the upper hull
for i, (x, y) in enumerate(
    (side * (0.9 + column * 0.28), bay + row * 0.26)
    for side in (-1, 1) for bay in (-4.25, 0.65) for row in range(3) for column in range(3)
):
    z = surface_z(OUTER, x, y)
    cube(f"ServiceRail{i:02d}", (x, y, z + 0.016), (0.103, 0.079, 0.03), M["hull_dark"] if i % 3 else M["gear_metal"], cH, gH)
for i, (x, y) in enumerate(((0.0, -4.4), (0.0, -3.6), (0.0, 0.2), (0.0, 1.2))):  # centre-line vents + hatches
    z = surface_z(OUTER, x, y)
    cube(f"Vent{i}", (x, y, z + 0.03), (0.38, 0.27, 0.035), M["hull_dark"], cH, gH)
    for k in range(4):
        cube(f"Vent{i}Slat{k}", (x, y - 0.18 + k * 0.12, z + 0.068), (0.32, 0.02, 0.012), M["panel_line"], cH, gH)
cyl("AntennaMast", (0.0, -2.5, surface_z(OUTER, 0, -2.5) + 0.35), 0.02, 0.7, M["gear_metal"], cH, gH, 8)
sphere("AntennaDome", (0.0, -0.9, surface_z(OUTER, 0, -0.9) + 0.07), (0.3, 0.3, 0.14), M["hull_dark"], cH, gH, 14, 7)
sphere("SensorNose", (0, 6.94, 1.62), (0.105, 0.043, 0.076), M["hull_dark"], cH, gH, 12, 6)
# tail fin
prism("TailFin", [(-5.9, 3.5), (-3.2, 3.95), (-3.0, 5.35), (-3.9, 5.5), (-5.0, 4.9), (-5.95, 4.2)], -0.1, 0.1, M["hull_paint"], cH, gH, 0.03, "X")
prism("TailFinStripe", [(-4.0, 4.2), (-3.4, 4.18), (-3.25, 4.5), (-3.8, 4.5)], -0.105, 0.105, M["hull_accent"], cH, gH, 0.0, "X")
# swept wings + twin nacelles
for s in (-1, 1):
    side = "L" if s < 0 else "R"
    prism(f"Wing{side}", [(1.96 * s, -0.3), (4.03 * s, -3.8), (4.03 * s, -6.1), (1.96 * s, -6.0)], 1.52, 1.78, M["hull_paint"], cH, gH, 0.04)
    prism(f"WingTrim{side}", [(2.15 * s, -2.52), (3.6 * s, -4.1), (3.6 * s, -4.53), (2.15 * s, -2.95)], 1.779, 1.785, M["hull_accent"], cH, gH)
    prism(f"WingLine{side}", [(2.15 * s, -3.07), (3.6 * s, -4.65), (3.6 * s, -4.68), (2.15 * s, -3.1)], 1.779, 1.785, M["panel_line"], cH, gH)
    # nacelle
    eng_c, eng_g = P("Engines")
    cyl(f"Nacelle{side}", (3.55 * s, -4.7, 1.65), 0.58, 3.6, M["hull_paint"], eng_c, eng_g, 20, (math.pi / 2, 0, 0), 0.64)
    cyl(f"NacelleCone{side}", (3.55 * s, -2.55, 1.65), 0.58, 0.75, M["hull_dark"], eng_c, eng_g, 20, (-math.pi / 2, 0, 0), 0.39)
    cyl(f"NacelleIntake{side}", (3.55 * s, -2.165, 1.65), 0.33, 0.04, M["engine_inner"], eng_c, eng_g, 20, (math.pi / 2, 0, 0))
    for i in range(4):
        cube(f"IntakeVane{side}{i}", (3.55 * s, -2.142, 1.47 + 0.12 * i), (0.26, 0.035, 0.013), M["gear_metal"], eng_c, eng_g)
    cyl(f"NacelleRing{side}", (3.55 * s, -6.5, 1.65), 0.66, 0.2, M["hull_accent"], eng_c, eng_g, 20, (math.pi / 2, 0, 0))
    cyl(f"NacelleBell{side}", (3.55 * s, -6.7, 1.65), 0.62, 0.28, M["engine_inner"], eng_c, eng_g, 20, (math.pi / 2, 0, 0), 0.52)
    cube(f"NacelleStripe{side}", (3.55 * s + 0.0, -4.6, 2.285), (0.07, 1.9, 0.01), M["hull_accent"], eng_c, eng_g)
    cube(f"NacelleFin{side}", (4.2 * s, -5.6, 2.05), (0.04, 0.8, 0.5), M["hull_dark"], eng_c, eng_g, 0.02, 1, (0, 0, 0))
    cyl(f"EngineGlow{side}", (3.55 * s, -6.86, 1.65), 0.43, 0.06, M["engine_glow"], eng_c, eng_g, 20, (math.pi / 2, 0, 0))
    thrust = empty(f"Thrust{side}", (3.55 * s, -6.8, 1.65), eng_g, eng_c)
    cyl(f"Flame{side}", (3.55 * s, -7.7, 1.65), 0.34, 1.8, M["engine_flame"], eng_c, thrust, 16, (math.pi / 2, 0, 0), 0.012)
    thrust.scale.y = 0.035
    # struts nacelle<->hull
    cube(f"Pylon{side}", (2.85 * s, -4.5, 1.68), (0.8, 1.6, 0.1), M["hull_dark"], eng_c, eng_g, 0.04, 2)

# ------------------------------------------------------------------ lights
lc, lg = P("Lights")
for s in (-1, 1):
    side = "L" if s < 0 else "R"
    cube(f"NavLight{side}", (4.1 * s, -4.8, 1.65), (0.1, 0.25, 0.08), M["light_nav_red" if s < 0 else "light_nav_green"], lc, lg, 0.03, 1)
    cube(f"LandingLight{side}", (s * 0.47, 6.44, 1.30), (0.11, 0.08, 0.037), M["light_landing"], lc, lg)
    cube(f"LandingLightWing{side}", (s * 1.87, -0.3, 0.77), (0.18, 0.12, 0.05), M["light_landing"], lc, lg)
    cube(f"CabinStrip{side}", (s * 1.42, -0.8, 0.84), (0.03, 5.2, 0.025), M["light_cabin"], lc, lg)
cube("Underglow", (0, 0.5, 0.438), (0.17, 3.5, 0.008), M["light_underglow"], lc, lg)
cube("Beacon", (0, -4.2, 5.6), (0.1, 0.1, 0.08), M["light_nav_red"], lc, lg, 0.02, 1)
cube("TailLight", (0, -5.97, 3.35), (0.4, 0.015, 0.04), M["light_nav_red"], lc, lg)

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
cube("RampHandle", (0, -6.045, DECK + RL - 0.2), (0.4, 0.012, 0.03), M["hull_dark"], rc, ramp)
# lit sill + door frame (static)
hg = G["Hull"]
cube("RampSill", (0, -5.78, DECK + 0.01), (RW, 0.18, 0.02), M["light_ramp"], rc, hg)
for s in (-1, 1):
    cube(f"RampFrame{'L' if s < 0 else 'R'}", (s * (RW + 0.1), -5.92, DECK + 1.32), (0.07, 0.12, 1.4), M["hull_dark"], rc, hg, 0.02, 1)
cube("RampFrameTop", (0, -5.92, DECK + 2.68), (RW + 0.17, 0.12, 0.07), M["hull_dark"], rc, hg, 0.02, 1)

# ------------------------------------------------------------------ Gear (empty pivot at the belly; scale-Z retracts it)
gc, gg = P("Gear")
gear = gg
for i, (x, y, r) in enumerate(((0.0, 4.9, 0.14), (-1.5, -3.4, 0.17), (1.5, -3.4, 0.17))):
    cyl(f"GearSocket{i}", (x, y, 0.66), r * 1.08, 0.36, M["hull_dark"], gc, G["Hull"], 12)
    cyl(f"Strut{i}", (x, y, 0.33), r * 0.75, 0.52, M["gear_metal"], gc, gear, 12)
    cyl(f"Piston{i}", (x, y, 0.16), r * 0.45, 0.28, M["hull_dark"], gc, gear, 10)
    cyl(f"Foot{i}", (x, y, 0.045), r * 2.6, 0.09, M["gear_metal"], gc, gear, 12)
    cube(f"GearDoor{i}", (x, y, 0.5), (r * 2.4, r * 3, 0.02), M["hull_dark"], gc, gear)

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
    parts.append(cube(f"{name}_base", (x, y, z + 0.17), (0.12, 0.2, 0.17), M["interior_trim"], None, None, 0.02, 1))
    parts.append(cube(f"{name}_pad", (x, y + 0.02, z + 0.40), (0.26 * k, 0.26 * k, 0.065), M["seat_fabric"], None, None, 0.045, 1))
    back = cube(f"{name}_back", (x, y - 0.25 * k, z + 0.8), (0.25 * k, 0.07, 0.38 * k), M["seat_fabric"], None, None, 0.04, 1, (-0.12, 0, 0))
    parts.append(back)
    parts.append(cube(f"{name}_head", (x, y - 0.29 * k, z + 1.28), (0.14, 0.055, 0.1), M["seat_fabric"], None, None, 0.035, 1, (-0.12, 0, 0)))
    parts.append(cube(f"{name}_trim", (x, y - 0.325 * k, z + 0.8), (0.04, 0.012, 0.36 * k), M["seat_trim"], None, None, 0, 1, (-0.12, 0, 0)))
    for sx in (-1, 1):
        parts.append(cube(f"{name}_arm{sx}", (x + sx * 0.3 * k, y + 0.02, z + 0.55), (0.03, 0.2, 0.025), M["interior_trim"], None, None, 0.01, 1))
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
cube("RearBulkheadScreen", (0, -5.55, 2.9), (0.55, 0.012, 0.18), M["screen_amber"], cc, cg)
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
            circle = abs(math.hypot(x - 26, y - 23) - 13) < .5 and variant % 2 == 0
            trace = 43 < x < 89 and abs(y - 22 - 5 * math.sin(x * 0.17 + variant)) < 1
            marks = (y in (7, 42) and (8 < x < 39 or 67 < x < 87)) or (x < 17 and 10 < y < 34 and y % 4 == 0)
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
cube("Glareshield", (0, 4.95, 1.82), (1.0, 0.21, 0.05), M["hull_dark"], kc, kg, 0.03, 1, (0.08, 0, 0))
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
    cyl(f"Yoke{nm}Column", (x, 4.40, 1.53), 0.025, 0.52, M["gear_metal"], kc, kg, 10, (1.18, 0, 0))
    cube(f"Yoke{nm}Bar", (x, 4.177, 1.57), (0.20, 0.02, 0.025), M["hull_dark"], kc, kg, 0.009, 1)
    for gx in (-1, 1):
        cyl(f"Yoke{nm}Grip{gx}", (x + gx * 0.2, 4.186, 1.625), 0.024, 0.14, M["seat_fabric"], kc, kg, 10)
    cube(f"Pedals{nm}", (x, 4.28, 0.80), (0.2, 0.07, 0.03), M["gear_metal"], kc, kg, 0.01, 1, (0.5, 0, 0))
# overhead panel with switch rows
cube("OverheadPanel", (0, 4.25, 3.04), (0.52, 0.62, 0.046), M["console_body"], kc, kg, 0.025, 1, (-0.19, 0, 0))
sw_dark, sw_led = [], []
for r in range(3):
    for k in range(10):
        sx, sy = -0.44 + k * 0.097, 4.23 + r * 0.23
        o = cube(f"sw{r}_{k}", (sx, sy, 2.98 - (sy - 4.25) * 0.19), (0.014, 0.014, 0.014), M["led_green"] if (r + k) % 3 == 0 else M["seat_trim"] if (r + k) % 5 == 0 else M["gear_metal"], None, None)
        (sw_led if (r + k) % 3 == 0 or (r + k) % 5 == 0 else sw_dark).append(o)
for lst, nm, mm in ((sw_dark, "OverheadSwitches", M["gear_metal"]), (sw_led, "OverheadLeds", M["led_green"])):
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


ramp.rotation_mode = "XYZ"
OPEN = math.radians(104)
clip(ramp, "RampOpen", [(1, {("rotation_euler", 0): 0.0}), (17, {("rotation_euler", 0): OPEN - 0.18}), (26, {("rotation_euler", 0): OPEN - 0.013}), (31, {("rotation_euler", 0): OPEN})])
ramp.rotation_euler = (0, 0, 0)
clip(ramp, "RampClose", [(1, {("rotation_euler", 0): OPEN}), (20, {("rotation_euler", 0): -0.035}), (24, {("rotation_euler", 0): 0.012}), (30, {("rotation_euler", 0): 0.0})])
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
    if obj.modifiers:
        apply_modifiers(obj)
    if obj.name.startswith("Glass_Window"):
        obj.data = bpy.data.objects["Glass_WindowL0"].data
    if (not obj.animation_data and obj.parent and len(obj.data.materials) == 1
        and not obj.name.startswith("Screen_") and not obj.name.startswith("Glass_")):
        batches[obj.parent, obj.data.materials[0]].append(obj)
for (parent, material), parts in batches.items():
    if len(parts) > 1:
        join(parts, f"{parent.name}_{material.name}")
export_glb(os.path.abspath(GLB_OUT))
print("SHUTTLE DONE", BLEND_OUT, GLB_OUT)
