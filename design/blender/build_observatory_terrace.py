"""Blender 4.2 LTS: add an accessible outdoor terrace to the existing L2 rig.

blender -b --factory-startup --python-exit-code 1 -P design/blender/build_observatory_terrace.py
Always starts from observatory.blend; saves observatory_terrace.blend and observatory.glb.
Never changes the original editable source or the telescope/elevator contract.
"""
import bpy
import sys
import math
import hashlib
import subprocess
import os
from pathlib import Path
from collections import defaultdict
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bl_common as bc
from build_connected_environments import HERE, OUT, REVIEW, box, marker, collider, text, palette, batch, light, render

BASE = HERE / 'observatory_slim_base.glb'
assert hashlib.sha256(BASE.read_bytes()).hexdigest() == 'de7a2cd0947446c4f2dc1448b9482475e9175c7feec34a4c3315f0581e1801af', 'Accepted 3aacccb GLB base changed'
assert hashlib.sha256((HERE/'observatory.blend').read_bytes()).hexdigest() == 'a88a155305c75ac6cb6705e7891ca177058c7cb8f3af6f3879c16bf890152b55', 'Editable construction reference changed'
bpy.ops.wm.open_mainfile(filepath=str(HERE / 'observatory.blend'))
scene = bpy.context.scene
if bpy.context.window:
    bpy.context.window.scene = scene
bc.MATS.clear()
p = palette()
root = bpy.data.objects['Observatory']
original_names = set(bpy.data.objects.keys())
bpy.context.view_layer.update()

# Remove only one 1.63m rear-wall cassette. It becomes a real step-free passage,
# away from telescope, seating and the existing lift portal.
remove = []
for obj in list(scene.objects):
    pos = obj.matrix_world.translation
    if any(obj.name.startswith(prefix) for prefix in
        ('Rear bulkhead','Rear panel lower','Rear panel upper','Rear reveal practical')):
        if abs(pos.x + 4.2575) < .02:
            remove.append(obj)
    if obj.name in ('Gallery wall identification','Gallery wall subline','COL_RearWest'):
        remove.append(obj)
for obj in remove:
    bpy.data.objects.remove(obj, do_unlink=True)

# Replace broad wall AABB with two boxes separated by the actual opening.
collider('COL_RearWest_A', (-6.787,-5.495,1.31), (1.713,.235,1.34), root)
collider('COL_RearWest_B', (-2.131,-5.495,1.31), (1.306,.235,1.34), root)
terrace = marker('ObservatoryTerrace', (0,0,0), root)

floor_edge = -3.15 + 8.60 * math.cos(math.radians(106))
# Main terrace and neck meet exactly; original floor ends at floor_edge.
box('Step free access neck', (-4.2575,(-7.3+floor_edge)/2,-.11),
    (.70,(7.3+floor_edge)/2,.11), p['floor'], terrace)
box('Outdoor terrace slab', (-6,-9.65,-.11), (4.8,2.35,.11), p['floor'], terrace)
box('Exposed slab fascia', (-6,-9.65,-.28), (4.86,2.41,.06), p['dark'], terrace)

marker('LandingThreshold_Terrace', (-4.2575,floor_edge,0), terrace, eye_height=1.65)
# Blender +90deg Z becomes glTF +90deg Y: local -Z points west towards city.
spawn = marker('Spawn_ObservatoryTerrace', (-7.6,-9.4,0), terrace, eye_height=1.65)
spawn.rotation_euler.z = math.pi/2
eye = marker('CamTerraceCity', (-7.6,-9.4,1.65), terrace, semantics='eye; do not add eye height')
eye.rotation_euler.z = math.pi/2
marker('CamTerraceCityLook', (-80,-9.4,.8), terrace)
marker('Light_TerraceAccess', (-4.2575,-6.5,2.6), terrace, color='#ffd7a0', intensity=14, distance=9)
floor = marker('DeckFloor_COL', (-6,-9.65,-.11), terrace,
    collision='floor', half_extents=[4.8,.11,2.35], surface_y=0,
    note='glTF local half extents; floor support metadata, not an obstacle')
rail_root = marker('DeckRail_COL', (0,0,0), terrace, collision='group')


def rail(name, a, b):
    """1.10m rail, toe board and close vertical infill, clear above eye sightline."""
    ax, ay = a
    bx, by = b
    length = math.hypot(bx-ax, by-ay)
    angle = math.atan2(by-ay,bx-ax)
    mid = ((ax+bx)/2,(ay+by)/2)
    for h, thick, material in ((.055,.11,p['dark']),(.62,.025,p['metal']),(1.10,.035,p['metal'])):
        o = box(name+' horizontal', (*mid,h), (length/2,.026,thick), material, terrace)
        o.rotation_euler.z = angle
    # Real vertical bars at <100mm clear gap. All batched by material on export.
    count = math.ceil(length/.115)
    for i in range(count+1):
        u = i/count
        box(name+' infill', (ax+(bx-ax)*u,ay+(by-ay)*u,.59), (.009,.009,.49), p['metal'], terrace)
    for i in range(math.ceil(length/1.2)+1):
        u = min(1,i/math.ceil(length/1.2))
        box(name+' post', (ax+(bx-ax)*u,ay+(by-ay)*u,.55), (.032,.032,.55), p['dark'], terrace)
    col = collider('COL_TerraceRail_'+name, (*mid,.59),
        ((length/2 if abs(bx-ax)>.01 else .08),(.08 if abs(bx-ax)>.01 else length/2),.60), rail_root)


