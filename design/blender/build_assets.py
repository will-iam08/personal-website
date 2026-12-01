"""Build original GLB assets for the W.Li Lab mockup (Blender 4.2, run headless).
Blender is Z-up, +Y forward; glTF export converts to Y-up, -Z forward (three.js)."""
import bpy, bmesh, math, os, sys

OUT = sys.argv[sys.argv.index("--") + 1]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


MATS = {}


def mat(name, color, metal=0.0, rough=0.5, emit=None, strength=0.0, alpha=1.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
    MATS[name] = m
    return m


def setparent(o, p):
    bpy.context.view_layer.update()
    o.parent = p
    o.matrix_parent_inverse = p.matrix_world.inverted()


def finish(o, m, bevel=0.0, seg=3, smooth=True, parent=None):
    if bevel > 0:
        md = o.modifiers.new("bevel", "BEVEL")
        md.width = bevel
        md.segments = seg
        md.limit_method = "ANGLE"
    if m:
        o.data.materials.append(m)
    if smooth:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        try:
            bpy.ops.object.shade_smooth_by_angle(angle=0.6)
        except Exception:
            bpy.ops.object.shade_smooth()
        o.select_set(False)
    if parent:
        setparent(o, parent)
    return o


def cube(name, loc, half, m, bevel=0.0, seg=3, parent=None, smooth=True):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = half
    bpy.ops.object.transform_apply(scale=True)
    return finish(o, m, bevel, seg, smooth, parent)


def cyl(name, loc, r, depth, m, verts=24, rot=(0, 0, 0), bevel=0.0, parent=None, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    return finish(o, m, bevel, 2, True, parent)


def sphere(name, loc, scale, m, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    return finish(o, m, 0, 0, True, parent)


def edit_verts(o, fn):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for v in bm.verts:
        fn(v.co)
    bm.to_mesh(o.data)
    bm.free()


def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    bpy.context.scene.collection.objects.link(o)
    if parent:
        setparent(o, parent)
    return o


def export(name):
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name), export_format="GLB", export_apply=True)


# ---------------------------------------------------------------- shuttle
def shuttle():
    reset()
    MATS.clear()
    hull = mat("hull", (0.78, 0.8, 0.84), 0.55, 0.32)
    hull2 = mat("hull_dark", (0.16, 0.17, 0.2), 0.6, 0.4)
    paint = mat("paint_amber", (0.95, 0.55, 0.08), 0.2, 0.4)
    glass = mat("glass", (0.02, 0.05, 0.09), 0.9, 0.05, emit=(0.1, 0.6, 0.9), strength=0.6)
    cyan = mat("light_cyan", (0.1, 0.9, 1.0), 0, 0.4, emit=(0.0, 0.9, 1.0), strength=8)
    amber = mat("light_amber", (1.0, 0.7, 0.2), 0, 0.4, emit=(1.0, 0.62, 0.1), strength=6)
    red = mat("light_red", (1, 0.1, 0.1), 0, 0.4, emit=(1, 0.05, 0.05), strength=8)
    green = mat("light_green", (0.1, 1, 0.3), 0, 0.4, emit=(0.1, 1, 0.3), strength=8)
    mag = mat("light_magenta", (1, 0.2, 0.85), 0, 0.4, emit=(1, 0.17, 0.84), strength=4)

    root = empty("Shuttle", (0, 0, 0))
    body = cube("Body", (0, 0, 1.7), (1.55, 4.6, 0.95), hull, 0.55, 5, root)
    nose = cube("Nose", (0, 5.6, 1.55), (1.25, 1.9, 0.72), hull, 0.5, 5, root)
    edit_verts(nose, lambda c: (setattr(c, "x", c.x * (0.5 if c.y > 0 else 1)), setattr(c, "z", c.z * (0.62 if c.y > 0 else 1))))
    sphere("Canopy", (0, 3.9, 2.45), (1.05, 1.7, 0.62), glass, root)
    fin = cube("Fin", (0, -2.6, 3.0), (0.12, 1.7, 0.85), hull2, 0.08, 2, root)
    edit_verts(fin, lambda c: setattr(c, "y", c.y - (0.9 if c.z > 0 else 0)))
    cube("FinLight", (0, -3.55, 3.85), (0.14, 0.14, 0.14), red, 0, 0, root)
    for s in (-1, 1):
        w = cube(f"Wing{'L' if s < 0 else 'R'}", (s * 3.4, -1.0, 1.25), (2.0, 1.55, 0.13), hull, 0.09, 2, root)
        edit_verts(w, lambda c, s=s: (setattr(c, "y", c.y - (1.5 if c.x * s > 0 else 0)), setattr(c, "z", c.z - (0.35 if c.x * s > 0 else 0))))
        cube(f"WingStripe{s}", (s * 3.3, -0.25, 1.39), (1.6, 0.18, 0.02), paint, 0, 0, root, False)
        cube(f"NavLight{s}", (s * 5.35, -2.4, 0.95), (0.16, 0.25, 0.1), green if s > 0 else red, 0, 0, root)
        eng = cyl(f"Engine{s}", (s * 1.35, -4.9, 1.45), 0.78, 2.6, hull2, 24, (math.pi / 2, 0, 0), 0.08, root)
        cyl(f"EngineRing{s}", (s * 1.35, -6.15, 1.45), 0.8, 0.16, paint, 24, (math.pi / 2, 0, 0), 0, root)
        cyl(f"EngineGlow{s}", (s * 1.35, -6.24, 1.45), 0.58, 0.06, cyan, 24, (math.pi / 2, 0, 0), 0, root)
        cube(f"SideStripe{s}", (s * 1.56, 0.6, 1.95), (0.02, 3.4, 0.07), paint, 0, 0, root, False)
        cube(f"SideLight{s}", (s * 1.56, 0.6, 1.45), (0.02, 3.6, 0.035), cyan, 0, 0, root, False)
        for k in range(4):
            cube(f"Greeble{s}{k}", (s * 1.45, -3.2 + k * 0.7, 2.62), (0.22, 0.25, 0.08), hull2, 0.03, 1, root)
    cube("Underglow", (0, 0, 0.72), (1.2, 4.0, 0.01), mag, 0, 0, root, False)
    for s in (-1, 1):
        cube(f"LandLight{s}", (s * 0.9, 6.2, 1.0), (0.18, 0.1, 0.1), amber, 0, 0, root)
    # landing gear (separate group so it can retract)
    gear = empty("Gear", (0, 0, 0), root)
    for i, (x, y) in enumerate(((0, 4.6), (-1.2, -2.8), (1.2, -2.8))):
        cyl(f"Strut{i}", (x, y, 0.45), 0.12, 0.9, hull2, 12, (0, 0, 0), 0, gear)
        cyl(f"Foot{i}", (x, y, 0.05), 0.42, 0.12, hull2, 16, (0, 0, 0), 0.03, gear)
    # rear ramp, hinged at the bottom of the rear face; extends up when closed
    hinge = empty("Ramp", (0, -4.62, 0.86), root)
    cube("RampPanel", (0, -4.62, 0.86 + 1.25), (1.05, 0.08, 1.25), hull2, 0.04, 2, hinge)
    cube("RampStripe", (0, -4.71, 0.86 + 2.35), (1.0, 0.01, 0.06), amber, 0, 0, hinge, False)
    for k in range(5):
        cube(f"RampTread{k}", (0, -4.55, 0.86 + 0.35 + k * 0.45), (0.95, 0.03, 0.04), hull, 0, 0, hinge, False)
    cube("BayLight", (0, -4.7, 2.05), (0.95, 0.01, 1.15), amber, 0, 0, root, False)
    export("shuttle.glb")


# ---------------------------------------------------------------- sky station
def station():
    reset()
    MATS.clear()
    deck = mat("deck", (0.1, 0.11, 0.14), 0.5, 0.35)
    metal = mat("metal", (0.55, 0.58, 0.64), 0.8, 0.3)
    dark = mat("dark", (0.06, 0.065, 0.08), 0.6, 0.45)
    glass = mat("glass", (0.3, 0.6, 0.8), 0.1, 0.05, alpha=0.18)
    cyan = mat("light_cyan", (0.1, 0.9, 1.0), 0, 0.4, emit=(0.0, 0.9, 1.0), strength=6)
    amber = mat("light_amber", (1.0, 0.7, 0.2), 0, 0.4, emit=(1.0, 0.62, 0.1), strength=5)
    mag = mat("light_magenta", (1, 0.2, 0.85), 0, 0.4, emit=(1, 0.17, 0.84), strength=5)
    white = mat("light_white", (0.9, 0.95, 1), 0, 0.4, emit=(0.85, 0.95, 1.0), strength=5)
    paint = mat("paint_amber", (0.95, 0.55, 0.08), 0.2, 0.45)

    root = empty("Station", (0, 0, 0))
    cube("Deck", (0, 0, -0.6), (26, 7, 0.6), deck, 0.25, 3, root)
    cube("DeckUnder", (0, 0, -2.0), (24, 5.5, 0.9), dark, 0.3, 2, root)
    cube("EdgeLight", (0, 7.02, -0.1), (26, 0.04, 0.05), cyan, 0, 0, root, False)
    cube("SafetyLine", (0, 6.3, 0.005), (26, 0.18, 0.005), paint, 0, 0, root, False)
    for x in range(-24, 25, 3):
        cube(f"FloorSeam{x}", (x, 0, 0.004), (0.02, 7, 0.004), dark, 0, 0, root, False)
    # pillars and canopy
    for x in range(-20, 21, 8):
        cyl(f"Pillar{x}", (x, -4.6, 3.8), 0.38, 7.6, metal, 20, (0, 0, 0), 0.05, root)
        cube(f"PillarLight{x}", (x, -4.2, 3.8), (0.05, 0.02, 3.2), cyan, 0, 0, root, False)
    roof = cube("Canopy", (0, -1.2, 7.9), (26.5, 6.0, 0.22), metal, 0.2, 3, root)
    roof.rotation_euler = (0.07, 0, 0)
    for y in (-4, -1, 2):
        c = cube(f"CanopyLight{y}", (0, y, 7.62 + y * 0.07), (25, 0.08, 0.03), white, 0, 0, root, False)
    # back glass wall and rail
    cube("BackGlass", (0, -6.85, 3.2), (26, 0.06, 3.2), glass, 0, 0, root, False)
    cube("BackFrame", (0, -6.85, 6.45), (26, 0.12, 0.1), metal, 0.03, 1, root)
    # front railing with a gate gap in the middle
    for x in [i for i in range(-25, 26, 2) if abs(i) > 3]:
        cyl(f"RailPost{x}", (x, 6.7, 0.55), 0.05, 1.1, metal, 8, (0, 0, 0), 0, root)
    for s in (-1, 1):
        cube(f"RailTop{s}", (s * 14.5, 6.7, 1.12), (11, 0.05, 0.04), metal, 0, 0, root, False)
        cube(f"RailGlass{s}", (s * 14.5, 6.7, 0.55), (11, 0.02, 0.5), glass, 0, 0, root, False)
        cube(f"GatePost{s}", (s * 3.2, 6.7, 1.6), (0.18, 0.18, 1.6), metal, 0.04, 2, root)
        cube(f"GateLight{s}", (s * 3.2, 6.9, 1.6), (0.06, 0.02, 1.4), amber, 0, 0, root, False)
    cube("GateBeam", (0, 6.7, 3.3), (3.4, 0.18, 0.16), metal, 0.04, 2, root)
    cube("GateBeamLight", (0, 6.9, 3.3), (3.0, 0.02, 0.05), amber, 0, 0, root, False)
    # benches and lamps
    for x in (-16, -10, 10, 16):
        cube(f"Bench{x}", (x, -3.0, 0.45), (1.6, 0.4, 0.06), metal, 0.03, 2, root)
        for s in (-1, 1):
            cube(f"BenchLeg{x}{s}", (x + s * 1.3, -3.0, 0.22), (0.06, 0.35, 0.22), dark, 0, 0, root)
    for x in (-22, -6, 6, 22):
        cyl(f"Lamp{x}", (x, 5.8, 1.8), 0.07, 3.6, metal, 10, (0, 0, 0), 0, root)
        cube(f"LampHead{x}", (x, 5.6, 3.6), (0.35, 0.5, 0.08), white, 0.02, 1, root)
    # departure board (three.js maps a canvas onto BoardScreen)
    cube("BoardFrame", (9, -6.6, 4.4), (3.2, 0.18, 1.25), dark, 0.06, 2, root)
    cube("BoardTrim", (9, -6.4, 5.68), (3.2, 0.02, 0.03), mag, 0, 0, root, False)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(9, -6.41, 4.4), rotation=(math.pi / 2, 0, 0))
    scr = bpy.context.object
    scr.name = "BoardScreen"
    scr.scale = (6.0, 2.2, 1)
    bpy.ops.object.transform_apply(scale=True)
    scr.data.materials.append(mat("screen", (0.02, 0.03, 0.05), 0, 0.6))
    setparent(scr, root)
    # gangway and landing pad
    cube("Gangway", (0, 10.2, -0.25), (2.4, 3.4, 0.25), deck, 0.06, 2, root)
    for s in (-1, 1):
        cube(f"GangLight{s}", (s * 2.35, 10.2, 0.02), (0.05, 3.3, 0.04), cyan, 0, 0, root, False)
    pad = cyl("Pad", (0, 20.5, -0.35), 7.5, 0.7, deck, 6, (0, 0, math.pi / 6), 0.1, root)
    cyl("PadUnder", (0, 20.5, -1.6), 4.5, 1.8, dark, 6, (0, 0, math.pi / 6), 0.1, root)
    bpy.ops.mesh.primitive_torus_add(major_radius=5.2, minor_radius=0.08, major_segments=6, minor_segments=6, location=(0, 20.5, 0.03), rotation=(0, 0, math.pi / 6))
    ring = bpy.context.object
    ring.name = "PadRing"
    ring.data.materials.append(amber)
    setparent(ring, root)
    for k in range(6):
        a = k * math.pi / 3
        cube(f"PadLight{k}", (math.cos(a) * 6.9, 20.5 + math.sin(a) * 6.9, 0.05), (0.2, 0.2, 0.05), cyan, 0, 0, root)
    export("station.glb")


