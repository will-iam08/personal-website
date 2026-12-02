"""Render exported elevator geometry and the sky's upward perspective.
Blender -b -P design/blender/render_acceptance.py -- <models> <renders>
"""
from pathlib import Path
import math
import sys
import bpy
from mathutils import Vector

sys.path.insert(0,str(Path(__file__).resolve().parent))
from bl_common import reset, import_static_glb

models, output = [Path(p).resolve() for p in sys.argv[sys.argv.index('--')+1:]]
output.mkdir(parents=True,exist_ok=True)

def area(position,target,power,color,size):
    light=bpy.data.lights.new('Acceptance softbox','AREA')
    light.energy=power
    light.color=color
    light.size=size
    obj=bpy.data.objects.new(light.name,light)
    bpy.context.scene.collection.objects.link(obj)
    obj.location=position
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()

def render(name,eye,target,lens=20):
    sc=bpy.context.scene
    cam=bpy.data.objects.new('Acceptance camera',bpy.data.cameras.new('Acceptance camera'))
    sc.collection.objects.link(cam)
    cam.location=eye
    cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=lens
    cam.data.clip_start=.02
    sc.camera=cam
    sc.render.engine='CYCLES'
    sc.cycles.samples=16
    sc.cycles.use_denoising=True
    sc.render.resolution_x,sc.render.resolution_y=1400,900
    sc.render.resolution_percentage=100
    sc.render.image_settings.file_format='JPEG'
    sc.render.image_settings.quality=94
    sc.render.filepath=str(output/(name+'.jpg'))
    bpy.ops.render.render(write_still=True)

reset()
import_static_glb(models/'elevator.glb')
for obj in bpy.data.objects:
    if obj.name.startswith(('DoorOutside_', 'COL_')):
        obj.hide_render=True
        for child in obj.children_recursive: child.hide_render=True
sc=bpy.context.scene
sc.world=bpy.data.worlds.new('Cab ambience')
sc.world.use_nodes=True
sc.world.node_tree.nodes['Background'].inputs[0].default_value=(.06,.08,.11,1)
sc.world.node_tree.nodes['Background'].inputs[1].default_value=.14
sc.view_settings.view_transform='AgX'
area((0,-.15,2.50),(0,-.1,.3),118,(1,.84,.68),1.15)
area((-.42,.25,1.92),(.12,-.85,1.45),34,(.61,.81,1),1.1)
area((0,1.95,2.15),(0,-.5,.55),52,(.5,.74,1),1.15)
render('elevator_export_cabin',(.05,-.85,1.65),(0,1.3,1.5),17)
render('elevator_export_panel',(.17,-.24,1.54),(1.13,.535,1.40),38)

reset()
sc=bpy.context.scene
sc.world=bpy.data.worlds.new('Acceptance equirectangular sky')
sc.world.use_nodes=True
tree=sc.world.node_tree
tex=tree.nodes.new('ShaderNodeTexEnvironment')
tex.image=bpy.data.images.load(str(models/'sky_galaxy.jpg'))
tex.image.colorspace_settings.name='sRGB'
tree.links.new(tex.outputs['Color'],tree.nodes['Background'].inputs['Color'])
sc.view_settings.view_transform='Standard'
for degrees in (60,85):
    angle=math.radians(degrees)
    render('sky_up_'+str(degrees),(0,0,0),(0,math.cos(angle),math.sin(angle)),20)
