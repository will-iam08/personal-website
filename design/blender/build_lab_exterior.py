"""Original PBR lab architecture aligned to the integrated shuttle/pad approach.

Blender 4.2 LTS:
blender -b --factory-startup --python-exit-code 1 -P design/blender/build_lab_exterior.py
Exports additive lab_exterior.glb. Mount at world (0,48.5,0), identity rotation/scale.
Review geometry is not exported: existing lab pad and exact flight camera samples.
"""
import bpy
import sys
import json
import math
import hashlib
from pathlib import Path
from mathutils import Quaternion, Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bl_common as bc
from build_connected_environments import ROOT, HERE, OUT, REVIEW, box, marker, collider, text, palette, batch, export, light, render

assert hashlib.sha256((OUT/'labpad.glb').read_bytes()).hexdigest() == '2679de2b8fc532bb7200e3734dd16f4b6382d542db30032328f80389394ccfd1', 'Accepted pad base changed; review approach before exporting'
assert hashlib.sha256((ROOT/'design/cinematics/flight_in.json').read_bytes().replace(b'\r\n',b'\n')).hexdigest() == 'e7ce9d9b7d1cf8669f336216ce08cea7b999e31f5b379dec97e45908b4b38610', 'Flight camera base changed; review approach before exporting'
bc.reset()
p = palette()
p['ink'] = bc.mat('Exterior / solid ivory lettering', (.86,.89,.84), 0,.65, (.68,.76,.70), .7)
p['lobby'] = bc.mat('Exterior / illuminated portal liner', (.24,.28,.29), .12,.72, (.17,.20,.21), .16)
p['glass'] = bc.mat('Connected / solar control glazing', (.055,.12,.15), .56,.21)

def lettering(name, body, pos, size):
    # resolution_u=1 approximated every Bezier by a single chord: curved glyphs
    # lost entire bowls/strokes even in close WebGL views. Solid closed faces,
    # modest extrusion and 8 curve samples survive glTF triangulation and mips.
    o = text(name, body, pos, size, p['ink'], root)
    o.data.resolution_u = 8
    o.data.offset = .0025
    o.data.extrude = .001
    o.data.space_character = 1.12
    return o
root = marker('LabExterior', (0,0,0), None, frame='rooftop-local', world_origin=[0,48.5,0])
marker('Threshold_LabExterior', (0,-2.8,0), root, eye_height=1.65)
marker('Spawn_LabExterior', (0,-10.2,0), root, eye_height=1.65)
marker('PadBridge_LabExterior', (0,-11.8,0), root)
marker('Light_ExteriorEntry', (0,-4.1,3.5), root, color='#ffd3a3', intensity=24, distance=11)

# Real tower masses; final roof matches existing roof floor at world Y=48.5.
box('Service plinth', (0,1.2,-42.8), (14.9,14.6,5.7), p['dark'], root)
box('Main structural core', (0,1.4,-18.7), (11.85,13.25,18.7), p['dark'], root)
box('Upper setback belt', (0,1.4,-2.0), (12.1,13.45,1.05), p['metal'], root)
box('Rooftop structural tray', (0,1.4,-.28), (12.2,13.50,.28), p['dark'], root)
# Surface below is shared by the forecourt and side service aisles. No floating planes.
box('Rooftop walk surface', (0,1.4,-.045), (12.17,13.47,.045), p['floor'], root)

# Cladding has credible replaceable cassettes, reveals and vertical load paths.
for row in range(7):
    z = -35.3 + row*5.05
    for col in range(10):
        x = (col-4.5)*2.35
        for sign in (-1,1):
            y = 1.4 + sign*13.31
            box('Facade mineral cassette', (x,y,z), (1.12,.065,1.77), p['panel'], root)
            box('Recessed ribbon window', (x,y+sign*.08,z+2.01), (1.09,.022,.37), p['glass'], root)
            box('Window head flashing', (x,y+sign*.13,z+2.42), (1.14,.06,.025), p['metal'], root)
        if col in (0,4,9):
            box('Facade restrained occupancy light', (x,-12.005,z+1.98), (.45,.01,.017), p['warm'], root)
    for sign in (-1,1):
        for k in range(10):
            y = -10.2+k*2.55
            box('Side cladding cassette', (sign*11.94,y,z), (.07,1.22,1.77), p['panel'], root)
            box('Side ribbon window', (sign*12.025,y,z+2.01), (.018,1.18,.37), p['glass'], root)
        box('Side horizontal drainage flashing', (sign*12.05,1.4,z-1.82), (.06,13.35,.035), p['metal'], root)