# ---------------------------------------------------------------- lab landing pad
def labpad():
    reset()
    MATS.clear()
    deck = mat("deck", (0.1, 0.11, 0.14), 0.5, 0.35)
    metal = mat("metal", (0.55, 0.58, 0.64), 0.8, 0.3)
    dark = mat("dark", (0.06, 0.065, 0.08), 0.6, 0.45)
    cyan = mat("light_cyan", (0.1, 0.9, 1.0), 0, 0.4, emit=(0.0, 0.9, 1.0), strength=6)
    amber = mat("light_amber", (1.0, 0.7, 0.2), 0, 0.4, emit=(1.0, 0.62, 0.1), strength=5)
    mag = mat("light_magenta", (1, 0.2, 0.85), 0, 0.4, emit=(1, 0.17, 0.84), strength=5)
    root = empty("LabPad", (0, 0, 0))
    cyl("Pad", (0, 0, -0.35), 8, 0.7, deck, 6, (0, 0, math.pi / 6), 0.12, root)
    cyl("PadCone", (0, 0, -3.2), 2.2, 5, dark, 6, (0, 0, math.pi / 6), 0.1, root, r2=6.5)
    bpy.ops.mesh.primitive_torus_add(major_radius=5.6, minor_radius=0.09, major_segments=6, minor_segments=6, location=(0, 0, 0.03), rotation=(0, 0, math.pi / 6))
    ring = bpy.context.object
    ring.name = "PadRing"
    ring.data.materials.append(amber)
    setparent(ring, root)
    for k in range(6):
        a = k * math.pi / 3
        cube(f"PadLight{k}", (math.cos(a) * 7.4, math.sin(a) * 7.4, 0.05), (0.22, 0.22, 0.06), cyan, 0, 0, root)
    # walkway toward the lab (towards -Y in Blender = +Z in three.js; three.js rotates it into place)
    cube("Walkway", (0, -12.5, -0.2), (2.4, 5.2, 0.2), deck, 0.05, 2, root)
    for s in (-1, 1):
        cube(f"WalkLight{s}", (s * 2.35, -12.5, 0.03), (0.05, 5.1, 0.04), cyan, 0, 0, root, False)
        cube(f"WalkRail{s}", (s * 2.35, -12.5, 1.05), (0.04, 5.1, 0.04), metal, 0, 0, root, False)
        for k in range(6):
            cyl(f"WalkPost{s}{k}", (s * 2.35, -16.8 + k * 1.7, 0.52), 0.04, 1.05, metal, 8, (0, 0, 0), 0, root)
        cube(f"Strut{s}", (s * 4.5, 0, -2.6), (0.25, 0.25, 2.6), metal, 0.05, 2, root)
    cube("SignFrame", (0, 7.2, 2.0), (3.0, 0.15, 0.7), dark, 0.05, 2, root)
    cube("SignTrim", (0, 7.36, 2.72), (3.0, 0.02, 0.03), mag, 0, 0, root, False)
    for s in (-1, 1):
        cyl(f"SignPost{s}", (s * 2.6, 7.2, 0.7), 0.08, 1.4, metal, 8, (0, 0, 0), 0, root)
    export("labpad.glb")


