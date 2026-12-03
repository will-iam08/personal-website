"""Blender 4.2 LTS; additive connected environments, metres, no decoders.

blender -b --factory-startup --python-exit-code 1 -P design/blender/build_connected_environments.py -- landings
Other modes: terrace, exterior. Each writes its own GLB, blend and review stills.
The terrace mode loads the checked-in observatory.blend and preserves its rig.
"""
import bpy
import sys
import math
import json
import struct
from pathlib import Path
from collections import defaultdict
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
import bl_common as bc

OUT = ROOT / 'public/models'
REVIEW = ROOT / 'design/renders/connected'
REVIEW.mkdir(parents=True, exist_ok=True)


def parent_local(obj, parent):
    # All construction coordinates are asset coordinates; roots remain identity.
    obj.parent = parent


def box(name, pos, half, material, parent):
    o = bc.cube(name, pos, half, material, parent=parent)
    uv = o.data.uv_layers.new(name='TrimUV')
    for face in o.data.polygons:
        normal = face.normal
        axis = max(range(3), key=lambda i: abs(normal[i]))
        axes = [i for i in range(3) if i != axis]
        for i in face.loop_indices:
            v = o.data.vertices[o.data.loops[i].vertex_index].co
            uv.data[i].uv = (v[axes[0]]*.25, v[axes[1]]*.25)
    return o


def marker(name, pos, parent, **extras):
    o = bc.empty(name, pos)
    o.parent = parent
    for key, value in extras.items():
        o[key] = value
    return o


def collider(name, pos, half, parent):
    o = box(name, pos, half, None, parent)
    o.hide_render = True
    o.display_type = 'WIRE'
    o['collision'] = 'box'
    return o


def text(name, body, pos, size, material, parent, facing_front=True):
    curve = bpy.data.curves.new(name, 'FONT')
    curve.body = body
    curve.size = size
    curve.align_x = 'CENTER'
    curve.resolution_u = 1
    o = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(o)
    o.location = pos
    # face -Blender Y, towards an approaching camera, with Z upright.
    o.rotation_euler = (math.pi / 2, 0, 0) if facing_front else (math.pi / 2, 0, math.pi)
    o.data.materials.append(material)
    o.parent = parent
    return o


def palette():
    p = {
        'panel': bc.mat('Connected / mineral ceramic', (.24,.27,.29), .13,.64),
        'dark': bc.mat('Connected / graphite service steel', (.036,.049,.060), .55,.39),
        'metal': bc.mat('Connected / satin titanium', (.24,.29,.32), .78,.32),
        'floor': bc.mat('Connected / mineral aggregate deck', (.080,.092,.10), .12,.71),
        'ink': bc.mat('Connected / wayfinding ivory', (.74,.76,.70), .05,.53, (.40,.46,.45), .25),
        'warm': bc.mat('Connected / recessed amber', (.70,.42,.17), 0,.45, (1,.62,.31), 2),
        'cool': bc.mat('Connected / recessed ice', (.24,.51,.57), 0,.45, (.40,.78,.86), 1.7),
        'sand': bc.mat('Connected / recessed neutral', (.62,.65,.59), 0,.45, (.85,.91,.78), 1.8),
    }
    # Original reusable 1K ceramic/metal trim sheet; external editable JPEG,
    # embedded in GLBs, no external request or decoder dependency.
    path = OUT / 'connected_trim.jpg'
    if not path.exists():
        from array import array
        pixels = array('f')
        for y in range(1024):
            for x in range(1024):
                grain = (((x*1973+y*9277)^12345) % 97)/97*.018
                seam = -.075 if x % 256 < 3 else 0
                value = grain + seam
                pixels.extend((.52+value,.55+value,.57+value,1))
        image = bpy.data.images.new('Original connected trim', 1024, 1024)
        image.pixels.foreach_set(pixels)
        image.file_format = 'JPEG'
        image.filepath_raw = str(path)
        image.save()
    image = bpy.data.images.load(str(path), check_existing=True)
    image.pack()
    node = p['panel'].node_tree.nodes.new('ShaderNodeTexImage')
    node.image = image
    p['panel'].node_tree.links.new(node.outputs['Color'], p['panel'].node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    return p


def batch(root):
    """One mesh per material under each new static root, colliders stay separate."""
    groups = defaultdict(list)
    for o in list(root.children_recursive):
        if o.type == 'FONT':
            bpy.ops.object.select_all(action='DESELECT')
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.convert(target='MESH')
        if o.type == 'MESH' and not o.name.startswith('COL_') and not o.get('collision'):
            groups[o.data.materials[0].name].append(o)
    for material, objects in groups.items():
        mesh = bc.join(objects, root.name + '__' + material.split('/')[-1].strip())
        mesh.parent = root
        # Joining same-material meshes can leave duplicate slots; remap to one.
        m = mesh.data.materials[0]
        mesh.data.materials.clear()
        mesh.data.materials.append(m)
        for poly in mesh.data.polygons:
            poly.material_index = 0


def export(name, roots):
    bpy.ops.object.select_all(action='DESELECT')
    for root in roots:
        root.select_set(True)
        for o in root.children_recursive:
            o.select_set(True)
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(filepath=str(OUT / (name + '.glb')), export_format='GLB',
        use_selection=True, export_yup=True, export_extras=True,
        export_animations=True, export_animation_mode='NLA_TRACKS',
        export_force_sampling=True, export_cameras=False, export_lights=False)
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / (name + '.blend')))


