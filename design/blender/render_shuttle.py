"""Render the exported shuttle and pilot in Cycles stills at 1600 × 900.

Blender -b --python-exit-code 1 -P design/blender/render_shuttle.py -- public/models design/renders
"""
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bl_common import cube, cyl, import_static_glb, mat, reset
from shuttle_takes import import_takes, schedule_take

args = sys.argv[sys.argv.index("--")+1:]
models, output = [Path(arg).resolve() for arg in args[:2]]
output.mkdir(parents=True, exist_ok=True)


def area(name, position, target, energy, color, size, point=False):
    light = bpy.data.lights.new(name, "POINT" if point else "AREA")
    light.energy,light.color = energy,color
    light.specular_factor = .42 if not point else .25
    if point:
        light.shadow_soft_size = size
    else:
        light.shape = "DISK"
        light.size = size
    obj = bpy.data.objects.new(name,light)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = position
    if not point:
        obj.visible_glossy = False
        obj.rotation_euler = (Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()


def stage():
    deck = mat("Wet concrete",(.042,.049,.054),.32,.31)
    graph = deck.node_tree
    noise = graph.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.5
    mapping = graph.nodes.new("ShaderNodeTexCoord")
    graph.links.new(mapping.outputs["Object"],noise.inputs["Vector"])
    bump = graph.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = .19
    bump.inputs["Distance"].default_value = .055
    graph.links.new(noise.outputs["Fac"],bump.inputs["Height"])
    graph.links.new(bump.outputs["Normal"],graph.nodes["Principled BSDF"].inputs["Normal"])
    levels = graph.nodes.new("ShaderNodeMapRange")
    levels.inputs["To Min"].default_value = .19
    levels.inputs["To Max"].default_value = .46
    graph.links.new(noise.outputs["Fac"],levels.inputs["Value"])
    graph.links.new(levels.outputs["Result"],graph.nodes["Principled BSDF"].inputs["Roughness"])
    cube("Apron",(0,0,-.053),(800,800,.05),deck)
    amber = mat("Apron | ochre coating",(.21,.103,.029),.14,.52)
    slate = mat("Apron | slate coating",(.15,.17,.18),.25,.46)
    channel = mat("Apron | joint",(.018,.023,.028),.33,.59)
    for y in range(-48,43,7):
        cube("Construction joint",(0,y,-.002),(70,.018,.003),channel)
    for x in range(-49,50,7):
        cube("Construction joint",(x,0,-.002),(.018,63,.003),channel)
    for s in (-1,1):
        cube("Clearance line",(s*7.22,-1,-.004),(.038,11,.006),amber)
        for y in (-11,-6,1,7):
            cube("Clearance dash",(s*7.46,y,.003),(.052,.52,.005),slate)
            cyl("Inset apron lamp",(s*9.8,y,.008),.096,.016,
                mat("Apron lamp",(.08,.14,.19),emit=(.09,.24,.38),strength=1.3),verts=16)
    for y in (-10,9):
        for x in (-2.5,-1.6,1.6,2.5):
            cube("Chevron",(x,y,.002),(.073,.61,.003),amber,rot=(0,0,.53 if x*y > 0 else -.53))


def cockpit_horizon():
    tower = mat("Far terminal",(.04,.055,.072),.31,.48)
    lamp = mat("Far blue-white windows",(.11,.23,.37),emit=(.10,.25,.46),strength=1.1)
    for i in range(13):
        x = -62+10*i
        y = 46 + 7*(i%4)
        h = 3.9+1.8*(i*3%7)
        cube("Remote tower",(x,y,-h/2+1.15),(2+(i%3),2.4,h/2),tower)
        for j in range(6):
            for k in range(3):
                cube("Remote window",(x+(k-1)*.86,y-2.42,.32-.81*j),(.24,.014,.115),lamp)


def render(name, mode, position, target, lens):
    reset()
    sc = bpy.context.scene
    takes = import_takes(models / "shuttle.glb")
    ship = bpy.data.objects["Shuttle"]
    import_static_glb(models / "pilot.glb")
    pilot = bpy.data.objects["Pilot"]
    pilot.parent = bpy.data.objects["PilotSeat"]
    pilot.location = (0,0,0)
    if mode not in ("landed","cabin"):
        schedule_take(takes,"RampOpen",150)
    if mode in ("flight","eye_level","folding"):
        schedule_take(takes,"WingsFold" if mode == "folding" else "WingsDeploy",1)
        schedule_take(takes,"GearUp",1)
        schedule_take(takes,"EngineSpool",1)
        ship.location.z = {"flight":3.1,"eye_level":.74,"folding":3.1}[mode]
        sc.frame_set(33 if mode == "folding" else 68)
    elif mode in ("landed","cabin"):
        schedule_take(takes,"RampOpen",1)
        sc.frame_set(43)
    else:
        sc.frame_set(1)
    bpy.context.view_layer.update()

    stage()
    if mode in ("cockpit","cabin"):
        cockpit_horizon()
    area("Warm flightline key",(4,8,13),(0,0,2),3100,(1,.83,.68),9.0)
    area("Cool edge light",(-8,-8,10),(0,-1,3),3100,(.40,.61,1),9.0)
    area("Long silver rim",(10,-7,11),(0,0,2),2100,(.72,.85,1),7)
    area("Nose fill",(-3,13,4),(0,2,2),1020,(.80,.87,1),6)
    for y in (-4.1,-1.6,.4):
        area("Cabin practical",(0,y,2.98+ship.location.z),(0,0,0),25,(1,.77,.54),.29,True)
    area("Pilot key",(-.23,4.20,2.51+ship.location.z),(0,0,0),17,(.88,.90,1),.24,True)
    area("Instrument bounce",(.47,4.27,1.95+ship.location.z),(0,0,0),7,(.30,.72,1),.24,True)
    area("Cockpit amber rim",(-1,3.26,2.37+ship.location.z),(0,0,0),10,(1,.63,.32),.18,True)
    area("Ramp jamb practical",(0,-5.82,2.81+ship.location.z),(0,0,0),37,(1,.63,.26),.28,True)
    for x in (-2.51,2.51):
        area("Ion exhaust spill",(x,-6.78,1.12+ship.location.z),(0,0,0),
             13 if mode == "landed" else 85,(.16,.47,1),.36,True)

    cam = bpy.data.objects.new("Still camera",bpy.data.cameras.new("Still camera"))
    sc.collection.objects.link(cam)
    cam.location = position
    cam.rotation_euler = (Vector(target)-cam.location).to_track_quat("-Z","Y").to_euler()
    cam.data.lens,cam.data.clip_start = lens,.027
    sc.camera = cam
    sc.world = bpy.data.worlds.new("Night apron")
    sc.world.use_nodes = True
    shade = sc.world.node_tree.nodes["Background"]
    shade.inputs["Color"].default_value = (.13,.18,.26,1)
    shade.inputs["Strength"].default_value = .23
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 18
    sc.cycles.adaptive_threshold = .09
    sc.cycles.adaptive_min_samples = 4
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 5
    sc.render.resolution_x,sc.render.resolution_y = 1600,900
    sc.render.resolution_percentage = 100
    sc.use_nodes = True
    compositor = sc.node_tree
    glare = compositor.nodes.new("CompositorNodeGlare")
    glare.glare_type,glare.quality,glare.threshold = "FOG_GLOW","HIGH",2
    compositor.links.new(compositor.nodes["Render Layers"].outputs["Image"],glare.inputs["Image"])
    compositor.links.new(glare.outputs["Image"],compositor.nodes["Composite"].inputs["Image"])
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 95
    sc.render.filepath = str(output / (name+".jpg"))
    bpy.ops.render.render(write_still=True)


for shot in (
    ("acceptance_wings_deployed","flight",(11.0,23.0,9.78),(0,-.35,6.10),34),
    ("acceptance_wings_midfold","folding",(11.0,23.0,9.78),(0,-.35,6.10),34),
    ("shuttle_exterior","flight",(11.0,23.0,9.78),(0,-.35,6.10),34),
    ("shuttle_boarding","landed",(10.4,-19.4,2.15),(0,-2.25,4.1),28),
    ("shuttle_folding","folding",(12.4,-18.0,7.12),(0,-1.2,4.85),32),
    ("shuttle_cockpit_pilot","cockpit",(.64,3.00,2.31),(-.43,4.32,1.94),23),
    ("shuttle_cabin","cabin",(.05,-5.58,2.16),(-.10,.02,1.89),21),
    ("shuttle_eye_level","eye_level",(9.0,20.6,1.82),(0,-1.00,4.22),30),
):
    if len(args) == 2 or shot[0] in args[2:]:
        render(*shot)
