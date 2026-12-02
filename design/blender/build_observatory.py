"""Build the editable L2 deck, runtime GLB, original skies and optional previews.

Blender -b --factory-startup --python-exit-code 1 -P design/blender/build_observatory.py -- \
    design/blender/observatory.blend public/models/observatory.glb design/renders

Add --metal on Apple Silicon for GPU renders or --reuse-images to retain the generated JPEGs.
"""

from collections import defaultdict
from functools import partial
from math import atan2, cos, pi, radians, sin
from pathlib import Path
import sys

import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bl_common
from bl_common import apply_modifiers, clip, coll, cube, cyl, empty, join, mat, prism, reset, sphere
from observatory_sky import build_space_images


def authored_transform(obj):
    return Matrix.LocRotScale(obj.location, obj.rotation_euler, obj.scale)


def setparent(obj, parent):
    """Keep authored world coordinates without reevaluating the scene for each new part."""
    local = authored_transform(obj)
    ancestor = parent
    while ancestor:
        local = authored_transform(ancestor).inverted() @ local
        ancestor = ancestor.parent
    obj.parent = parent
    obj.matrix_basis = local


bl_common.setparent = setparent

args = sys.argv[sys.argv.index("--") + 1:]
blend_path, glb_path, *render_dirs = [Path(p).resolve() for p in args if not p.startswith("--")]
reset()
if "--reuse-images" not in args:
    build_space_images(glb_path.parent)

scene = bpy.context.scene
scene.render.fps = 30
scene.frame_start = 1
scene.frame_end = 361

hull = mat("hull_eggshell", (.28, .29, .278), .29, .43)
lining = mat("wall_warm_graphite", (.042, .040, .038), .27, .54)
graphite = mat("structure_graphite", (.024, .032, .040), .42, .39)
black = mat("gasket_black", (.008, .011, .014), .10, .56)
deck = mat("deck_resin", (.067, .065, .061), .19, .44)
gunmetal = mat("rail_anodized_titanium", (.21, .23, .23), .77, .29)
ceramic = mat("scope_thermal_enamel", (.61, .59, .53), .32, .29)
metal = mat("scope_machined_titanium", (.37, .40, .42), .73, .26)
copper = mat("scope_balancing_bronze", (.33, .17, .081), .67, .31)
ochre = mat("mark_ochre", (.48, .26, .078), .15, .41)
fabric = mat("seat_charcoal_woven", (.055, .061, .062), 0, .90)
leather = mat("seat_saddle_fabric", (.13, .071, .045), 0, .83)
ink = mat("ink_warm_ceramic", (.68, .61, .48), 0, .47, (.43, .34, .22), .18)
muted_ink = mat("ink_graphite", (.027, .035, .040), 0, .67)
light_amber = mat("light_inset_amber", (.81, .42, .16), 0, .41, (1, .49, .205), 2.9)
light_soft = mat("light_inset_sand", (.78, .69, .58), 0, .43, (1, .77, .52), 2.65)
light_red = mat("light_inset_signal", (.80, .17, .068), 0, .42, (1, .17, .058), 1.75)
display = mat("display_smoked", (.008, .018, .025), .18, .33, (.014, .044, .056), .35)
data_white = mat("display_pale_mint", (.22, .45, .42), 0, .58, (.28, .66, .59), 1.38)
lens = mat("optics_multicoat", (.022, .052, .105), .72, .16, (.025, .073, .19), .32)
glass = mat("glass_panorama_low_iron", (.17, .27, .35), .03, .13, alpha=.068)
glass.use_backface_culling = False

arch = coll("01 • Panoramic pressure shell")
lobby = coll("02 • Lift landing")
gallery = coll("03 • Viewing gallery")
scope = coll("04 • Telescope assembly")
controls = coll("05 • Control console")
markers = coll("06 • Game anchors and collision")
preview = coll("07 • Preview cameras and lights")

root = empty("Observatory", c=arch)
shell = empty("PressureShell", parent=root, c=arch)
lift = empty("Landing_L2", (0, -5.44, 0), root, lobby)
seating = empty("Gallery", parent=root, c=gallery)
telescope = empty("Telescope", (-1.12, .66, 0), root, scope)
control = empty("TelescopeConsole", (1.90, -.54, 0), root, controls)
box = partial(cube, c=arch, parent=shell)
room = partial(cube, c=lobby, parent=lift)
seat = partial(cube, c=gallery, parent=seating)
col = partial(cube, c=controls, parent=control)