rail('South',(-10.8,-12),(-1.2,-12))
rail('West',(-10.8,-12),(-10.8,-7.3))
rail('East',(-1.2,-12),(-1.2,-7.3))
rail('BackWest',(-10.8,-7.3),(-4.9575,-7.3))
rail('BackEast',(-3.5575,-7.3),(-1.2,-7.3))
rail('AccessWest',(-4.9575,-7.3),(-4.9575,-5.73))
rail('AccessEast',(-3.5575,-7.3),(-3.5575,-5.73))

for x in (-4.98,-3.535):
    box('Terrace doorway jamb', (x,-5.50,1.45), (.045,.20,1.45), p['metal'], terrace)
box('Terrace doorway lintel', (-4.2575,-5.50,2.96), (.77,.20,.06), p['metal'], terrace)
text('Terrace route sign', 'SKY TERRACE', (-4.2575,-5.275,3.17), .145, p['ink'], terrace, False)
text('Terrace view sign', 'CITY OVERLOOK', (-6,-11.90,.48), .21, p['ink'], terrace, False)
for x in (-4.84,-3.67):
    box('Shielded access guide', (x,-6.5,.06), (.018,.6,.012), p['warm'], terrace)

# Enclosing rectangle must include the extension; void boxes enforce the L shape.
bounds = bpy.data.objects['COL_Bounds']
bpy.data.objects.remove(bounds, do_unlink=True)
collider('COL_Bounds', ((-11.1+8.63)/2,(-12.3+5.58)/2,1.31),
    ((11.1+8.63)/2,(12.3+5.58)/2,1.34), root)
collider('COL_TerraceVoid_W', (-9.85,-.90,1.31), (1.25,6.4,1.34), root)
collider('COL_TerraceVoid_RearWest', (-6.79,-6.515,1.31), (1.72,.785,1.34), root)
collider('COL_TerraceVoid_RearEast', (2.54,-6.515,1.31), (6.09,.785,1.34), root)
collider('COL_TerraceVoid_FarEast', (3.715,-9.65,1.31), (4.915,2.35,1.34), root)

# Preserve editable unbatched source separately. Original observatory.blend stays intact.
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'observatory_terrace.blend'), compress=True)

# Batch original geometry by its existing parent so animations and interaction meshes survive.
batches = defaultdict(list)
preserve = {'Btn_Call_L2','Screen_TelescopeTelemetry'}
for obj in list(root.children_recursive):
    if obj.type == 'FONT':
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.convert(target='MESH')
    if obj.type == 'MESH' and obj.name not in preserve and not obj.name.startswith('COL_'):
        bc.apply_modifiers(obj)
        batches[(obj.parent, obj.data.materials[0])].append(obj)
for (parent, material), objects in batches.items():
    merged = bc.join(objects, parent.name+'__'+material.name)
    merged.parent = parent
    merged.data.materials.clear()
    merged.data.materials.append(material)
    for face in merged.data.polygons:
        face.material_index = 0

for side in ('L','R'):
    bpy.data.objects['DoorOutside_L2_'+side].animation_data.nla_tracks['DoorsClose'].mute = False
scene.frame_set(1)
bpy.ops.object.select_all(action='DESELECT')
root.select_set(True)
# Only the new terrace and replacement collision boxes go through Blender's
# exporter. The accepted compact runtime graph is patched directly, never rebuilt
# from this older editable construction reference.
for o in root.children_recursive:
    if o.name not in original_names or o.name == 'COL_Bounds':
        # Original batched review meshes have new names too; select new geometry
        # only when its ancestor is ObservatoryTerrace, or a new collision node.
        if o == terrace or o in terrace.children_recursive or o.name.startswith('COL_'):
            o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(REVIEW/'terrace_delta.glb'), export_format='GLB',
    use_selection=True, export_yup=True, export_extras=True, export_animations=True,
    export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_cameras=False, export_lights=False)
environment = dict(os.environ)
environment.setdefault('NODE_PATH', str(Path(os.environ['TEMP'])/'model-acceptance-tools/node_modules'))
subprocess.run(['node', str(HERE/'compose_observatory_terrace.cjs'), str(BASE),
    str(REVIEW/'terrace_delta.glb'), str(OUT/'observatory.glb')], check=True, env=environment)

# Lit asset-only evidence: no invented city is exported. Runtime city remains Opus-owned.
light((-7,-9,5),(-6,-9,0),950,(.65,.78,1),5)
render('terrace_access',(-4.2575,-3.2,1.65),(-4.2575,-10,1.2),23)
render('terrace_city_eye',(-7.6,-9.4,1.65),(-30,-9.4,1.1),23)
render('terrace_layout',(-15,-18,8),(-4,-6,0),25)