# ---------------------------------------------------------------- researcher (separate limbs for code animation)
def researcher():
    reset()
    MATS.clear()
    coat = mat("coat", (0.9, 0.92, 0.95), 0.0, 0.6)
    pants = mat("pants", (0.08, 0.09, 0.12), 0.1, 0.6)
    skin = mat("skin", (0.78, 0.6, 0.48), 0.0, 0.55)
    hair = mat("hair", (0.05, 0.05, 0.06), 0.0, 0.5)
    shoe = mat("shoe", (0.12, 0.12, 0.14), 0.3, 0.4)
    visor = mat("visor", (0.0, 0.8, 1.0), 0.2, 0.2, emit=(0.0, 0.85, 1.0), strength=5)
    badge = mat("badge", (1, 0.2, 0.85), 0, 0.4, emit=(1, 0.17, 0.84), strength=4)
    root = empty("Researcher", (0, 0, 0))
    for s, nm in ((-1, "LegL"), (1, "LegR")):
        hip = empty(nm, (s * 0.12, 0, 0.95), root)
        cyl(nm + "Mesh", (s * 0.12, 0, 0.5), 0.085, 0.9, pants, 12, (0, 0, 0), 0, hip)
        cube(nm + "Shoe", (s * 0.12, 0.06, 0.05), (0.08, 0.14, 0.05), shoe, 0.03, 2, hip)
    torso = empty("Torso", (0, 0, 0.95), root)
    cyl("Coat", (0, 0, 1.2), 0.27, 0.95, coat, 16, (0, 0, 0), 0.02, torso, r2=0.22)
    cyl("Hem", (0, 0, 0.72), 0.3, 0.2, coat, 16, (0, 0, 0), 0.02, torso, r2=0.27)
    cube("Badge", (0.12, 0.25, 1.45), (0.05, 0.005, 0.03), badge, 0, 0, torso, False)
    for s, nm in ((-1, "ArmL"), (1, "ArmR")):
        sh = empty(nm, (s * 0.32, 0, 1.58), torso)
        cyl(nm + "Mesh", (s * 0.32, 0, 1.25), 0.07, 0.66, coat, 10, (0, 0, 0), 0, sh)
        sphere(nm + "Hand", (s * 0.32, 0, 0.88), (0.07, 0.07, 0.08), skin, sh)
    head = empty("Head", (0, 0, 1.62), torso)
    sphere("HeadMesh", (0, 0, 1.78), (0.14, 0.15, 0.17), skin, head)
    sphere("Hair", (0, -0.02, 1.84), (0.15, 0.16, 0.12), hair, head)
    cube("Visor", (0, 0.13, 1.8), (0.13, 0.03, 0.03), visor, 0.01, 1, head)
    export("researcher.glb")