def plate(name, vertices, material, collection, parent):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], [(0, 1, 2, 3)])
    mesh.update()
    uv = mesh.uv_layers.new().data
    for loop, coords in zip(uv, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop.uv = coords
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return assign(obj, material, parent)


def assign(obj, material, parent):
    obj.data.materials.append(material)
    if parent:
        setparent(obj, parent)
    return obj


def beam(name, a, b, width, depth, material, collection, parent, bevel=0):
    a, b = Vector(a), Vector(b)
    delta = b - a
    return cube(name, (a + b) * .5, (width / 2, depth / 2, delta.length / 2),
                material, collection, parent, bevel=bevel, seg=1,
                rot=delta.to_track_quat("Z", "Y").to_euler())


def label(name, string, loc, size, material, collection, parent, rot=(0, 0, 0), align="LEFT"):
    data = bpy.data.curves.new(name, "FONT")
    data.body = string
    data.size = size
    data.space_character = 1.16
    data.align_x = align
    obj = bpy.data.objects.new(name, data)
    obj.location = loc
    obj.rotation_euler = Euler(rot)
    collection.objects.link(obj)
    return assign(obj, material, parent)


def marker(name, loc, yaw=0, **props):
    obj = empty(name, loc, root, markers)
    obj.rotation_euler.z = yaw
    for key, value in props.items():
        obj[key] = value
    return obj


def blocker(name, x0, x1, y0, y1, z0=-.03, z1=2.65):
    center = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    half = ((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)
    obj = cube("COL_" + name, center, half, None, markers, root)
    obj.display_type = "WIRE"
    obj.hide_render = True


def point(radius, angle, z):
    return (radius * sin(angle), -3.15 + radius * cos(angle), z)


def strip(name, a, b, wide, height, material, collection=arch, parent=shell):
    """Make a horizontal chord with width across the chord and height above the floor."""
    mid = (Vector(a) + Vector(b)) / 2
    d = Vector(b) - Vector(a)
    return cube(name, mid, (d.length / 2 + .006, wide / 2, height / 2), material,
                collection, parent, rot=(0, 0, atan2(d.y, d.x)))


# Panoramic shell • 210° of low-iron glazing below a shallow glazed cupola.
angles = [radians(-106 + k * 212 / 20) for k in range(21)]
footprint = [point(8.60, a, 0)[:2] for a in angles]
prism("Continuous walking surface", footprint, -.19, 0, deck, arch, shell)
prism("Lower pressure hull", footprint, -.43, -.19, graphite, arch, shell)
for n, (a, b) in enumerate(zip(angles, angles[1:]), 1):
    top_a, top_b = point(8.54, a, 4.10), point(8.54, b, 4.10)
    low_a, low_b = point(8.57, a, .65), point(8.57, b, .65)
    roof_a, roof_b = point(6.78, a, 4.32), point(6.78, b, 4.32)
    plate(f"Panorama pane {n:02}", (low_b, low_a, top_a, top_b), glass, arch, shell)
    plate(f"Clerestory pane {n:02}", (top_b, top_a, roof_a, roof_b), glass, arch, shell)
    strip("Window base", point(8.50, a, .31), point(8.50, b, .31), .26, .65, graphite)
    strip("Sill cap", point(8.42, a, .66), point(8.42, b, .66), .35, .066, gunmetal)
    strip("Brushed ceiling ring", top_a, top_b, .20, .21, graphite)
    strip("Inner cupola ring", roof_a, roof_b, .34, .18, graphite)
    strip("Guide ribbon", point(7.45, a, .007), point(7.45, b, .007), .047, .013, ochre)
    strip("Amber sill practical", point(8.24, a + .037, .545), point(8.24, b - .037, .545), .018, .026, light_amber)
    strip("Visitor handrail", point(7.96, a, .99), point(7.96, b, .99), .068, .062, gunmetal)
    strip("Tension rail", point(7.96, a, .46), point(7.96, b, .46), .025, .030, gunmetal)
    beam("Glazing mullion", point(8.55, a, .63), top_a, .176, .125, graphite, arch, shell)
    beam("Roof spar", top_a, roof_a, .19, .18, graphite, arch, shell)
    x, y, _ = point(7.96, a, .48)
    box("Handrail stanchion", (x, y, .492), (.030, .030, .492), gunmetal, bevel=.008, seg=1)
    box("Handrail deck plate", (x, y, .021), (.081, .081, .021), graphite)
    # Narrow contiguous AABBs follow the arc without requiring angled collision support.
    p0, p1 = point(8.02, a, 0), point(8.02, b, 0)
    blocker(f"Arc_{n:02}", min(p0[0], p1[0]) - .12, max(p0[0], p1[0]) + .12,
            min(p0[1], p1[1]) - .12, max(p0[1], p1[1]) + .12)
beam("End mullion", point(8.55, angles[-1], .63), point(8.54, angles[-1], 4.10),
     .176, .125, graphite, arch, shell)

roof = [point(6.80, a, 0)[:2] for a in angles]
roof.extend(((6.54, -5.54), (-6.54, -5.54)))
prism("Ceiling raft", roof, 4.31, 4.48, lining, arch, shell)
for x in (-5.20, -2.64, 2.64, 5.20):
    front_y = 2.24 if abs(x) > 3 else 3.03
    box("Ceiling service beam", (x, (front_y - 5.45) / 2, 4.20),
        (.127, (front_y + 5.45) / 2, .121), graphite, bevel=.016, seg=1)
    for y in (-3.95, -1.30, 1.40):
        box("Recessed ceiling light housing", (x, y, 4.073), (.134, .43, .039), black)
        box("Indirect warm diffuser", (x, y, 4.036), (.070, .36, .011), light_soft)

for sign in (-1, 1):
    for i in range(4):
        x = sign * (1.82 + (i + .5) * 1.625)
        width = .8165
        room("Rear bulkhead", (x, -5.53, 2.18), (width, .16, 2.19), graphite)
        room("Rear panel lower", (x, -5.346, .69), (width - .055, .044, .60), lining, bevel=.035, seg=1)
        room("Rear panel upper", (x, -5.346, 2.65), (width - .055, .044, 1.31), hull, bevel=.043, seg=1)
        room("Rear reveal practical", (x, -5.291, 1.331), (width - .24, .014, .009), light_amber)
    blocker("RearWest" if sign < 0 else "RearEast",
            -8.5 if sign < 0 else .825, -.825 if sign < 0 else 8.5, -5.73, -5.26)

blocker("Bounds", -8.63, 8.63, -5.57, 5.58)
blocker("LiftDoor", -.85, .85, -5.53, -5.30)

# 1.65 × 2.30 m portal with cab-matched split, floor-number display and call button.
room("Threshold plate", (0, -5.42, -.017), (.90, .24, .017), gunmetal, bevel=.008, seg=1)
for sign, side in ((-1, "L"), (1, "R")):
    room("Wall jamb", (sign * 1.344, -5.52, 1.30), (.478, .185, 1.30), graphite)
    room("Portal frame", (sign * .911, -5.341, 1.20), (.086, .11, 1.24), gunmetal, bevel=.022, seg=1)
    room("Portal gasket", (sign * .836, -5.300, 1.169), (.011, .058, 1.17), black)
    room("Jamb light track", (sign * 1.024, -5.218, 1.26), (.039, .049, 1.01), black, bevel=.012, seg=1)
    room("Jamb amber light", (sign * 1.023, -5.168, 1.27), (.009, .008, .91), light_amber)
    leaf = empty(f"DoorOutside_L2_{side}", (sign * .411, -5.44, 0), lift, lobby)
    panel = partial(cube, c=lobby, parent=leaf)
    panel("Landing door leaf", (sign * .411, -5.442, 1.151), (.411, .042, 1.149), gunmetal, bevel=.012, seg=1)
    panel("Studio gray door sheath", (sign * .425, -5.392, 1.191), (.35, .011, .97), graphite, bevel=.020, seg=1)
    panel("Door edge wear strip", (sign * .034, -5.383, 1.16), (.020, .015, 1.05), metal, bevel=.004, seg=1)
    panel("Door lower kickplate", (sign * .412, -5.377, .307), (.31, .007, .039), metal)
    panel("Door side sensor", (sign * .693, -5.377, 1.39), (.024, .010, .17), black, bevel=.005, seg=1)
    panel("Door interlock mark", (sign * .693, -5.365, 1.39), (.006, .004, .11), light_amber)
    for name, values in (("DoorsClose", (1.247, .411)), ("DoorsOpen", (.411, 1.247))):
        clip(leaf, name, [(f, {("location", 0): sign * v}) for f, v in zip((1, 37), values)])
    leaf.animation_data.nla_tracks["DoorsClose"].mute = True
    leaf.location.x = sign * .411

room("Portal upper airlock frame", (0, -5.383, 2.595), (.997, .201, .294), graphite, bevel=.023, seg=1)
room("Portal status strip", (0, -5.174, 2.356), (.76, .012, .012), light_amber)
room("Lobby wall above lift", (0, -5.50, 3.665), (1.84, .16, .825), graphite)
room("Floor display recess", (0, -5.163, 2.638), (.451, .026, .149), black, bevel=.02, seg=1)
room("Floor display glass", (0, -5.133, 2.638), (.418, .005, .116), display)
label("Floor code", "L2", (.20, -5.123, 2.581), .161, data_white, lobby, lift, (pi / 2, 0, pi))
label("Floor indicator", "OBS DECK", (-.003, -5.123, 2.61), .065, ink, lobby, lift, (pi / 2, 0, pi))
room("Call plate housing", (1.31, -5.347, 1.13), (.108, .038, .164), black, bevel=.017, seg=1)
call = cyl("Btn_Call_L2", (1.31, -5.296, 1.13), .047, .022, light_amber,
           lobby, lift, verts=20, rot=(pi / 2, 0, 0))
label("Call legend", "LIFT", (1.31, -5.302, 1.029), .036, ink, lobby, lift, (pi / 2, 0, pi), "CENTER")

label("Gallery wall identification", "OBSERVATION DECK", (-3.68, -5.257, 2.62), .285, muted_ink,
      lobby, lift, (pi / 2, 0, pi), "CENTER")
label("Gallery wall subline", "ORBITAL RESEARCH  /  LEVEL 02", (-3.68, -5.257, 2.35), .113, muted_ink,
      lobby, lift, (pi / 2, 0, pi), "CENTER")

# Warm, low seats along the side bays. The middle of the floor remains an unobstructed walk.
for i, (x, y, yaw) in enumerate(((-6.47, -1.49, -.46), (-5.25, 2.04, -.79),
                                 (6.47, -1.49, .46), (5.25, 2.04, .79)), 1):
    bench = empty(f"Bench_{i:02}", (x, y, 0), seating, gallery)

    def benchpart(name, delta, half, material, bevel=.015, pitch=0):
        u, v, h = delta
        p = (x + u * cos(yaw) - v * sin(yaw), y + u * sin(yaw) + v * cos(yaw), h)
        return cube(name, p, half, material, gallery, bench, bevel=bevel, seg=1, rot=(pitch, 0, yaw))

    for dx in (-.76, .76):
        benchpart("Bench foot", (dx, 0, .06), (.11, .25, .060), graphite)
        benchpart("Bench support", (dx, .04, .213), (.071, .178, .189), gunmetal)
        benchpart("Bench end armrest", (dx * 1.2, .056, .628), (.067, .242, .039), gunmetal)
    benchpart("Bench subframe", (0, 0, .405), (.99, .288, .074), graphite)
    benchpart("Bench indirect lamp", (0, -.283, .377), (.64, .013, .012), light_amber)
    for dx in (-.63, 0, .63):
        benchpart("Seat cushion", (dx, -.02, .492), (.291, .257, .075), leather, .038)
        benchpart("Backrest pad", (dx, .234, .728), (.291, .073, .24), fabric, .049, -.10)
    x_extent = cos(yaw) * 1.0 + abs(sin(yaw)) * .335
    y_extent = abs(sin(yaw)) * 1.0 + cos(yaw) * .335
    blocker(f"Bench_{i:02}", x - x_extent, x + x_extent, y - y_extent, y + y_extent, 0, 1.02)

# Alt-az research instrument. The fork carries both ends of the fixed transverse axle.
base = partial(cyl, c=scope, parent=telescope)
base("Isolation mounting pad", (-1.12, .66, .041), 1.02, .082, graphite, verts=48)
base("Service ring", (-1.12, .66, .091), .88, .025, metal, verts=48)
base("Floor vibration isolator", (-1.12, .66, .243), .632, .292, graphite, verts=36)
base("Stationary pedestal", (-1.12, .66, .475), .482, .44, hull, verts=32, r2=.36)
base("Azimuth lower bearing", (-1.12, .66, .68), .492, .15, metal, verts=36)
for i in range(12):
    a = i * pi / 6
    x, y = -1.12 + .927 * cos(a), .66 + .927 * sin(a)
    base("Isolation pad anchor", (x, y, .095), .042, .023, gunmetal, verts=6)
    cube("Radial calibration dash", (x, y, .112), (.016, .052, .004), ochre,
         scope, telescope, rot=(0, 0, a + pi / 2))

azimuth = empty("Telescope_Azimuth", (-1.12, .66, .745), telescope, scope)
az = partial(cyl, c=scope, parent=azimuth)
az("Rotating crown", (-1.12, .66, .79), .502, .15, graphite, verts=40)
az("Azimuth encoder stripe", (-1.12, .66, .844), .505, .021, copper, verts=40)
az("Rotating fork crossbridge", (-1.12, .66, .94), .616, .23, graphite, verts=40)
pivot = (-1.12, .66, 1.72)
for sign in (-1, 1):
    side_x = pivot[0] + sign * .72
    # Tapered twin cheek plates, curved tension ribs and machined trunnion covers.
    lower = (-1.12 + sign * .49, .73, .86)
    lower_elbow = (side_x, .76, 1.24)
    upper = (side_x, .66, 1.72)
    beam("Fork lower spreader", lower, lower_elbow, .233, .36, graphite, scope, azimuth, bevel=.024)
    beam("Fork cheek", lower_elbow, upper, .221, .39, hull, scope, azimuth, bevel=.026)
    beam("Fork reinforcement", (side_x + sign * .018, .94, 1.19),
         (side_x + sign * .018, .78, 1.71), .147, .12, metal, scope, azimuth, bevel=.014)
    trunnion = (0, pi / 2, 0)
    for out, radius, depth, material in ((0, .272, .24, graphite),
                                         (.137, .205, .069, metal),
                                         (.179, .145, .021, copper),
                                         (.194, .10, .015, graphite)):
        az("Altitude trunnion", (side_x + sign * out, .66, 1.72), radius, depth, material,
           verts=32, rot=trunnion)
    for i in range(8):
        a = i * pi / 4
        az("Trunnion cap screw", (side_x + sign * .175, .66 + .176 * cos(a), 1.72 + .176 * sin(a)),
           .016, .013, black, verts=6, rot=trunnion)

altitude = empty("Telescope_Altitude", pivot, azimuth, scope)
tube = partial(cyl, c=scope, parent=altitude, rot=(pi / 2, 0, 0))
shell_steps = (
    (-1.41, .49, .22, graphite), (-1.24, .59, .18, metal), (-.18, .595, 2.02, ceramic),
    (.88, .602, .11, metal), (1.02, .642, .21, graphite), (1.38, .641, .55, ceramic),
    (1.68, .666, .085, copper), (1.731, .667, .042, graphite),
)
for center_y, radius, depth, material in shell_steps:
    tube("Optical tube assembly", (pivot[0], pivot[1] + center_y, pivot[2]), radius, depth, material, verts=48)


def annulus(name, center, depth, inside, outside, material, collection, parent, segments=56):
    """Open annular sleeve with front, back and radial walls along Blender Y."""
    cx, cy, cz = center
    verts = [(cx + r * cos(i * 2 * pi / segments), cy + offset, cz + r * sin(i * 2 * pi / segments))
             for offset, r in ((depth / 2, outside), (depth / 2, inside),
                               (-depth / 2, inside), (-depth / 2, outside))
             for i in range(segments)]
    faces = []
    for band in range(4):
        other = (band + 1) % 4
        for i in range(segments):
            j = (i + 1) % segments
            faces.append((band * segments + i, other * segments + i,
                          other * segments + j, band * segments + j))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return assign(obj, material, parent)


annulus("Objective sunshade", (pivot[0], pivot[1] + 1.89, pivot[2]), .30, .585, .656, graphite, scope, altitude)
annulus("Orange objective capture ring", (pivot[0], pivot[1] + 2.045, pivot[2]),
        .038, .596, .655, copper, scope, altitude)
annulus("Objective compression collar", (pivot[0], pivot[1] + 1.819, pivot[2]),
        .027, .534, .589, metal, scope, altitude)
sphere("Recessed multi-coat objective", (pivot[0], pivot[1] + 1.792, pivot[2]),
       (.538, .034, .538), lens, scope, altitude, seg=48, rings=14)
for i in range(12):
    a = (i + .5) * pi / 6
    x, z = pivot[0] + .626 * cos(a), pivot[2] + .626 * sin(a)
    tube("Objective cell screw", (x, pivot[1] + 2.064, z), .016, .010, metal, verts=6)
for y in (-.95, .68):
    annulus("Thermal band anchor", (pivot[0], pivot[1] + y, pivot[2]), .072, .593, .624,
            metal, scope, altitude, segments=40)
for sign in (-1, 1):
    cube("Axial stiffener", (pivot[0] + .404 * sign, pivot[1] -.18, 2.15), (.044, .86, .041),
         graphite, scope, altitude, bevel=.013, seg=1)
    # Slide-on counterweights occupy the opposite end of the altitude axle from the objective.
    bx, bz = pivot[0] + sign * .44, 1.26
    for y, r, length, material in ((-.77, .055, 1.54, metal),
                                   (-1.30, .151, .30, graphite),
                                   (-1.34, .153, .028, copper),
                                   (-1.53, .068, .027, metal)):
        tube("Balance rail and counterweight", (bx, pivot[1] + y, bz), r, length, material, verts=24)

for y, r, length, material in (
    (-1.55, .236, .175, graphite), (-1.65, .181, .080, metal),
    (-1.77, .147, .181, graphite), (-1.82, .160, .038, copper),
    (-1.94, .120, .156, black), (-2.02, .134, .037, graphite), (-2.039, .08, .005, lens),
):
    tube("Ocular focus stack", (pivot[0], pivot[1] + y, 1.91), r, length, material, verts=36)
for i in range(18):
    a = 2 * pi * i / 18
    cube("Ocular focus knurl", (pivot[0] + .144 * cos(a), -1.105, 1.91 + .144 * sin(a)),
         (.014, .061, .009), graphite, scope, altitude, rot=(0, -a, 0))
cube("Instrument nameplate", (pivot[0], .66, 2.325), (.25, .20, .018),
     graphite, scope, altitude, bevel=.011, seg=1)
label("Instrument engraving", "L2 / R-02", (pivot[0], .628, 2.347), .080, ink, scope, altitude, align="CENTER")
cube("Finder mounting bar", (pivot[0] + .28, .90, 2.29), (.047, .20, .092),
     graphite, scope, altitude, bevel=.009, seg=1)
for y, r, d, material in ((.29, .083, .63, graphite), (.61, .107, .073, copper), (-.055, .066, .097, metal)):
    tube("Offset guide scope", (pivot[0] + .28, pivot[1] + y, 2.425), r, d, material, verts=22)

park_azimuth, park_altitude = radians(-22), radians(16)
for moving, axis, degrees in ((azimuth, 2, (-22, -12, -28, -34, -22)),
                              (altitude, 0, (16, 24, 19, 12, 16))):
    clip(moving, "TelescopeSlew",
         [(f, {("rotation_euler", axis): radians(v)}) for f, v in zip((1, 91, 181, 271, 361), degrees)], loop=True)
azimuth.rotation_euler.z = park_azimuth
altitude.rotation_euler.x = park_altitude
blocker("TelescopeSweep", -2.40, .58, -1.42, 2.83, 0, 3.20)

# The console remains to the side of the ocular approach. Screens retain their engraved displays in the GLB.
col("Control deck foot", (1.90, -.54, .064), (.68, .39, .064), graphite, bevel=.025, seg=1)
col("Control deck column", (1.90, -.47, .495), (.26, .194, .44), gunmetal, bevel=.036, seg=1)
col("Control column inset", (1.90, -.67, .483), (.17, .016, .326), black, bevel=.025, seg=1)
col("Control deck upper case", (1.90, -.54, .974), (.66, .397, .10), hull, bevel=.058, seg=1)
col("Black control surface", (1.90, -.55, 1.071), (.605, .345, .023), graphite, bevel=.023, seg=1)
col("Control deck status", (1.90, -.94, .975), (.411, .009, .010), light_amber)
col("Telemetry terminal housing", (1.90, -.334, 1.241), (.554, .069, .192),
    graphite, bevel=.031, seg=1, rot=(radians(-16), 0, 0))
plate("Screen_TelescopeTelemetry", ((1.396, -.463, 1.103), (2.404, -.463, 1.103),
                                  (2.404, -.371, 1.402), (1.396, -.371, 1.402)),
      display, controls, control)
front_screen = (radians(73), 0, 0)
label("Telemetry status", "R-02     /     GUIDE LOCK", (1.433, -.399, 1.324), .061, data_white, controls, control, front_screen)
label("Telemetry axis 01", "AZ   022.0 deg", (1.432, -.423, 1.262), .048, data_white, controls, control, front_screen)
label("Telemetry axis 02", "EL   016.0 deg", (1.432, -.443, 1.207), .048, data_white, controls, control, front_screen)
for i in range(9):
    x = 1.926 + .044 * i
    h = (.021, .043, .036, .062, .048, .028, .052, .069, .039)[i]
    col("Signal histogram", (x, -.439 + h * .35, 1.218 + h * .5), (.013, .003, h * .5), data_white, rot=(radians(-16), 0, 0))
for ky in range(2):
    for kx in range(7):
        col("Navigator keycap", (1.46 + kx * .071, -.798 + ky * .067, 1.102), (.023, .019, .014),
            light_amber if ((kx, ky) == (6, 0)) else gunmetal, bevel=.005, seg=1)
for x in (2.15, 2.33):
    cyl("Tracking control dial", (x, -.745, 1.117), .051, .049, metal, controls, control, verts=16)
    col("Dial reference tick", (x + .022, -.745, 1.144), (.010, .004, .003), ink)
blocker("Console", 1.23, 2.57, -.96, -.14, 0, 1.43)

# Spawn and focus poses use the same world direction convention as labModel.ts.
marker("Spawn_L2_Elevator", (0, -4.05, 0))
marker("Station_telescope", (-1.69, -2.14, 0), yaw=radians(11), radius=1.70)
ocular_eye = (-2.08, -1.98, 1.65)
marker("Focus_telescope", ocular_eye)
marker("CamEyepiece", ocular_eye)
marker("Station_deck", (3.30, 2.48, 0), yaw=radians(-25), radius=1.85)
bpy.context.view_layer.update()
parked_eyepiece = altitude.matrix_world @ Vector((0, -2.039, .19))
marker("FocusLook_telescope", tuple(parked_eyepiece))

practicals = (
    ("GalleryWest", (-4.54, 1.05, 3.55), "#ffd2a3", 42, 9),
    ("GalleryEast", (4.48, 1.58, 3.48), "#ffce9a", 34, 9),
    ("Lift", (.10, -4.98, 2.63), "#ffc78d", 17, 6),
    ("Instrument", (-.33, .68, 3.66), "#ffe2bd", 69, 9),
    ("OpticsBounce", (1.68, 2.90, 2.74), "#8bb9de", 34, 8),
)
for name, loc, color, intensity, distance in practicals:
    marker("Light_" + name, loc, color=color, intensity=intensity, distance=distance)

assert abs(call.location.x - 1.31) < 1e-6
assert abs(root.location.z) < 1e-6
assert .17 < (bpy.data.objects["Focus_telescope"].location - parked_eyepiece).length < .9

def camera(name, location, target, lens_mm, collection):
    data = bpy.data.cameras.new(name)
    data.lens = lens_mm
    data.clip_start = .025
    data.clip_end = 120
    obj = bpy.data.objects.new(name, data)
    obj.location = location
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()
    collection.objects.link(obj)
    return obj


def area(name, loc, target, power, color, size, size_y):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.color = color
    data.shape = "RECTANGLE"
    data.size = size
    data.size_y = size_y
    obj = bpy.data.objects.new(name, data)
    obj.location = loc
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()
    preview.objects.link(obj)


wide = camera("01 Deck wide", (-5.55, -4.62, 1.79), (.77, 1.13, 2.18), 21.5, preview)
hero = camera("02 Telescope hero", (4.02, 2.99, 2.21), (-.80, .74, 1.46), 29, preview)
area("Cold simulated starlight", (3.12, 3.55, 3.33), (-1.33, .39, 1.33), 105, (.52, .70, 1), 3.45, 1.8)
area("Scope key", (-2.85, -.35, 3.93), (-1.12, .66, 1.0), 207, (1, .79, .59), 2.4, .85)
area("Gallery west pools", (-4.56, -1.12, 3.99), (-6.26, .25, .05), 166, (1, .69, .44), .75, 4.5)
area("Gallery east pools", (4.62, -.64, 3.99), (5.55, 1.02, .06), 133, (1, .67, .44), .65, 4.2)
area("Waiting area bounce", (5.88, 2.75, 1.53), (2.8, -.25, .65), 31, (.62, .76, 1), 2.2, 1.35)
area("Ocular fill", (-1.85, -3.93, 2.50), (-.90, .80, 1.37), 39, (.58, .74, 1), 2.2, 1.15)
area("Lift welcoming light", (.06, -4.89, 2.94), (.05, -5.33, .44), 105, (1, .71, .43), 1.93, .54)
area("Rear wall wash", (-3.33, -4.81, 3.86), (-4.10, -5.28, 1.31), 108, (1, .67, .38), 2.3, .61)

scene.world = bpy.data.worlds.new("Original orbital panorama")
scene.world.use_nodes = True
nodes = scene.world.node_tree.nodes
links = scene.world.node_tree.links
image = nodes.new("ShaderNodeTexEnvironment")
image.image = bpy.data.images.load(str(glb_path.parent / "sky_galaxy.jpg"))
image.image.pack()
links.new(image.outputs["Color"], nodes["Background"].inputs["Color"])
light_path = nodes.new("ShaderNodeLightPath")
sky_strength = nodes.new("ShaderNodeMath")
sky_strength.operation = "MULTIPLY_ADD"
sky_strength.inputs[1].default_value = 2.4
sky_strength.inputs[2].default_value = .8
links.new(light_path.outputs["Is Camera Ray"], sky_strength.inputs[0])
links.new(sky_strength.outputs[0], nodes["Background"].inputs["Strength"])

scene.render.engine = "CYCLES"
scene.cycles.samples = 14
scene.cycles.use_denoising = True
scene.cycles.adaptive_threshold = .065
scene.cycles.max_bounces = 5
scene.cycles.transparent_max_bounces = 3
scene.world.cycles.sampling_method = "MANUAL"
scene.world.cycles.sample_map_resolution = 512
scene.render.resolution_x = 1600
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 94
scene.view_settings.view_transform = "AgX"
scene.camera = wide

# The eyepiece composition uses the same original art as the runtime overlay.
optics_scene = bpy.data.scenes.new("Ocular preview")
optics_scene.render.engine = "CYCLES"
optics_scene.cycles.samples = 8
optics_scene.render.resolution_x = 1600
optics_scene.render.resolution_y = 900
optics_scene.render.resolution_percentage = 100
optics_scene.render.image_settings.file_format = "JPEG"
optics_scene.render.image_settings.quality = 94
optics_scene.view_settings.view_transform = "Standard"
optics_set = bpy.data.collections.new("Ocular view set")
optics_scene.collection.children.link(optics_set)
ocular_camera = camera("03 Eyepiece view", (0, -2.4, 0), (0, 0, 0), 38, optics_set)
ocular_camera.data.type = "ORTHO"
ocular_camera.data.ortho_scale = 3.5556
optics_scene.camera = ocular_camera

ocular_material = bpy.data.materials.new("Ocular preview image")
ocular_material.use_nodes = True
ocular_nodes = ocular_material.node_tree.nodes
ocular_links = ocular_material.node_tree.links
photo = ocular_nodes.new("ShaderNodeTexImage")
photo.image = bpy.data.images.load(str(glb_path.parent / "telescope_view_nebula.jpg"))
photo.image.pack()
emission = ocular_nodes.new("ShaderNodeEmission")
ocular_links.new(photo.outputs["Color"], emission.inputs["Color"])
ocular_links.new(emission.outputs[0], ocular_nodes["Material Output"].inputs["Surface"])
plate("Nebula through optics", ((-1.78, 0, -1), (1.78, 0, -1), (1.78, 0, 1), (-1.78, 0, 1)),
      ocular_material, optics_set, None)
aperture = mat("ocular_aperture_black", (.0015, .002, .003), 0, .76, (.005, .006, .008), .45)
thread = mat("ocular_barrel_edges", (.012, .018, .023), .48, .38, (.019, .023, .027), .55)
for name, radius, outer, y, material in (
    ("Field stop", .855, 2.25, -.09, aperture),
    ("Primary baffle ring", .854, .871, -.11, thread),
    ("Inner knurl shoulder", .876, .888, -.13, thread),
    ("Ocular retainer", .923, .929, -.12, thread),
    ("Outer rim", 1.013, 1.021, -.10, thread),
):
    annulus(name, (0, y, 0), .008, radius, outer, material, optics_set, None, segments=120)
reticle = mat("ocular_reticle_engraving", (.055, .082, .090), 0, .60, (.056, .075, .081), .65)
for axis in (0, 1):
    for sign in (-1, 1):
        center = ([0, -.055, sign * .054] if axis else [sign * .054, -.055, 0])
        size = ([.0011, .001, .020] if axis else [.020, .001, .0011])
        cube("Central crosshair", center, size, reticle, optics_set)
        for i in range(1, 5):
            p = .104 * sign * i
            center = ([0, -.055, p] if axis else [p, -.055, 0])
            size = ([.009, .001, .0011] if axis else [.0011, .001, .009])
            cube("Angular reticle tick", center, size, reticle, optics_set)

bpy.context.window.scene = scene
scene.frame_set(1)
for screen in bpy.data.screens:
    for editor in screen.areas:
        if editor.type == "VIEW_3D":
            editor.spaces.active.region_3d.view_perspective = "CAMERA"
blend_path.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)

# Keep individual editable parts in the .blend. Merge material batches for the browser export.
scene_collection = bpy.context.view_layer.layer_collection.children
scene_collection[preview.name].exclude = True
for side in ("L", "R"):
    bpy.data.objects[f"DoorOutside_L2_{side}"].animation_data.nla_tracks["DoorsClose"].mute = False
scene.frame_set(1)
batches = defaultdict(list)
preserve = {"Btn_Call_L2", "Screen_TelescopeTelemetry"}
depsgraph = bpy.context.evaluated_depsgraph_get()
for collection in (arch, lobby, gallery, scope, controls):
    for obj in list(collection.objects):
        if obj.type == "FONT":
            mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph))
            baked = bpy.data.objects.new(obj.name + " Mesh", mesh)
            collection.objects.link(baked)
            baked.parent = obj.parent
            baked.matrix_basis = obj.matrix_basis.copy()
            obj.hide_set(True)
            obj = baked
        if obj.type == "MESH" and obj.name not in preserve:
            batches[(obj.parent.name, obj.data.materials[0].name)].append(obj)
