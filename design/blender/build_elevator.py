"""Build the editable elevator, runtime GLB, and optional two 1600x900 previews.

Blender -b --factory-startup --python-exit-code 1 -P design/blender/build_elevator.py -- \
    design/blender/elevator.blend public/models/elevator.glb design/renders
"""

from collections import defaultdict
from functools import partial
from math import pi
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Euler, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bl_common import (
    apply_modifiers,
    clip,
    coll,
    cube,
    cyl,
    empty,
    export_glb,
    finish,
    join,
    mat,
    mesh_obj,
    mute_clips,
    reset,
    setparent,
)

blend_path, glb_path, *render_dirs = map(Path, sys.argv[sys.argv.index("--") + 1:])
reset()
scene = bpy.context.scene
scene.render.fps = 30
scene.frame_start = 1
scene.frame_end = 37

# PBR material hierarchy:
# 1) Matte acoustic wall panels (rough 0.78-0.82, low metal)
# 2) Satin painted structural bulkheads (rough 0.50, metal 0.32)
# 3) High-metallic brushed door/window frames & armour trim (metal 0.82-0.85, rough 0.30-0.32)
# 4) Dark honed slate deck for crisp cyan guide-strip reflections (rough 0.26)
charcoal = mat("bulkhead_charcoal", (.038, .049, .062), .32, .50)
shadow = mat("gasket_graphite", (.011, .015, .020), .18, .58)
slate = mat("deck_honed_slate", (.030, .038, .046), .28, .26)
wall_matte = mat("wall_acoustic_matte", (.056, .067, .079), .04, .82)
wall_accent = mat("wall_acoustic_panel", (.092, .108, .122), .06, .78)
titanium = mat("titanium_satin", (.29, .33, .37), .84, .30)
steel = mat("gunmetal_brushed", (.135, .168, .192), .82, .32)
armour = mat("frame_armour_dark", (.048, .060, .074), .85, .31)
shaft_wall = mat("shaft_concrete_dark", (.012, .016, .022), .12, .74)
white = mat("ceramic_identification", (.68, .73, .75), .12, .48, (.26, .35, .38), .34)
mark = mat("paint_safety_ochre", (.58, .20, .028), .12, .54, (.34, .10, .009), .46)
amber = mat("light_interlock_amber", (.86, .27, .025), 0, .36, (1, .32, .04), 1.85)
cyan = mat("light_telemetry_cyan", (.05, .53, .69), 0, .32, (.07, .70, 1), 1.90)
shaft_blue = mat("light_shaft_cyan", (.04, .24, .35), 0, .46, (.05, .42, .60), 1.45)
lamp = mat("light_diffuser_warm", (.78, .67, .51), 0, .40, (1, .84, .60), 2.75)

# Dark smoked-glass backdrop for Screen_Floor (live canvas replaces material at runtime).
screen = mat("screen_floor_idle", (.0015, .003, .0045), 0, .74, (.002, .007, .010), .22)
screen_bsdf = screen.node_tree.nodes["Principled BSDF"]
if "Specular IOR Level" in screen_bsdf.inputs:
    screen_bsdf.inputs["Specular IOR Level"].default_value = 0

# Subtle smoked-glass rear viewport with crisp Fresnel reflectivity.
glass = mat("glass_rear_smoked", (.03, .07, .10), .05, .08, alpha=.20)
glass.use_backface_culling = True
glass_bsdf = glass.node_tree.nodes["Principled BSDF"]
if "IOR" in glass_bsdf.inputs:
    glass_bsdf.inputs["IOR"].default_value = 1.52
if "Specular IOR Level" in glass_bsdf.inputs:
    glass_bsdf.inputs["Specular IOR Level"].default_value = .65
if "Coat Weight" in glass_bsdf.inputs:
    glass_bsdf.inputs["Coat Weight"].default_value = .35
if "Coat Roughness" in glass_bsdf.inputs:
    glass_bsdf.inputs["Coat Roughness"].default_value = .06

cab_collection = coll("Cab geometry")
shaft_collection = coll("Shaft geometry")
landing_collection = coll("Landing door modules")
preview = coll("Preview studio")
root = empty("Elevator", c=cab_collection)
shell = empty("CabShell", parent=root, c=cab_collection)
cab = partial(cube, c=cab_collection, parent=shell)


