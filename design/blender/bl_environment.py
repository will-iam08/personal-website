"""Shared lighting, lightmap export and stills for the Blender environments."""
from pathlib import Path
import tempfile

import bpy
from mathutils import Vector

from bl_common import coll, join, to_coll

ROOT = Path(__file__).resolve().parents[2]
SOURCES = ROOT / "design/blender"
MODELS = ROOT / "public/models"
RENDERS = ROOT / "design/renders"


def lighting(world_color=(.18, .27, .45), strength=.2):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.use_denoising = True
    scene.cycles.samples = 16
    scene.cycles.max_bounces = 5
    scene.cycles.volume_bounces = 0
    scene.cycles.sample_clamp_indirect = 4
    scene.world = bpy.data.worlds.new("Ambient sky")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (*world_color, 1)
    background.inputs["Strength"].default_value = strength
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 94
    scene.view_settings.view_transform = "AgX"


def aimed(obj, location, target):
    obj.location = location
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()
    return obj


def area(name, location, target, energy, color, size, width=None):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.color, data.size = energy, color, size
    if width:
        data.shape, data.size_y = "RECTANGLE", width
    obj = bpy.data.objects.new(name, data)
    coll("Studio lighting").objects.link(obj)
    if hasattr(obj, "visible_glossy"):
        obj.visible_glossy = False
    return aimed(obj, location, target)


def camera(name, location, target, lens):
    obj = bpy.data.objects.new(name, bpy.data.cameras.new(name))
    coll("Cameras").objects.link(obj)
    obj.data.lens = lens
    obj.data.clip_end = 350
    return aimed(obj, location, target)


def compositor():
    scene = bpy.context.scene
    scene.use_nodes = True
    tree = scene.node_tree
    tree.nodes.clear()
    source = tree.nodes.new("CompositorNodeRLayers")
    bloom = tree.nodes.new("CompositorNodeGlare")
    bloom.glare_type = "FOG_GLOW"
    bloom.threshold, bloom.size, bloom.quality = 1.35, 8, "MEDIUM"
    output = tree.nodes.new("CompositorNodeComposite")
    tree.links.new(source.outputs["Image"], bloom.inputs["Image"])
    tree.links.new(bloom.outputs["Image"], output.inputs["Image"])


def render(shot, stem, size=(1600, 900), samples=20):
    scene = bpy.context.scene
    scene.camera = shot
    scene.cycles.samples = samples
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(RENDERS / f"{stem}.jpg")
    bpy.ops.render.render(write_still=True)


def save(stem):
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = 1600, 900
    scene.render.filepath = str(RENDERS / f"{stem}.jpg")
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCES / f"{stem}.blend"))


def merge_live(objects, label):
    if len(objects) == 1:
        return objects[0]
    return join(objects, label)


def bake(objects, name, side=1024, ao=False):
    """Bake Cycles diffuse or ambient occlusion to a JPEG atlas.

    Operates on the export copies. The source blend keeps the editable parts,
    surface materials, and lighting rig.
    """
    scene = bpy.context.scene
    scene.cycles.samples = 16 if ao else 32
    obj = merge_live(objects, name)
    to_coll(obj, coll("Export lightmaps"))
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    uv = obj.data.uv_layers.new(name="Lightmap")
    obj.data.uv_layers.active = uv
    uv.active_render = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.1, island_margin=.0035, margin_method="FRACTION")
    bpy.ops.object.mode_set(mode="OBJECT")

    image = bpy.data.images.new(name, width=side, height=side, alpha=False)
    if ao:
        image.colorspace_settings.name = "Non-Color"
    texnodes = []
    for material in set(obj.data.materials):
        node = material.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        material.node_tree.nodes.active = node
        texnodes.append((material, node))
    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = True
    bpy.ops.object.bake(type="AO" if ao else "DIFFUSE", margin=3)
    for material, node in texnodes:
        material.node_tree.nodes.remove(node)

    with tempfile.TemporaryDirectory() as tmp:
        jpg = str(Path(tmp) / f"{name}.jpg")
        image.file_format = "JPEG"
        image.filepath_raw = jpg
        image.save(quality=72 if ao else 84)
        packed = bpy.data.images.load(jpg)
        if ao:
            packed.colorspace_settings.name = "Non-Color"
        packed.pack()
    bpy.data.images.remove(image)

    runtime = obj.data.materials[0].copy() if ao else bpy.data.materials.new(name)
    runtime.name = name
    runtime.use_nodes = True
    tree = runtime.node_tree
    bsdf = tree.nodes["Principled BSDF"]
    node = tree.nodes.new("ShaderNodeTexImage")
    node.image = packed
    if ao:
        group=bpy.data.node_groups.get("glTF Material Output")
        if group is None:
            group=bpy.data.node_groups.new("glTF Material Output","ShaderNodeTree")
            group.interface.new_socket(name="Occlusion",in_out="INPUT",socket_type="NodeSocketFloat")
        settings=tree.nodes.new("ShaderNodeGroup")
        settings.node_tree=group
        tree.links.new(node.outputs["Color"],settings.inputs["Occlusion"])
    else:
        bsdf.inputs["Base Color"].default_value = (.065, .065, .065, 1)
        bsdf.inputs["Roughness"].default_value = .73
        bsdf.inputs["Specular IOR Level"].default_value = .12
        tree.links.new(node.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1
    obj.data.materials.clear()
    obj.data.materials.append(runtime)
    for poly in obj.data.polygons:
        poly.material_index = 0
    for layer in list(obj.data.uv_layers):
        if layer.name != "Lightmap":
            obj.data.uv_layers.remove(layer)
    return obj


def export(stem, objects, animation=False):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(MODELS / f"{stem}.glb"),
        use_selection=True, export_format="GLB", export_extras=True,
        export_materials="EXPORT", export_lights=False,
        export_image_format="AUTO", export_animations=animation,
        export_animation_mode="NLA_TRACKS", export_anim_slide_to_zero=True, export_yup=True,
    )

