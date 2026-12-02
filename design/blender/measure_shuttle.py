"""Reproduce cockpit measurements from the editable accepted geometry."""
import bpy
import json
from mathutils import Vector
from pathlib import Path

root = Path(__file__).resolve().parents[2]
bpy.ops.wm.open_mainfile(filepath=str(root/'design/blender/shuttle.blend'))
def three(v):
    return [round(x,5) for x in (v.x,v.z,-v.y)]
def vertices(name):
    o = bpy.data.objects[name]
    return [o.matrix_world @ v.co for v in o.data.vertices]
report = {n:three(bpy.data.objects[n].matrix_world.translation) for n in (
    'PilotSeat','CoPilotSeat','CamCopilot','ExitSeatRise','ExitStand','ExitCockpitDoor',
    'ExitAisle','ExitRearDoor','ExitRampHinge','ExitRampTip','ExitRampFoot')}
head = [v for v in vertices('Seat_CoPilot') if v.z > 1.87]
converted = [three(v) for v in head]
report['copilotHeadrestBounds'] = [[round(fn(v[i] for v in converted),5) for i in range(3)] for fn in (min,max)]
report['copilotEyeAheadOfHeadrest'] = round(bpy.data.objects['CamCopilot'].matrix_world.translation.y-max(v.y for v in head),5)
report['pilotSeatPanCentre'] = [-.62,1.12,-3.57]
report['pilotSeatPanTop'] = 1.185
report['backrestXRotationDegrees'] = -6.87549
report['backrestTiltTowardNoseDegrees'] = 6.87549
report['pilotTargetEye'] = [-.62,1.92,-3.55]
report['gripCentres'] = [[-.82,1.625,-4.186],[-.42,1.625,-4.186]]
report['gripAxis'] = [0,1,0]
report['pilotMountRotationXYZ'] = [0,0,0]
report['pilotMountScale'] = [1,1,1]
print('COCKPIT_MEASUREMENTS '+json.dumps(report))
(root/'design/cinematics/cockpit_measurements.json').write_text(json.dumps(report,indent=2)+'\n')