def wall_liner_quad(name, y_center, x0, x1, material, collection, parent):
    """Build a chamfered wall liner strictly from planar quads so flat faces never crease."""
    y_lo, y_hi = y_center - .276, y_center + .276
    y_ch = y_center + .196
    z0, z1, z2, z3 = 1.080, 1.160, 2.405, 2.485
    # 8 boundary points in (y, z) with matching left-edge splits so front/back are 3 clean quads.
    ring = (
        (y_lo, z0),
        (y_ch, z0),
        (y_hi, z1),
        (y_hi, z2),
        (y_ch, z3),
        (y_lo, z3),
        (y_lo, z2),
        (y_lo, z1),
    )
    bm = bmesh.new()
    a = [bm.verts.new((x0, py, pz)) for py, pz in ring]
    b = [bm.verts.new((x1, py, pz)) for py, pz in ring]
    quads = ((0, 1, 2, 7), (7, 2, 3, 6), (6, 3, 4, 5))
    for i0, i1, i2, i3 in quads:
        bm.faces.new((a[i0], a[i1], a[i2], a[i3]))
        bm.faces.new((b[i3], b[i2], b[i1], b[i0]))
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = mesh_obj(name, bm)
    return finish(obj, material, collection, parent, bevel=.009, seg=1, smooth=False)


def hex_fastener(name, loc, axis, radius, collection, parent, head_mat=steel):
    """Flush countersunk industrial hex-socket fastener (flat-shaded, zero spherical shading)."""
    # axis is outward normal tuple: (+1,0,0), (-1,0,0), (0,+1,0), or (0,-1,0)
    nx, ny, _ = axis
    if nx != 0:
        rot = (0, pi / 2, 0)
        slot_half = (.0003, radius * .48, radius * .13)
    else:
        rot = (pi / 2, 0, 0)
        slot_half = (radius * .48, .0003, radius * .13)

    def flat_hex(part_name, offset, r, depth, material, verts=6):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=depth)
        o = mesh_obj(part_name, bm, (loc[0] + nx * offset, loc[1] + ny * offset, loc[2]))
        o.rotation_euler = Euler(rot, "XYZ")
        return finish(o, material, collection, parent, smooth=False)

    # Dark countersunk recess ring + flush hex head + dark slotted/socket centre
    flat_hex(name + " countersink", 0, radius * 1.18, .0012, shadow, verts=12)
    flat_hex(name, .0005, radius * .86, .0010, head_mat, verts=6)
    cube(name + " slot", (loc[0] + nx * .0011, loc[1] + ny * .0011, loc[2]),
         slot_half, shadow, c=collection, parent=parent, smooth=False)


def sill(box, x, y, half_depth):
    box("Threshold channel bed", (x, y, -.033), (.900, half_depth, .015), shadow)
    step = 2 * half_depth / 6
    for index in range(6):
        rail_y = y - half_depth + (index + .5) * step
        box("Threshold rail", (x, rail_y, -.011), (.900, step / 2 - .004, .011), titanium, bevel=.003)


# Coordinate space: Blender +Y toward the doorway, Z = 0 is the walking surface.
cab("Deck tray", (0, -.070, -.10), (1.35, 1.33, .087), charcoal, bevel=.025)
cab("Deck inset", (0, -.02, -.014), (1.17, 1.27, .014), slate, bevel=.01)
cab("Ceiling tray", (0, 0, 2.76), (1.35, 1.39, .085), charcoal, bevel=.025)

# Split portal lintel with a deep dark recessed overhead sliding rail pocket (y = 1.255..1.415).
cab("Portal lintel front", (0, 1.172, 2.545), (1.68, .082, .245), charcoal, bevel=.026)
cab("Portal lintel rear", (0, 1.452, 2.545), (1.68, .038, .245), charcoal, bevel=.018)
cab("Portal rail pocket ceiling", (0, 1.334, 2.630), (1.68, .105, .165), shadow, bevel=.012)
cab("Portal rail pocket front lining", (0, 1.254, 2.382), (1.66, .008, .082), shadow)
cab("Portal rail pocket rear lining", (0, 1.414, 2.382), (1.66, .008, .082), shadow)
cab("Portal overhead slide track upper", (0, 1.334, 2.426), (1.64, .036, .014), steel, bevel=.005)
for y in (1.304, 1.364):
    cab("Portal overhead slide track lower", (0, y, 2.376), (1.64, .008, .012), titanium, bevel=.004)
sill(cab, 0, 1.368, .120)
for y in (-.90, -.294, .313, .92):
    cab("Transverse deck joint", (0, y, .001), (1.165, .003, .001), shadow)
for side in (-1, 1):
    # Subtle cab floor perimeter guide inlays matching the honed slate reflections.
    cab("Deck edge channel", (side * .955, .10, .001), (.028, 1.08, .002), shadow)
    cab("Deck guide inlay", (side * .955, .10, .003), (.009, .96, .002), shaft_blue)