for sign in (-1,1):
    for y in (-12.1,14.9):
        box('Corner structural spine', (sign*12.07,y,-19), (.14,.16,18.7), p['metal'], root)
    for z in range(8):
        box('Plinth louver opening', (sign*10,-13.45,-40.2+z*.46), (3.1,.12,.11), p['metal'], root)

# Pavilion, at the existing airlock trigger plane z=+2.8 in world/root-local glTF.
box('Pavilion roof slab', (0,5.6,6.0), (10.9,8.7,.16), p['metal'], root)
box('Pavilion rear service wall', (0,14.0,2.9), (10.8,.20,2.9), p['dark'], root)
for sign in (-1,1):
    box('Pavilion side load wall', (sign*10.6,5.6,2.9), (.20,8.4,2.9), p['dark'], root)
    box('Entry portal shoulder', (sign*6.6,-2.82,2.85), (4.2,.18,2.85), p['dark'], root)
    for n in range(4):
        x = sign*(3.3+n*1.95)
        box('Front removable ceramic cassette', (x,-3.025,2.58), (.93,.045,1.92), p['panel'], root)
        box('Entry facade reveal', (x,-3.088,4.56), (.88,.012,.025), p['metal'], root)
        box('Entry lower service hatch', (x,-3.08,.36), (.85,.025,.25), p['metal'], root)
        box('Service hatch latch', (x+sign*.69,-3.12,.36), (.016,.018,.08), p['dark'], root)
    collider('COL_ExteriorEntryShoulder_'+str(sign), (sign*6.65,-2.9,2.8), (4.25,.25,2.8), root)
    # Side glazing is inset between real piers, rather than a luminous decal.
    for n in range(5):
        y = -.9+n*2.9
        box('Pavilion glazing panel', (sign*10.83,y,3.00), (.026,1.20,1.45), p['glass'], root)
        box('Pavilion side mullion', (sign*10.90,y-1.35,2.9), (.08,.10,2.9), p['metal'], root)
    collider('COL_ExteriorPavilionSide_'+str(sign), (sign*10.7,5.6,2.9), (.2,8.4,2.9), root)
box('Entry lintel', (0,-2.82,4.60), (2.40,.22,1.1), p['dark'], root)
box('Entry recessed leaf', (0,-2.79,1.65), (1.62,.035,1.65), p['metal'], root)
box('Entry leaf central gasket', (0,-2.835,1.65), (.014,.008,1.62), p['dark'], root)
for x in (-1.75,1.75):
    box('Portal reveal', (x,-3.0,1.71), (.055,.12,1.72), p['metal'], root)
    box('Shielded interlock strip', (x,-3.127,1.71), (.009,.007,1.48), p['warm'], root)
    box('Portal illuminated return', (x*1.065,-2.99,1.71), (.075,.12,1.72), p['lobby'], root)
    box('Portal continuous practical', (x*1.065,-3.121,1.71), (.016,.009,1.60), p['warm'], root)
box('Portal ceiling liner', (0,-3.02,3.48), (1.93,.48,.045), p['lobby'], root)
box('Portal ceiling practical', (0,-3.51,3.43), (1.72,.018,.015), p['warm'], root)
box('Door upper inset', (0,-2.838,2.82), (1.48,.008,.14), p['lobby'], root)
box('Entry weather visor', (0,-3.6,4.0), (10.9,1.1,.14), p['dark'], root)
box('Visor warm downlight', (0,-4.58,3.85), (3.8,.021,.018), p['warm'], root)
# The weather visor projects 1.56m in front of the lintel. Its silhouette hid
# the baseline (including the period and both L feet) at the 1.65m pad eye.
# Raise the whole inscription within the lintel, with clear sight to its bottom.
lettering('Original lab identity', 'W. LI  /  RESEARCH LAB', (0,-3.14,5.18), .43)
lettering('Entry wayfinding', '01  /  VISITOR ENTRY', (5.6,-3.18,2.62), .22)
lettering('Service wayfinding', 'SERVICE  /  AUTHORIZED', (-5.6,-3.18,2.62), .22)

