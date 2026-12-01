"""Shared Blender 4.2 helpers for the W.Li Lab v5 assets (shuttle, pilot).

Conventions
- Metres, Z-up, +Y forward (glTF export turns this into Y-up, -Z forward for three.js).
- Materials are named by ROLE (hull_paint, glass_canopy, seat_fabric, screen_cyan ...), never by colour.
- Every part lives in a named collection; the same name is also used for a parent Empty so the
  glTF scene graph (Hull / Cockpit / Cabin / Ramp / Gear / Engines / Lights) mirrors the .blend.
"""
import json
import os
from pathlib import Path
import struct
import tempfile

import bmesh
import bpy
from mathutils import Euler, Vector

MATS = {}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    COLLS.clear()
    bpy.context.preferences.filepaths.save_version = 0
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    sc.render.fps = 24


def mat(name, color, metal=0.0, rough=0.5, emit=None, strength=0.0, alpha=1.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*color, 1)
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
    MATS[name] = m
    return m


# ------------------------------------------------------------------ collections / parenting
COLLS = {}


def coll(name, hidden=False):
    if name in COLLS:
        return COLLS[name]
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    COLLS[name] = c
    if hidden:
        bpy.context.view_layer.layer_collection.children[name].exclude = True
    return c


def to_coll(o, c):
    for old in list(o.users_collection):
        old.objects.unlink(o)
    c.objects.link(o)


def setparent(o, p):
    bpy.context.view_layer.update()
    local = p.matrix_world.inverted() @ o.matrix_world
    o.parent = p
    o.matrix_basis = local


def empty(name, loc=(0, 0, 0), parent=None, c=None, display="PLAIN_AXES", size=0.2):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    o.empty_display_type = display
    o.empty_display_size = size
    (c or bpy.context.scene.collection).objects.link(o)
    if parent:
        setparent(o, parent)
    return o


def finish(o, m, c, parent, bevel=0.0, seg=2, smooth=True, mats=None):
    if bevel > 0:
        md = o.modifiers.new("Bevel", "BEVEL")
        md.width = bevel
        md.segments = seg
        md.limit_method = "ANGLE"
    for mm in (mats or ([m] if m else [])):
        o.data.materials.append(mm)
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
        if hasattr(o.data, "use_auto_smooth"):
            o.data.use_auto_smooth = True
    if c is not None:
        to_coll(o, c)
    if parent:
        setparent(o, parent)
    return o