for side in (-1, 1):
    cab("Side load-bearing skin", (side * 1.312, -.015, 1.362), (.056, 1.322, 1.34), charcoal, bevel=.033)
    cab("Deck side nosing", (side * 1.20, -.03, -.006), (.029, 1.28, .012), steel, bevel=.006)
    cab("Low rub rail", (side * 1.235, -.055, .205), (.025, 1.23, .065), steel, bevel=.018)
    cab("Handrail shadow channel", (side * 1.24, -.15, .94), (.026, .95, .074), shadow, bevel=.012)
    cab("Handrail", (side * 1.17, -.155, .964), (.026, .88, .025), titanium, bevel=.019)
    for y in (-.99, .66):
        cab("Handrail shoe", (side * 1.21, y, .964), (.058, .033, .032), steel, bevel=.009)

    for index, y in enumerate((-.89, -.286, .318, .922)):
        x0, x1 = sorted((side * 1.248, side * 1.215))
        wall_liner_quad(
            "Acoustic accent wall liner" if index % 3 == 0 else "Acoustic matte wall liner",
            y, x0, x1,
            wall_accent if index % 3 == 0 else wall_matte,
            cab_collection, shell,
        )
        cab("Kick plate", (side * 1.233, y, .51), (.024, .278, .221), steel, bevel=.013)
        for z in (1.21, 2.39):
            hex_fastener(
                "Captive wall fastener",
                (side * 1.215, y - .214, z),
                (-side, 0, 0),
                .012,
                cab_collection,
                shell,
                head_mat=steel,
            )
    cab("Ceiling lamp trench", (side * .91, -.01, 2.665), (.126, 1.24, .075), shadow, bevel=.018)
    cab("Ceiling reflector", (side * .915, -.01, 2.599), (.077, 1.186, .018), titanium, bevel=.009)
    for y in (-.79, 0, .79):
        cab("Recessed overhead diffuser", (side * .915, y, 2.578), (.052, .351, .012), lamp, bevel=.006)

    # Portal jamb inner face sits at x = ±0.892 m so at DoorsOpen (x_pivot = ±1.247, leaf nose = ±0.837)
    # 5.5 cm of thick beveled interlocking blast-door edge remains visibly parked inside each pocket.
    cab("Portal pocket back skin", (side * 1.30, 1.466, 1.176), (.392, .024, 1.167), charcoal, bevel=.018)
    cab("Portal pocket end cap", (side * 1.690, 1.334, 1.176), (.023, .148, 1.166), charcoal, bevel=.012)
    cab("Portal pocket cover", (side * 1.106, 1.152, 1.179), (.172, .052, 1.159), steel, bevel=.024)
    cab("Portal inner jamb", (side * .932, 1.191, 1.179), (.040, .082, 1.175), titanium, bevel=.012)
    cab("Portal pocket recess lip", (side * .897, 1.270, 1.179), (.012, .020, 1.170), shadow)
    cab("Portal signal recess", (side * .985, 1.092, 1.185), (.042, .018, .924), shadow, bevel=.009)
    cab("Jamb upper signal", (side * .987, 1.071, 1.875), (.016, .008, .199), amber, bevel=.005)
    cab("Jamb lower signal", (side * .987, 1.071, .451), (.016, .008, .167), amber, bevel=.005)
    for i in range(6):
        cab("Portal pocket service slots", (side * 1.145, 1.09, .34 + i * .098), (.048, .008, .013), shadow)

for y in (-.77, -.38, .01, .40, .79):
    cab("Headliner cross-member", (0, y, 2.657), (.73, .026, .021), steel, bevel=.008)


# Each leaf has its own sliding origin at its bottom centre.
def door_leaf(name, center, direction, materials, collection, parent):
    x, y, z = center
    pivot = empty(name, center, parent, collection, "ARROWS", .15)
    leaf = partial(cube, c=collection, parent=pivot)
    face, armour_mat = materials
    # Heavy airtight blast door leaf (8.8 cm core + beveled interlocking nose & compression gasket).
    leaf("Sliding grained steel leaf", (x, y, z + 1.160), (.408, .044, 1.152), face, bevel=.018)
    # Beveled interlocking leading edge visible inside the pocket (5.5 cm) when DoorsOpen finishes.
    leaf("Interlocking blast edge", (x - direction * .384, y, z + 1.160), (.025, .047, 1.148), armour, bevel=.014)
    leaf("Airtight compression gasket", (x - direction * .406, y, z + 1.160), (.007, .028, 1.138), shadow, bevel=.004)
    # Overhead rail trolley hanger riding inside the deepened top rail pocket.
    leaf("Door trolley hanger", (x + direction * .14, y, z + 2.348), (.18, .022, .036), shadow, bevel=.006)
    for sign in (-1, 1):
        surface = y + sign * .050
        leaf("Floating armour panel", (x + direction * .045, surface, z + 1.25), (.308, .011, .704), armour_mat, bevel=.024)
        leaf("Linear tooling reveal", (x + direction * .262, surface + sign * .014, z + 1.33),
             (.009, .003, .542), shadow, bevel=.004)
        leaf("Toe impact guard", (x + direction * .035, surface, z + .297), (.302, .013, .124), armour_mat, bevel=.017)
        leaf("Lock interleaf", (x - direction * .374, surface, z + 1.160), (.020, .012, 1.119), shadow, bevel=.005)
        for level in (.86, 1.48):
            leaf("Lock position marker", (x - direction * .368, surface + sign * .009, z + level),
                 (.012, .006, .085), mark, bevel=.004)
    return pivot