# Roof service zone: baffled ventilation, cable trunking and original antenna array.
for sign in (-1,1):
    for y in (6,10.8):
        box('Weather sealed air handler', (sign*6.7,y,6.65), (1.35,1.75,.50), p['dark'], root)
        box('Air handler top flashing', (sign*6.7,y,7.18), (1.43,1.83,.04), p['metal'], root)
        for k in range(12):
            box('Air handler intake blade', (sign*6.7-1.37,y-1.5+k*.27,6.66), (.03,.07,.36), p['metal'], root)
    box('Roof cable trunk', (sign*3.4,6.7,6.31), (.18,5.6,.14), p['metal'], root)
    box('Roof drain leader', (sign*10.25,13.4,3), (.11,.12,3), p['metal'], root)
for z in (6.4,7.1,7.8):
    box('Antenna support mast', (0,11.9,z), (.09,.09,.48), p['metal'], root)
box('Directional research array', (0,11.9,8.3), (1.6,.2,.22), p['panel'], root)

# Forecourt markings are inset and restrained. Pad arrival gate stays fully open.
for sign in (-1,1):
    for y in (-4.9,-7.0,-9.1,-11.2):
        box('Inset forecourt guide', (sign*2.3,y,-.002), (.025,.53,.002), p['warm'], root)
    for x in (3.8,5.8,7.8,9.8,11.7):
        box('Forecourt railing post', (sign*x,-11.85,.55), (.035,.035,.55), p['metal'], root)
    box('Forecourt top rail', (sign*7.2,-11.85,1.1), (4.6,.035,.035), p['metal'], root)
    box('Forecourt toe board', (sign*7.2,-11.85,.08), (4.6,.035,.08), p['dark'], root)
    collider('COL_ExteriorGateRail_'+str(sign), (sign*7.2,-11.85,.60), (4.6,.08,.61), root)
    box('Side rooftop top rail', (sign*11.85,-7.3,1.1), (.035,4.55,.035), p['metal'], root)
    for y in (-3.0,-4.8,-6.6,-8.4,-10.2,-11.8):
        box('Side rooftop stanchion', (sign*11.85,y,.55), (.035,.035,.55), p['metal'], root)
    collider('COL_ExteriorSideRail_'+str(sign), (sign*11.85,-7.3,.60), (.08,4.55,.61), root)

batch(root)
export('lab_exterior', [root])
if '--asset-only' in sys.argv:
    sys.exit(0)

# Review the original, integrated pad in place; do not add its geometry to GLB.
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(OUT/'labpad.glb'))
new = set(bpy.data.objects)-before
pad_roots = [o for o in new if o.parent is None]
for o in pad_roots:
    o.rotation_euler.z = math.pi
    o.location = (0,-29.5,0)
light((-12,-15,22),(0,0,-6),8500,(.65,.77,1),18)
light((14,-5,12),(0,2,0),6500,(1,.76,.51),12)
light((0,-9,5),(0,-2,1),1200,(1,.77,.52),7)

def convert(v):
    return Vector((v.x,-v.z,v.y))

flight = json.loads((ROOT/'design/cinematics/flight_in.json').read_text())
for t in (36,42,46):
    k = min(flight['keyframes'], key=lambda k:abs(k['t']-t))
    qx,qy,qz,qw = k['shuttle']['quat']
    quat = Quaternion((qw,qx,qy,qz))
    origin = Vector(k['shuttle']['pos'])-Vector((62,60,-300.8))
    eye = convert(origin+quat@Vector(k['camera']['offset']))
    look = convert(origin+quat@Vector(k['camera']['look']))
    # Blender horizontal FOV derived from the runtime vertical FOV at 16:9.
    lens = 36/(2*math.tan(math.radians(k['camera']['fov'])/2)*(16/9))
    render('exterior_flight_'+str(t).replace('.','_'), eye, look, lens)
render('exterior_pad_eye',(0,-19,1.65),(0,-2.8,2.9),23)
render('exterior_architecture',(31,-42,19),(0,1,-11),29)