# ---------------------------------------------------------------- lab NPCs (original, small)
def npc_aria():
    """Reception drone: floating pearl body, cyan eye band, four rotor arms. Origin at floor level."""
    reset()
    MATS.clear()
    pearl = mat("pearl", (0.85, 0.88, 0.94), 0.35, 0.3)
    dark = mat("dark", (0.07, 0.08, 0.11), 0.6, 0.35)
    eye = mat("eye", (0.0, 0.8, 1.0), 0, 0.2, emit=(0.0, 0.85, 1.0), strength=5)
    mag = mat("mag", (1, 0.17, 0.84), 0, 0.3, emit=(1, 0.17, 0.84), strength=3)
    root = empty("Aria", (0, 0, 0))
    sphere("Body", (0, 0, 1.55), (0.3, 0.3, 0.26), pearl, root)
    cyl("Band", (0, 0, 1.55), 0.305, 0.07, dark, 24, (0, 0, 0), 0, root)
    cube("Eye", (0, 0.29, 1.58), (0.16, 0.02, 0.04), eye, 0.01, 1, root)
    cyl("Underlight", (0, 0, 1.27), 0.18, 0.03, mag, 20, (0, 0, 0), 0, root)
    rot = empty("Rotors", (0, 0, 1.8), root)
    for i, (x, y) in enumerate(((0.38, 0.38), (-0.38, 0.38), (0.38, -0.38), (-0.38, -0.38))):
        cube("Arm%d" % i, (x / 2, y / 2, 1.8), (0.2, 0.025, 0.02) if x * y > 0 else (0.2, 0.025, 0.02), dark, 0, 0, rot, False)
        cyl("Rotor%d" % i, (x, y, 1.84), 0.14, 0.01, eye, 16, (0, 0, 0), 0, rot)
    export("npc-aria.glb")