def paired_doors(prefix, x, y, materials, collection, parent):
    for side, end in ((-1, "L"), (1, "R")):
        closed_x = side * .411
        pivot = door_leaf(f"{prefix}_{end}", (x + closed_x, y, 0), side, materials, collection, parent)
        # At 30 fps both clips last 36 frames (1.20 s). The closing tail backs off 6 mm and seats.
        for name, keys in (
            ("DoorsOpen", ((1, 0), (5, .025), (23, .72), (37, 1))),
            ("DoorsClose", ((1, 1), (7, .97), (30, 0), (33, .007), (37, 0))),
        ):
            clip(pivot, name, [(frame, {("location", 0): closed_x + side * .836 * fraction})
                               for frame, fraction in keys])


paired_doors("DoorCab", 0, 1.334, (titanium, steel), cab_collection, root)

# The standalone landing modules are parked in the source/export for extraction by name.
# Their own origin is the sill centre and -Z faces the landing after export.
for index, (name, face, accent) in enumerate((
    ("DoorOutside_Main", titanium, amber), ("DoorOutside_Basement", steel, cyan)
)):
    x = 5.0 + index * 4.0
    landing = empty(name, (x, 0, 0), c=landing_collection)
    landing_box = partial(cube, c=landing_collection, parent=landing)
    landing_box("Landing header bridge", (x, 0, 2.515), (1.68, .148, .098), charcoal, bevel=.020)
    landing_box("Landing header face", (x, .079, 2.467), (1.68, .075, .145), charcoal, bevel=.018)
    landing_box("Landing header rear lining", (x, -.147, 2.468), (1.68, .019, .141), charcoal)
    for rail_y in (-.098, -.038):
        landing_box("Landing overhead slide track", (x, rail_y, 2.376), (1.64, .008, .012), titanium, bevel=.004)
    sill(landing_box, x, 0, .185)
    for side in (-1, 1):
        landing_box("Landing pocket back skin", (x + side * 1.28, -.168, 1.158), (.412, .021, 1.155), charcoal, bevel=.012)
        landing_box("Landing pocket end cap", (x + side * 1.692, -.013, 1.158), (.022, .168, 1.155), charcoal, bevel=.012)
        landing_box("Landing pocket face", (x + side * 1.285, .155, 1.16), (.370, .025, 1.148), steel, bevel=.022)
        landing_box("Landing jamb", (x + side * .932, .061, 1.165), (.040, .122, 1.158), titanium, bevel=.012)
        landing_box("Landing jamb light", (x + side * .985, .185, 1.80), (.019, .008, .26), accent, bevel=.006)
    paired_doors(name, x, -.068, (face, charcoal), landing_collection, landing)


