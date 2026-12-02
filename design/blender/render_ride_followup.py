"""Render the checked-in editable route camera at key walk/flight phases."""
from pathlib import Path
import bpy
root = Path(__file__).resolve().parents[2]
out = root/'design/renders/flight-walk'
for name,times in [('flight_in',[20,36.5,41.5,43.1]),('flight_out',[54])]:
    bpy.ops.wm.open_mainfile(filepath=str(root/'design/cinematics'/f'{name}.blend'))
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 12
    sc.cycles.use_denoising = True
    sc.render.resolution_x,sc.render.resolution_y = 960,540
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 90
    for t in times:
        sc.frame_set(round(t*24)+1)
        sc.render.filepath = str(out/f'{name}-{t}.jpg')
        bpy.ops.render.render(write_still=True)