def npc_courier():
    """COURIER-7: courier in an amber jacket with a cap and a cargo backpack; limbs hinge at hip/shoulder."""
    reset()
    MATS.clear()
    jacket = mat("jacket", (0.95, 0.55, 0.05), 0.0, 0.6)
    pants = mat("pants", (0.1, 0.11, 0.16), 0.1, 0.6)
    skin = mat("skin", (0.6, 0.42, 0.32), 0.0, 0.55)
    cap = mat("cap", (0.08, 0.09, 0.13), 0.1, 0.5)
    shoe = mat("shoe", (0.12, 0.12, 0.14), 0.3, 0.4)
    pack = mat("pack", (0.16, 0.18, 0.26), 0.3, 0.5)
    glow = mat("glow", (0.0, 0.8, 1.0), 0, 0.3, emit=(0.0, 0.85, 1.0), strength=4)
    root = empty("Courier", (0, 0, 0))
    for s, nm in ((-1, "LegL"), (1, "LegR")):
        hip = empty(nm, (s * 0.12, 0, 0.92), root)
        cyl(nm + "Mesh", (s * 0.12, 0, 0.48), 0.085, 0.86, pants, 12, (0, 0, 0), 0, hip)
        cube(nm + "Shoe", (s * 0.12, 0.06, 0.05), (0.08, 0.14, 0.05), shoe, 0.03, 2, hip)
    torso = empty("Torso", (0, 0, 0.92), root)
    cyl("Coat", (0, 0, 1.2), 0.25, 0.8, jacket, 16, (0, 0, 0), 0.02, torso, r2=0.22)
    cube("Pack", (0, -0.26, 1.28), (0.2, 0.1, 0.26), pack, 0.03, 2, torso)
    cube("PackGlow", (0, -0.37, 1.28), (0.12, 0.01, 0.03), glow, 0, 0, torso, False)
    for s, nm in ((-1, "ArmL"), (1, "ArmR")):
        sh = empty(nm, (s * 0.31, 0, 1.55), torso)
        cyl(nm + "Mesh", (s * 0.31, 0, 1.24), 0.07, 0.62, jacket, 10, (0, 0, 0), 0, sh)
        sphere(nm + "Hand", (s * 0.31, 0, 0.9), (0.07, 0.07, 0.08), skin, sh)
    head = empty("Head", (0, 0, 1.6), torso)
    sphere("HeadMesh", (0, 0, 1.76), (0.14, 0.15, 0.17), skin, head)
    cyl("Cap", (0, 0, 1.9), 0.16, 0.08, cap, 16, (0, 0, 0), 0, head)
    cube("Brim", (0, 0.17, 1.88), (0.13, 0.12, 0.015), cap, 0.01, 1, head)
    export("npc-courier.glb")