def quad(name, x, y, z, width, height, material, parent, toward_cab=True, yaw=0):
    # Vertex order gives an upright UV and +Z (Three.js) normal on the front indicator.
    sign = 1 if toward_cab else -1
    verts = [(sign * dx * width / 2, 0, dz * height / 2) for dx, dz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new(name="UVMap")
    for loop, coord in zip(uv.data, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop.uv = coord
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = (x, y, z)
    obj.rotation_euler.z = yaw
    return finish(obj, material, cab_collection, parent, smooth=False)


# Recessed dark smoked-glass Screen_Floor housing (cleanly framed, nothing overlapping its face).
cab("Floor indicator outer shroud", (0, 1.078, 2.531), (.392, .042, .158), armour, bevel=.018)
cab("Floor indicator recess", (0, 1.052, 2.531), (.346, .018, .142), shadow, bevel=.008)
quad("Screen_Floor", 0, 1.033, 2.531, .649, .270, screen, root)
cab("Status bar recess", (0, 1.055, 2.342), (.45, .023, .017), shadow, bevel=.008)
cab("Light_Status", (0, 1.028, 2.343), (.421, .008, .007), amber, bevel=.004)

empty("CamElevator", (.05, -.85, 1.65), root, cab_collection, "ARROWS")
empty("CamElevatorLook", (0, 1.30, 1.50), root, cab_collection)
empty("CamElevatorLookRear", (0, -1.335, 1.64), root, cab_collection)
empty("Light_Cabin", (0, -.15, 2.43), root, cab_collection)
empty("Light_Threshold", (0, 1.05, 2.22), root, cab_collection)


def label(name, value, loc, size, material, collection, parent=None, rot=None, rear=False, spacing=1.18):
    data = bpy.data.curves.new(name, "FONT")
    data.body = value
    data.align_x = "CENTER"
    data.align_y = "CENTER"
    data.size = size
    data.space_character = spacing
    # Flat outline lettering stays legible without dense curve fans.
    data.resolution_u = data.render_resolution_u = 3
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot if rot is not None else (pi / 2, 0, pi if rear else 0)
    data.materials.append(material)
    if parent:
        setparent(obj, parent)
    return obj


# A status OLED and three flush keycaps share one brushed-metal panel.
console = partial(cube, c=cab_collection, parent=shell)
console("Control saddle", (1.207, .535, 1.386), (.059, .170, .325), shadow, bevel=.024)
console("Control panel steel bezel", (1.151, .535, 1.386), (.013, .148, .303), steel, bevel=.014)
console("Control screen recess", (1.138, .535, 1.552), (.009, .120, .095), shadow, bevel=.007)
quad("Screen_Status", 1.126, .535, 1.551, .218, .166, screen, root, yaw=-pi / 2)
console("Status OLED separator", (1.125, .535, 1.528), (.001, .086, .003), shaft_blue)
console("Panel status pip", (1.123, .461, 1.570), (.002, .012, .009), amber)
for side in (-1, 1):
    for z in (1.108, 1.665):
        hex_fastener("Control bezel fastener", (1.138, .535 + side*.128, z),
                     (-1, 0, 0), .007, cab_collection, shell)

for z, floor, led in ((1.391, "L2", white), (1.284, "L1", white), (1.177, "B1", cyan)):
    console("Control switch recess", (1.138, .535, z), (.005, .129, .043), shadow, bevel=.004)
    console(f"Btn_Floor_{floor}", (1.134, .535, z), (.004, .116, .035), armour, bevel=.004)
    console(f"Light_Floor_{floor}", (1.128, .612, z), (.002, .004, .019), led)
    label(f"Keycap legend {floor}", floor, (1.127, .535, z), .055,
          white, cab_collection, shell, rot=(pi / 2, 0, -pi / 2))

# The runtime can replace Screen_Status with its own phase text. This is the preview state.
label("Control readout identity", "LIFT 01", (1.122, .535, 1.589), .028, white, cab_collection, shell, rot=(pi / 2, 0, -pi / 2))
label("Control readout preview", "B1  READY", (1.122, .535, 1.499), .028, cyan, preview, rot=(pi / 2, 0, -pi / 2))

# Rear bulkhead & deeply recessed dark beveled armored observation window frame.
cab("Aft window lower bulkhead", (0, -1.312, .434), (1.29, .073, .433), charcoal, bevel=.022)
cab("Aft window upper bulkhead", (0, -1.314, 2.504), (1.29, .079, .164), charcoal, bevel=.022)
for side in (-1, 1):
    cab("Window shoulder", (side * 1.178, -1.297, 1.596), (.153, .097, .808), armour, bevel=.026)
    # Deeply recessed beveled dark armored inner frame stepping inward from y=-1.24 to y=-1.43.
    cab("Window armour outer jamb", (side * 1.055, -1.315, 1.575), (.056, .075, .765), armour, bevel=.018)
    cab("Window armour inner recess", (side * 1.008, -1.375, 1.575), (.026, .055, .748), shadow, bevel=.009)
    cab("Aft lamp recess channel", (side * 1.162, -1.196, 1.565), (.026, .012, .535), shadow, bevel=.005)
    cab("Aft identification lamp", (side * 1.162, -1.189, 1.565), (.014, .008, .492), cyan, bevel=.004)
    # Flush rectangular clamp brackets + countersunk hex fasteners replacing spherical endcaps.
    for z in (1.055, 2.075):
        cab("Aft lamp end clamp", (side * 1.162, -1.192, z), (.028, .014, .024), armour, bevel=.005)
        hex_fastener("Window frame fastener", (side * 1.162, -1.178, z), (0, 1, 0), .010,
                     cab_collection, shell, head_mat=steel)

cab("Window sill extrusion", (0, -1.315, .848), (1.090, .092, .052), armour, bevel=.018)
cab("Window sill inner step", (0, -1.375, .872), (1.025, .048, .022), shadow, bevel=.008)
cab("Window header extrusion", (0, -1.315, 2.292), (1.095, .088, .056), armour, bevel=.018)
cab("Window header inner step", (0, -1.375, 2.266), (1.025, .048, .022), shadow, bevel=.008)
# Slim recessed dark armored center mullion replacing the bright silver divider.
cab("Window armour mullion", (0, -1.345, 1.566), (.022, .036, .695), armour, bevel=.008)
cab("Window mullion gasket", (0, -1.310, 1.566), (.011, .006, .685), shadow)

for name, x in (("Glass_Rear_L", -.51), ("Glass_Rear_R", .51)):
    quad(name, x, -1.333, 1.565, .995, 1.381, glass, root, toward_cab=False)

cab("Bulkhead equipment plaque", (0, -1.226, .396), (.400, .023, .088), steel, bevel=.016)
for x in (-.374, .374):
    hex_fastener("Plaque retaining stud", (x, -1.203, .396), (0, 1, 0), .010,
                 cab_collection, shell, head_mat=titanium)

label("Window header legend", "OBSERVATION  /  SHAFT", (0, -1.226, 2.385), .067, white, cab_collection, shell, rear=True)
label("Cab number plate", "W.LI LAB   /   LIFT 01", (0, -1.198, .397), .045, white, cab_collection, shell, rear=True)
label("Portal header legend", "W.LI LAB", (0, 1.066, 2.712), .046, white, cab_collection, shell)
label("Portal service marking", "01", (-1.148, 1.095, 2.209), .080, white, cab_collection, shell)

# Deep rear shaft with 2.2 m extra depth, dark back wall, grazing-lit vertical spines/cables,
# and two vertical tiling sets (8.0 m period) carrying crisp L1/B1 + elevation scale markings.
shaft = empty("Shaft", parent=root, c=shaft_collection)
near_labels = ("B1  -60M", "-30M", "L1  00M", "L2  +50M")
far_labels = {0: "SHAFT 01", 2: "SECTOR B1", 4: "SECTOR L2"}

for name, y, pitch in (("ShaftLoopNear", -2.28, 2.0), ("ShaftLoopFar", -4.70, 1.6)):
    loop = empty(name, parent=shaft, c=shaft_collection)
    parts = partial(cube, c=shaft_collection, parent=loop)
    count = round(8 / pitch)
    for i in range(-count - 1, count):
        z = .57 + i * pitch
        w = 1.72 if name == "ShaftLoopNear" else 2.75
        parts("Shaft cross-brace", (0, y, z), (w, .106, .092), charcoal, bevel=.014)
        parts("Shaft cross-brace flange", (0, y + .112, z + .026), (w, .022, .026), steel, bevel=.005)
        for x in (-w * .74, w * .74):
            parts("Shaft passing marker", (x, y + .142, z + .015), (.210, .016, .032), shaft_blue, bevel=.006)
        if i % count == 0:
            parts("Shaft index lamp", (0, y + .145, z + .015), (.172, .018, .026), amber, bevel=.005)

        if name == "ShaftLoopNear":
            # Vertical elevation ruler scale & crisp L1/B1 depth markings tiled per 8 m period.
            tag = near_labels[i % len(near_labels)]
            for side_s in (-1, 1):
                parts("Shaft scale rail", (side_s * .92, y + .095, z + 1.0), (.024, .016, 1.0), armour)
                for step in range(4):
                    tz = z + .25 + step * .50
                    major = step in (0, 2)
                    parts("Shaft scale tick", (side_s * (.84 if major else .87), y + .115, tz),
                          (.060 if major else .032, .008, .010 if major else .006),
                          cyan if step == 0 else white)
            # Stenciled sector plaque visible cleanly inside the left pane of the rear window.
            parts("Shaft level plaque", (-.54, y + .108, z + .98), (.39, .012, .100), shadow, bevel=.004)
            label(f"ShaftNear_{i}", tag, (-.54, y + .126, z + .98), .115,
                  cyan if ("B1" in tag or "L1" in tag) else white,
                  shaft_collection, loop, rear=True, spacing=1.10)
        else:
            # A layer must repeat at exactly 8 m, including its stencils.
            ftag = far_labels.get(i % count)
            if ftag:
                # Stencil plates project forward of the power conduits: at phone
                # resolution a cable across a letter can erase the whole stroke.
                # The runtime rear eye is Blender y=+0.25, not inside the
                # rear window. Clear both foreground rails and the aperture:
                # use a compact plate entirely within one glazed pane.
                parts("Shaft far stencil band", (.63, y + 2.662, z + 1.00), (.59, .012, .085), shadow)
                label(f"ShaftFar_{i}", ftag, (.63, y + 2.680, z + 1.00), .158, white,
                      shaft_collection, loop, rear=True, spacing=1.14)

fixed = partial(cube, c=shaft_collection, parent=shaft)
# Pushed 2.22 m farther back than before (y = -6.45) and darker for deep-shaft depth falloff.
fixed("Shaft back wall", (0, -6.45, 1.2), (3.85, .16, 6.2), shaft_wall, bevel=.025)
# Dark upper/lower light baffles create natural deep-shaft falloff at the extremes.
fixed("Shaft upper void baffle", (0, -4.10, 4.90), (3.80, 2.60, .18), shadow)
fixed("Shaft lower void baffle", (0, -4.10, -2.40), (3.80, 2.60, .18), shadow)
for side in (-1, 1):
    fixed("Shaft side shadow wall", (side * 3.10, -4.10, 1.2), (.16, 2.60, 6.2), shaft_wall)

# Layered vertical steel spines and metallic power cables at two depths for strong grazing rim light.
for x in (-2.25, -1.30, 1.30, 2.25):
    fixed("Vertical shaft spine near", (x, -3.35, 1.2), (.095, .155, 5.8), steel, bevel=.012)
for x in (-1.85, -.78, .78, 1.85):
    fixed("Vertical shaft spine far", (x, -5.55, 1.2), (.115, .160, 5.8), armour, bevel=.012)
for i, x in enumerate((-1.52, -.70, .74, 1.56)):
    cyl("Shaft power conduit", (x, -3.05 + .18 * (i % 2), 1.2), .030 + .008 * (i % 2), 9.6,
        titanium, c=shaft_collection, parent=shaft, verts=10)
    fixed("Shaft rail reflector", (x, -3.22, 1.45), (.014, .010, 4.2), shaft_blue, bevel=.004)
for x in (-1.12, -.32, .38, 1.18):
    cyl("Shaft tension cable", (x, -4.15, 1.2), .014, 9.6, steel, c=shaft_collection, parent=shaft, verts=8)


def closed_pose():
    mute_clips()
    scene.frame_set(1)
    for obj in scene.objects:
        if obj.name.startswith(("DoorCab_", "DoorOutside_")) and obj.animation_data:
            assert {track.name for track in obj.animation_data.nla_tracks} == {"DoorsOpen", "DoorsClose"}
            assert all(round(strip.frame_end - strip.frame_start) == 36
                       for track in obj.animation_data.nla_tracks for strip in track.strips)
            obj.location.x = -.411 if obj.name.endswith("_L") else .411
    bpy.context.view_layer.update()


closed_pose()


def area(name, pos, target, power, color, width, height, glossy=True, spread=None):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.color = color
    data.shape = "RECTANGLE"
    data.size = width
    data.size_y = height
    if spread is not None:
        data.spread = spread
    obj = bpy.data.objects.new(name, data)
    preview.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    if not glossy:
        obj.visible_glossy = False
    return obj


def camera(name, pos, look, lens):
    data = bpy.data.cameras.new(name)
    data.lens = lens
    data.clip_start = .035
    obj = bpy.data.objects.new(name, data)
    preview.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    return obj


def reveal_corridor():
    # Preview set illustrating the reveal. Neon supplies the real destination.
    stage = partial(cube, c=preview)
    stage("Server corridor deck", (0, 4.7, -.09), (1.54, 3.22, .089), slate, bevel=.020)
    stage("Server corridor roof", (0, 4.7, 2.74), (1.54, 3.22, .102), charcoal, bevel=.020)
    stage("Server corridor bulkhead", (0, 7.77, 1.31), (1.54, .12, 1.40), steel, bevel=.025)
    stage("Server corridor end gate frame", (0, 7.58, 1.16), (.736, .15, 1.15), charcoal, bevel=.033)
    stage("Server corridor end gate", (0, 7.41, 1.13), (.625, .04, 1.065), shadow, bevel=.034)
    stage("Corridor end gate light", (0, 7.335, 2.13), (.57, .022, .025), cyan, bevel=.006)
    # Sized to fit cleanly inside the 1.25 m corridor end door panel with wide left/right margins.
    stage("Corridor destination plaque", (0, 7.356, 1.79), (.54, .015, .096), armour, bevel=.009)
    inscription = label("Corridor destination", "B1 / SERVER CORE", (0, 7.338, 1.79), .109,
                        white, preview, spacing=1.06)
    bpy.context.view_layer.update()
    assert .80 < inscription.dimensions.x < 1.01
    for side in (-1, 1):
        stage("Corridor outer lining", (side * 1.56, 4.66, 1.33), (.10, 3.25, 1.36), charcoal)
        stage("Corridor deck channel", (side * .955, 4.66, .009), (.057, 3.09, .008), shadow)
        for i in range(4):
            y = 1.70 + i * 1.46
            stage("Corridor structural pier", (side * 1.327, y, 1.29), (.127, .13, 1.30), steel, bevel=.022)
            stage("Corridor beam mount", (side * 1.215, y, 2.50), (.13, .132, .082), titanium, bevel=.019)
            stage("Corridor horizontal baffle", (0, y, 2.577), (1.34, .132, .079), charcoal, bevel=.020)
            stage("Corridor downlight", (0, y + .035, 2.495), (.64, .027, .018), cyan, bevel=.006)
            stage("Corridor guide inlay", (side * .955, y + .586, .022), (.020, .42, .008), cyan, bevel=.004)
            stage("Corridor rack face", (side * 1.433, y + .658, 1.16), (.064, .38, 1.035), shadow, bevel=.028)
            for j in range(5):
                stage("Server drawer", (side * 1.36, y + .658, .56 + j * .28), (.018, .331, .098), steel, bevel=.004)
                stage("Server rack readout", (side * 1.334, y + .82, .54 + j * .28), (.006, .052, .018), cyan if j % 3 else amber)
    for y in (2.8, 4.9, 7.0):
        area("Server corridor wash", (0, y, 2.40), (0, y + .25, 0), 58, (.52, .78, 1), 1.42, .96, glossy=False)


# High-contrast glowing preview floor digit centered on the dark smoked-glass Screen_Floor backdrop.
preview_digit_mat = mat("preview_floor_digit", (.55, .96, 1.0), 0, .18, (.38, .92, 1.0), 3.6)
label("Floor display preview", "B1", (0, 1.028, 2.531), .172, preview_digit_mat, preview, spacing=1.12)
reveal_corridor()

interior = camera("Cabin and shaft", (.44, 1.10, 1.65), (-.13, -1.30, 1.405), 17.5)
camera("Doors open to B1", (.16, -1.25, 1.65), (.015, 3.45, 1.36), 17)

# Studio lighting: disable glossy specular rectangles on interior fill panels so Screen_Floor
# stays uniformly dark smoked glass and flat walls stay artifact-free.
area("Warm overhead practical", (0, -.15, 2.55), (0, -.10, .30), 118, (1, .84, .68), 1.15, 1.40, glossy=False)
area("Cool interior bounce", (-.42, .25, 1.92), (.12, -.85, 1.45), 34, (.61, .81, 1), 1.10, .72, glossy=False)
area("Threshold soft spill", (0, 1.95, 2.15), (0, -.50, .55), 52, (.50, .74, 1), 1.15, .58, glossy=False)
# Grazing rim lights inside the deeper shaft accentuate vertical steel ribs, cables & markings
# while letting upper/lower extremes and the recessed back wall fall into deep shadow.
area("Shaft grazing rim R", (2.35, -3.15, 1.85), (-1.40, -3.75, 1.45), 135, (.34, .68, 1), .42, 2.20, spread=.72)
area("Shaft grazing rim L", (-2.35, -3.65, 1.65), (1.30, -4.45, 1.25), 95, (.48, .76, 1), .38, 1.95, spread=.70)
area("Shaft deep accent", (1.65, -4.90, 1.95), (-.80, -5.30, 1.30), 55, (.24, .58, .92), .36, 1.75, spread=.65)

scene.world = bpy.data.worlds.new("Elevator low industrial ambience")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.06, .08, .11, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = .14
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.cycles.transparent_max_bounces = 4
scene.render.resolution_x = 1600
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 94
scene.view_settings.view_transform = "AgX"
scene.camera = interior
for screen_layout in bpy.data.screens:
    for editor in screen_layout.areas:
        if editor.type == "VIEW_3D":
            editor.spaces.active.region_3d.view_perspective = "CAMERA"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path.resolve()), compress=True)

