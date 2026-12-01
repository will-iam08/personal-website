"""Render v5 model checks from the same GLBs that the website loads."""

import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bl_common import cube, import_static_glb, mat, reset

models, output = [Path(arg).resolve() for arg in sys.argv[sys.argv.index("--") + 1:]]
output.mkdir(parents=True, exist_ok=True)


def model(name):
    import_static_glb(models / (name.lower() + ".glb"))
    return bpy.data.objects[name]


def area(name, position, target, energy, color, size):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.color, data.size = energy, color, size
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def point(name, position, energy, color, radius):
    data = bpy.data.lights.new(name, "POINT")
    data.energy, data.color, data.shadow_soft_size = energy, color, radius
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = position


def render(name, position, target, lens, size=(1600, 900)):
    sc = bpy.context.scene
    cam = bpy.data.objects.get("PreviewCamera")
    if cam is None:
        cam = bpy.data.objects.new("PreviewCamera", bpy.data.cameras.new("PreviewCamera"))
        sc.collection.objects.link(cam)
    cam.location = position
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens, cam.data.clip_start = lens, .035
    sc.camera = cam
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 36
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.world = bpy.data.worlds.new("Studio")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (.115, .176, .25, 1)
    sc.world.node_tree.nodes["Background"].inputs[1].default_value = .24
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 95
    sc.render.filepath = str(output / (name + ".jpg"))
    bpy.ops.render.render(write_still=True)


def stage(size):
    cube("HangarDeck", (0, 0, -.056), (size, size, .055),
         mat("deck", (.027,.042,.052), .22, .56))


reset()
shuttle = model("Shuttle")
pilot = model("Pilot")
pilot.parent = bpy.data.objects["PilotSeat"]
pilot.location = (0, 0, 0)
stage(2000)
area("Warm key", (4, 8, 13), (0,0,1), 4550, (1,.82,.66), 9)
area("Cold rim", (-7,-9,7), (0,0,2), 4600, (.40,.65,1), 6.5)
area("Strip softbox", (6,-4,10), (0,0,1), 2700, (.69,.83,1), 6)
for y in (-4.1,-1.6,.4):
    point("Cabin practical", (0,y,2.99), 56, (1,.78,.53), .39)
point("Flight deck practical", (0,4.1,2.58), 47, (.62,.82,1), .37)
point("Instrument bounce", (0,4.32,1.8), 19, (.37,.76,1), .27)
point("Ramp practical", (0,-5.75,2.85), 67, (1,.63,.27), .30)
render("shuttle_exterior", (12.7,14.1,8.1), (0,.35,2.2), 39)
gear_pose = bpy.data.objects["Gear"]
gear_pose.scale.z = 1
ramp = bpy.data.objects["Ramp"]
ramp.rotation_mode = "XYZ"
ramp.rotation_euler.x = math.radians(104)
render("shuttle_boarding", (7.6,-15.4,4.65), (0,-2.5,1.91), 37)
render("shuttle_cockpit_pilot", (.43,2.81,2.61), (-.22,4.55,1.88), 21)
render("shuttle_cabin", (0,-5.52,2.33), (-.11,.1,1.87), 22)

reset()
model("Researcher")
stage(200)
area("Warm key", (1.6,3,3.1), (0,0,.95), 115, (1,.87,.72), 2)
area("Cold rim", (-2,-1.5,2.5), (0,0,.93), 86, (.45,.75,1), 1.7)
area("Fill", (2,-1,2.1), (0,0,.9), 62, (.65,.83,1), 1.6)
reference = mat("height_reference", (.028,.24,.29), emit=(.09,.66,.8), strength=1.4)
cube("1.78 m reference post", (-.51,.09,.89), (.008,.013,.89), reference)
for tick in range(7):
    cube("Reference tick", (-.483,.09,1.78*tick/6), (.034,.013,.004), reference)
label = bpy.data.curves.new("1.78 m", type="FONT")
label.body, label.size, label.align_x = "1.78 m", .105, "CENTER"
label.materials.append(reference)
obj = bpy.data.objects.new("Height label", label)
bpy.context.scene.collection.objects.link(obj)
obj.location, obj.rotation_euler = (-.503,.105,1.817), (math.pi/2,0,math.pi)
render("researcher_1_78m", (.23,4.1,1.25), (-.19,.05,.94), 58, (950,1050))