def npc_pongbot():
    """PONG-BOT: squat arcade-bot on treads with a green screen face and a magenta antenna."""
    reset()
    MATS.clear()
    hull = mat("hull", (0.22, 0.25, 0.31), 0.55, 0.4)
    dark = mat("dark", (0.07, 0.08, 0.11), 0.6, 0.45)
    screen = mat("screen", (0.2, 1.0, 0.6), 0, 0.3, emit=(0.22, 1.0, 0.6), strength=3)
    mag = mat("mag", (1, 0.17, 0.84), 0, 0.3, emit=(1, 0.17, 0.84), strength=4)
    root = empty("PongBot", (0, 0, 0))
    cube("Body", (0, 0, 0.7), (0.5, 0.38, 0.55), hull, 0.05, 3, root)
    cube("Face", (0, 0.39, 0.78), (0.4, 0.02, 0.3), dark, 0.01, 1, root)
    cube("Screen", (0, 0.41, 0.78), (0.34, 0.01, 0.25), screen, 0, 0, root, False)
    for s, nm in ((-1, "TreadL"), (1, "TreadR")):
        cube(nm, (s * 0.42, 0, 0.18), (0.14, 0.44, 0.18), dark, 0.05, 3, root)
    cyl("Antenna", (0.2, 0, 1.4), 0.015, 0.4, dark, 8, (0, 0, 0), 0, root)
    sphere("AntennaTip", (0.2, 0, 1.62), (0.05, 0.05, 0.05), mag, root)
    paddle = empty("Paddle", (0, 0.5, 0.4), root)
    cube("PaddleMesh", (0, 0.5, 0.4), (0.22, 0.03, 0.06), mag, 0.01, 1, paddle)
    export("npc-pongbot.glb")