# Merge disposable export meshes by material and transform owner to cut browser draw calls.
bpy.context.view_layer.layer_collection.children[preview.name].exclude = True
join([bpy.data.objects["Light_Status"], bpy.data.objects["Panel status pip"]], "Light_Status")
groups = defaultdict(list)
preserved = {"Screen_Floor", "Screen_Status", "Light_Status", "Glass_Rear_L", "Glass_Rear_R"}
depsgraph = bpy.context.evaluated_depsgraph_get()
for collection in (cab_collection, shaft_collection, landing_collection):
    for obj in list(collection.objects):
        if obj.type == "FONT":
            # The saved source keeps the editable type. Tessellate only the export copy.
            mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph))
            copied = bpy.data.objects.new(obj.name + " Mesh", mesh)
            collection.objects.link(copied)
            copied.parent = obj.parent
            copied.matrix_basis = obj.matrix_basis.copy()
            obj.hide_set(True)
            obj = copied
        if obj.type == "MESH" and obj.name not in preserved and not obj.name.startswith(("Btn_Floor_", "Light_Floor_")):
            groups[(obj.parent.name, obj.data.materials[0].name)].append(obj)
for (parent, material), objects in groups.items():
    for obj in objects:
        for modifier in list(obj.modifiers):
            if modifier.type == "BEVEL":
                if modifier.width < .008:
                    obj.modifiers.remove(modifier)
                else:
                    modifier.segments = 1
        apply_modifiers(obj)
    if len(objects) > 1:
        join(objects, f"{parent} {material}")
export_glb(str(glb_path.resolve()))

if render_dirs:
    bpy.ops.wm.open_mainfile(filepath=str(blend_path.resolve()))
    scene = bpy.context.scene
    render_dir = render_dirs[0]
    render_dir.mkdir(parents=True, exist_ok=True)
    for camera_name, filename, frame in (
        ("Cabin and shaft", "elevator_cabin.jpg", 1),
        ("Doors open to B1", "elevator_open.jpg", 37),
    ):
        for name in ("DoorCab_L", "DoorCab_R"):
            bpy.data.objects[name].animation_data.nla_tracks["DoorsOpen"].mute = frame == 1
        scene.frame_set(frame)
        assert abs(abs(bpy.data.objects["DoorCab_L"].location.x) - (.411 if frame == 1 else 1.247)) < .001
        if frame != 1:
            for name in ("Light_Status", "Panel status pip"):
                bpy.data.objects[name].data.materials[0] = bpy.data.materials["light_telemetry_cyan"]
        scene.camera = bpy.data.objects[camera_name]
        scene.render.filepath = str((render_dir / filename).resolve())
        bpy.ops.render.render(write_still=True)
