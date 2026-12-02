"""Render the shipped researcher with a 1.78 m reference scale."""
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0,str(Path(__file__).resolve().parent))
from bl_common import cube, import_static_glb, mat, reset

models, destination = map(Path, sys.argv[sys.argv.index("--")+1:])
reset()
scene = bpy.context.scene
import_static_glb(models / "researcher.glb")
floor = mat("Studio slate",(.045,.062,.071),.17,.52)
cube("Floor",(0,0,-.03),(30,30,.03),floor)
mark = mat("Scale ticks",(.083,.48,.52),emit=(.067,.46,.51),strength=1.2)
cube("Reference post",(-.49,.06,.89),(.005,.009,.89),mark)
for i in range(7):
    cube("Height tick",(-.478,.073,1.78*i/6),(.023,.012,.004),mark)
font = bpy.data.curves.new("1.78 m","FONT")
font.body,font.size,font.align_x = "1.78 m",.087,"CENTER"
font.materials.append(mark)
label = bpy.data.objects.new("Height reference",font)
scene.collection.objects.link(label)
label.location = (-.49,.062,1.815)
label.rotation_euler = (1.5708,0,3.14159)
for name,position,power,color,size in (
    ("Warm portrait key",(-2.8,3.3,3.6),155,(1,.85,.71),2.1),
    ("Blue separation edge",(2.1,-2.1,2.6),160,(.44,.68,1),1.8),
    ("Fill",(.2,2.7,1.8),57,(.78,.88,1),2.8),
    ("Cloth fill",(-1.6,-1.9,1.8),43,(1,.87,.77),2.1),
):
    data = bpy.data.lights.new(name,"AREA")
    data.energy,data.color,data.size = power,color,size
    data.shape = "DISK"
    obj = bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector((0,0,1.10))-obj.location).to_track_quat("-Z","Y").to_euler()
camera = bpy.data.objects.new("Portrait camera",bpy.data.cameras.new("Portrait camera"))
scene.collection.objects.link(camera)
camera.location = (.72,4.2,1.36)
camera.rotation_euler = (Vector((-.13,.0,.96))-camera.location).to_track_quat("-Z","Y").to_euler()
camera.data.lens = 62
scene.camera = camera
scene.world = bpy.data.worlds.new("Studio")
scene.world.use_nodes = True
background = scene.world.node_tree.nodes["Background"]
background.inputs["Color"].default_value = (.10,.14,.19,1)
background.inputs["Strength"].default_value = .24
scene.render.engine = "CYCLES"
scene.cycles.samples = 32
scene.cycles.use_denoising = True
scene.cycles.adaptive_threshold = .060
scene.view_settings.view_transform = "AgX"
scene.render.resolution_x,scene.render.resolution_y = 950,1050
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 95
scene.render.filepath = str(destination / "researcher_1_78m.jpg")
bpy.ops.render.render(write_still=True)