def npc_byte():
    """BYTE: robot dog. Four hinged legs (Leg0..3), a swishing Tail and a cyan visor."""
    reset()
    MATS.clear()
    hull = mat("hull", (0.2, 0.22, 0.32), 0.5, 0.4)
    dark = mat("dark", (0.07, 0.08, 0.11), 0.6, 0.45)
    visor = mat("visor", (0.0, 0.8, 1.0), 0, 0.2, emit=(0.0, 0.85, 1.0), strength=5)
    mag = mat("mag", (1, 0.17, 0.84), 0, 0.3, emit=(1, 0.17, 0.84), strength=4)
    root = empty("Byte", (0, 0, 0))
    cube("Body", (0, 0, 0.38), (0.17, 0.32, 0.14), hull, 0.04, 3, root)
    head = empty("Head", (0, 0.36, 0.52), root)
    cube("HeadMesh", (0, 0.4, 0.55), (0.12, 0.14, 0.11), hull, 0.04, 3, head)
    cube("Visor", (0, 0.54, 0.57), (0.1, 0.01, 0.035), visor, 0, 0, head, False)
    cube("EarL", (-0.1, 0.36, 0.69), (0.025, 0.04, 0.07), dark, 0.01, 1, head)
    cube("EarR", (0.1, 0.36, 0.69), (0.025, 0.04, 0.07), dark, 0.01, 1, head)
    tail = empty("Tail", (0, -0.32, 0.45), root)
    cube("TailMesh", (0, -0.42, 0.5), (0.02, 0.1, 0.02), mag, 0.01, 1, tail)
    for i, (x, y) in enumerate(((-0.12, 0.22), (0.12, 0.22), (-0.12, -0.22), (0.12, -0.22))):
        hip = empty("Leg%d" % i, (x, y, 0.3), root)
        cyl("Leg%dMesh" % i, (x, y, 0.15), 0.035, 0.3, dark, 8, (0, 0, 0), 0, hip)
    export("npc-byte.glb")


shuttle()
station()
labpad()
researcher()
npc_aria()
npc_courier()
npc_pongbot()
npc_byte()
print("DONE", OUT)
