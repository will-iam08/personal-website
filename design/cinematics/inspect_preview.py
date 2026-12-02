import bpy
from pathlib import Path
from mathutils import Vector
root=Path(__file__).resolve().parents[2]
bpy.ops.wm.open_mainfile(filepath=str(root/'design/cinematics/flight_in.blend'))
sc=bpy.context.scene
def three(v):return [round(v.x,3),round(v.z,3),round(-v.y,3)]
for t in (20,40,41.5,43.1,52):
 sc.frame_set(round(t*24)+1)
 print('PREVIEW',t,'eye',three(sc.camera.matrix_world.translation),'look',three(bpy.data.objects['CIN_LookAt'].matrix_world.translation))
 if t==43.1:
  eye=sc.camera.matrix_world.translation
  hit=sc.ray_cast(bpy.context.evaluated_depsgraph_get(),eye,Vector((0,0,-1)))
  print('DOWNWARD',hit[0],three(hit[1]),hit[4].name if hit[4] else None)
for name in ('LabPad','LabApron_DeckAO','CIN_ShuttlePath'):
 o=bpy.data.objects.get(name)
 print('ROOT',name,three(o.matrix_world.translation),list(o.rotation_euler))