for (parent, material), objects in batches.items():
    for obj in objects:
        apply_modifiers(obj)
    if len(objects) > 1:
        join(objects, f"{parent} {material}")
gltf_options = dict(filepath=str(glb_path), export_format="GLB", export_apply=True, use_visible=True,
                    use_active_scene=True, export_extras=True, export_animations=True,
                    export_animation_mode="NLA_TRACKS", export_force_sampling=True,
                    export_anim_slide_to_zero=True, export_optimize_animation_size=True,
                    export_cameras=False, export_lights=False, export_yup=True)
bpy.ops.export_scene.gltf(**gltf_options)
assert .3e6 < glb_path.stat().st_size < 2.2e6, f"GLB size is {glb_path.stat().st_size} bytes"

if render_dirs:
    bpy.ops.wm.open_mainfile(filepath=str(blend_path))
    if "--metal" in args:
        cycles = bpy.context.preferences.addons["cycles"].preferences
        cycles.compute_device_type = "METAL"
        cycles.refresh_devices()
        for device in cycles.devices:
            device.use = device.type == "METAL"
        for shot_scene in bpy.data.scenes:
            shot_scene.cycles.device = "GPU"
    output = render_dirs[0]
    output.mkdir(parents=True, exist_ok=True)
    for scene_name, camera_name, filename in (
        ("Scene", "01 Deck wide", "observatory_deck_wide.jpg"),
        ("Scene", "02 Telescope hero", "observatory_telescope_hero.jpg"),
        ("Ocular preview", "03 Eyepiece view", "observatory_eyepiece.jpg"),
    ):
        shot_scene = bpy.data.scenes[scene_name]
        shot_scene.camera = bpy.data.objects[camera_name]
        shot_scene.render.filepath = str(output / filename)
        bpy.ops.render.render(scene=scene_name, write_still=True)