def light(pos, target, energy, color, size=4):
    d = bpy.data.lights.new('Review softbox', 'AREA')
    d.energy, d.color, d.shape, d.size = energy, color, 'DISK', size
    o = bpy.data.objects.new('Review softbox', d)
    bpy.context.scene.collection.objects.link(o)
    o.location = pos
    o.rotation_euler = (Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
    return o


def render(name, eye, look, lens=23):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 20
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    sc.render.resolution_percentage = 100
    sc.world = sc.world or bpy.data.worlds.new('Review world')
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.10,.15,.22,1)
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = .5
    camera = bpy.data.objects.new('Review eye', bpy.data.cameras.new('Review eye'))
    sc.collection.objects.link(camera)
    camera.location = eye
    camera.rotation_euler = (Vector(look)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.lens = lens
    camera.data.clip_start = .03
    sc.camera = camera
    sc.view_settings.view_transform = 'AgX'
    sc.render.filepath = str(REVIEW / (name + '.png'))
    bpy.ops.render.render(write_still=True)


def landings():
    bc.reset()
    p = palette()
    roots = []
    for floor, title, subtitle, accent in (
        ('L2','OBSERVATORY','SKY TERRACE  /  TELESCOPE', 'warm'),
        ('L1','RESEARCH LAB','PROJECTS  /  RECEPTION', 'sand'),
        ('B1','SERVER CORE','COMPUTE  /  PROJECT ARCHIVE', 'cool')):
        root = marker('Landing_'+floor, (0,0,0), None, frame='cab-local', floor=floor)
        roots.append(root)
        marker('LandingThreshold_'+floor, (0,1.488,0), root, surface_y=0)
        marker('LandingSpawn_'+floor, (0,3.5,0), root, eye_height=1.65)
        marker('Light_Landing_'+floor, (0,4,2.8), root,
            color={'warm':'#f6bd83','sand':'#d9e8cd','cool':'#76bacb'}[accent], intensity=12, distance=12)
        # Coplanar top exactly Z=0; overlaps cab sill by .008m horizontally only.
        box('Continuous landing deck', (0,4.21,-.11), (3.40,2.73,.11), p['floor'], root)
        box('Connected cross hall deck', (0,8.22,-.11), (6.2,1.28,.11), p['floor'], root)
        box('Cross hall ceiling', (0,8.22,3.45), (6.2,1.28,.12), p['dark'], root)
        box('Flush threshold', (0,1.59,-.018), (.90,.11,.018), p['metal'], root)
        # Corridor splays out behind the cab's 1.65m clear opening.
        for sign in (-1,1):
            box('Portal return', (sign*2.23,1.73,1.68), (1.33,.15,1.68), p['dark'], root)
            box('Side structural wall', (sign*3.35,4.30,1.65), (.12,2.55,1.65), p['dark'], root)
            for i in range(3):
                y = 2.4 + i*1.4
                box('Replaceable ceramic liner', (sign*3.20,y,1.85), (.045,.65,1.24), p['panel'], root)
                box('Service kickplate', (sign*3.17,y,.26), (.06,.65,.18), p['metal'], root)
                box('Recessed vertical trim', (sign*3.14,y-.66,1.8), (.016,.014,1.2), p['metal'], root)
            box('Low perimeter practical', (sign*3.10,5.4,.13), (.022,3.6,.018), p[accent], root)
            collider('COL_'+floor+'_Side'+str(sign), (sign*3.35,4.30,1.65), (.12,2.55,1.65), root)
        box('Acoustic ceiling', (0,4.32,3.45), (3.45,2.62,.12), p['dark'], root)
        for y in (2.6,4.5,6.4,8.3):
            box('Ceiling cassette', (0,y,3.29), (2.99,.70,.05), p['panel'], root)
            box('Shielded ceiling practical', (0,y,3.23), (1.7,.035,.018), p[accent], root)
        box('Directory wall', (0,9.45,1.65), (6.2,.13,1.65), p['panel'], root)
        box('Directory inset', (0,9.30,1.87), (2.6,.025,.94), p['dark'], root)
        text('Floor identity', floor+'  /  '+title, (0,9.26,2.19), .38, p['ink'], root)
        text('Destination direction', subtitle, (0,9.26,1.72), .17, p['ink'], root)
        text('Direction arrows', '<   PUBLIC ACCESS   >', (0,9.26,1.26), .14, p[accent], root)
        collider('COL_'+floor+'_End', (0,9.45,1.65), (6.2,.13,1.65), root)
        # Visible destination furniture stays out of 2.4m central approach aisle.
        if floor == 'B1':
            for sign in (-1,1):
                for y in (5.3,7.4):
                    box('Server enclosure', (sign*2.56,y,1.22), (.38,.72,1.22), p['dark'], root)
                    for z in range(9):
                        box('Server blade', (sign*2.56,y-.735,.37+z*.21), (.32,.024,.073), p['metal'], root)
                        box('Server status', (sign*2.35,y-.765,.37+z*.21), (.024,.008,.012), p['cool'], root)
                    collider('COL_'+floor+'_Rack'+str(sign)+str(y), (sign*2.56,y,1.22), (.38,.72,1.22), root)
        else:
            for sign in (-1,1):
                box('Visitor bench base', (sign*2.57,5.5,.22), (.38,1.2,.22), p['dark'], root)
                box('Visitor bench seat', (sign*2.57,5.5,.46), (.40,1.23,.04), p['panel'], root)
                collider('COL_'+floor+'_Bench'+str(sign), (sign*2.57,5.5,.25), (.40,1.23,.25), root)
        # Expansion joints lie below the walk plane, not a second floating deck.
        for y in (3,4.5,6,7.5,9):
            box('Deck inlay', (0,y,-.001), (3.1,.006,.001), p['metal'], root)
        batch(root)
    export('landings', roots)
    for root in roots:
        for r in roots:
            r.hide_render = r != root
            for o in r.children_recursive:
                o.hide_render = r != root or bool(o.get('collision'))
        lamps = [light((0,3,2.9),(0,5,0),650,(.78,.85,1),3),
                 light((0,7,3),(0,7,0),600,(1,.77,.54),3)]
        render(root.name+'_cab_eye', (.05,-.85,1.65), (0,7.8,1.65))
        for o in lamps:
            bpy.data.objects.remove(o, do_unlink=True)


if __name__ == '__main__':
    mode = sys.argv[sys.argv.index('--') + 1]
    if mode == 'landings':
        landings()
    else:
        raise ValueError('Unknown mode: '+mode)