def mesh_obj(name, bm, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.location = loc
    bpy.context.scene.collection.objects.link(o)
    return o


def cube(name, loc, half, m, c=None, parent=None, bevel=0.0, seg=2, rot=(0, 0, 0), smooth=False):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    for v in bm.verts:
        v.co.x *= half[0]
        v.co.y *= half[1]
        v.co.z *= half[2]
    o = mesh_obj(name, bm, loc)
    o.rotation_euler = Euler(rot, "XYZ")
    return finish(o, m, c, parent, bevel, seg, smooth)


def cyl(name, loc, r, depth, m, c=None, parent=None, verts=20, rot=(0, 0, 0), r2=None, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    o = mesh_obj(name, bm, loc)
    o.rotation_euler = Euler(rot, "XYZ")
    return finish(o, m, c, parent, bevel, 2, True)


def sphere(name, loc, scale, m, c=None, parent=None, seg=20, rings=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    o = mesh_obj(name, bm, loc)
    return finish(o, m, c, parent, 0, 0, True)


def prism(name, pts, z0, z1, m, c=None, parent=None, bevel=0.0, axis="Z"):
    """Extrude a 2D polygon. axis Z: pts are (x,y), thickness z0..z1.  axis X: pts are (y,z), thickness x0..x1."""
    bm = bmesh.new()
    if axis == "Z":
        a = [bm.verts.new((x, y, z0)) for x, y in pts]
        b = [bm.verts.new((x, y, z1)) for x, y in pts]
    else:
        a = [bm.verts.new((z0, y, z)) for y, z in pts]
        b = [bm.verts.new((z1, y, z)) for y, z in pts]
    bm.faces.new(a)
    bm.faces.new(list(reversed(b)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj(name, bm)
    return finish(o, m, c, parent, bevel, 2, False)


def join(objs, name, m=None):
    """Join mesh objects into one (keeps the first object's materials + appends others')."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    o.data.name = name
    return o


def apply_modifiers(o):
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)


# ------------------------------------------------------------------ animation (NLA tracks => glTF clips)
def key(o, path, idx, frame, value):
    if idx is None:
        setattr(o, path, value)
        o.keyframe_insert(data_path=path, frame=frame)
    else:
        v = list(getattr(o, path))
        v[idx] = value
        setattr(o, path, v)
        o.keyframe_insert(data_path=path, index=idx, frame=frame)


def finalize_clip(o, clip_name, frames, loop=False):
    """Move o's current action into an NLA track named after the clip (glTF animation name)."""
    ad = o.animation_data
    act = ad.action
    act.name = f"{clip_name}.{o.name}"
    tr = ad.nla_tracks.new()
    tr.name = clip_name
    st = tr.strips.new(clip_name, int(frames[0]), act)
    st.name = clip_name
    ad.action = None
    if loop:
        for fc in act.fcurves:
            md = fc.modifiers.new("CYCLES")
    return st


def interp(act, kind="BEZIER"):
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = kind
            kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"


def clip(obj, name, frames, loop=False):
    """Key a sequence of local transform dictionaries on one named NLA track."""
    obj.animation_data_create()
    for frame, channels in frames:
        for (path, index), value in channels.items():
            key(obj, path, index, frame, value)
    interp(obj.animation_data.action)
    finalize_clip(obj, name, (frames[0][0], frames[-1][0]), loop)


def mute_clips():
    for obj in bpy.context.scene.objects:
        if obj.animation_data:
            for track in obj.animation_data.nla_tracks:
                track.mute = True


def export_glb(path, animations=True):
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_apply=True,
        use_visible=True,
        export_animations=animations,
        export_animation_mode="NLA_TRACKS",
        export_force_sampling=True,
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=True,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
    )


def import_static_glb(path):
    """Import the built model in its authored rest pose for a Blender preview."""
    source = Path(path)
    raw = source.read_bytes()
    json_size = struct.unpack_from("<I", raw, 12)[0]
    data = json.loads(raw[20:20+json_size])
    if "animations" not in data:
        bpy.ops.import_scene.gltf(filepath=str(source))
        return
    del data["animations"]
    content = json.dumps(data, separators=(",", ":")).encode()
    content += b" " * (-len(content) % 4)
    binary = raw[20+json_size:]
    with tempfile.TemporaryDirectory() as folder:
        preview = Path(folder) / source.name
        preview.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 20+len(content)+len(binary),
                                        len(content), b"JSON") + content + binary)
        bpy.ops.import_scene.gltf(filepath=str(preview))


def preview_render(path, loc, look, lens=35, res=(960, 540), engine="BLENDER_WORKBENCH"):
    sc = bpy.context.scene
    cam = bpy.data.objects.get("_PreviewCam") or bpy.data.objects.new("_PreviewCam", bpy.data.cameras.new("_PreviewCam"))
    if cam.name not in sc.collection.objects:
        sc.collection.objects.link(cam)
    cam.location = loc
    d = Vector(look) - Vector(loc)
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    cam.data.clip_start = 0.05
    sc.camera = cam
    sc.render.engine = engine
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = path
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "MATERIAL"
    sc.display.shading.show_cavity = True
    sc.view_settings.view_transform = "Standard"
    sc.world = bpy.data.worlds.new("w") if not sc.world else sc.world
    sc.world.color = (0.25, 0.27, 0.32)
    bpy.ops.render.render(write_still=True)
