"""Blender 4.2: isolate overhead practical in editable and optimized shuttle.

Run from repo root with blender -b -P design/blender/tune_overhead.py.
The optimized asset's geometry bytes and named nodes are preserved. Only its
green batch index list is partitioned by height to isolate the overhead lamps.
build_shuttle.py authors the same material directly for full future rebuilds.
"""
import copy
import hashlib
import json
from pathlib import Path
import struct
import bpy

ROOT = Path(__file__).resolve().parents[2]
COLOR = (0.48, 0.62, 0.72)
STRENGTH = 0.65
bpy.ops.wm.open_mainfile(filepath=str(ROOT / 'design/blender/shuttle.blend'))
obj = bpy.data.objects['OverheadLeds']
old = obj.data.materials[0]
if old.name != 'led_overhead':
    material = old.copy()
    material.name = 'led_overhead'
    material.diffuse_color = (*COLOR, 1)
    shader = material.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*COLOR, 1)
    shader.inputs['Emission Color'].default_value = (*COLOR, 1)
    shader.inputs['Emission Strength'].default_value = STRENGTH
    obj.data.materials[0] = material
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / 'design/blender/shuttle.blend'), compress=True)

path = ROOT / 'public/models/shuttle.glb'
raw = path.read_bytes()
size = struct.unpack_from('<I', raw, 12)[0]
j = json.loads(raw[20:20+size])
if any(m.get('name') == 'led_overhead' for m in j['materials']):
    print('Already tuned; no runtime change')
else:
    baseline = copy.deepcopy(j)
    binary = bytearray(raw[28+size:])
    green = next(i for i, m in enumerate(j['materials']) if m.get('name') == 'led_green')
    node = next(n for n in j['nodes'] if n.get('name') == 'B14')
    mesh = j['meshes'][node['mesh']]
    primitive = mesh['primitives'][0]
    assert primitive['material'] == green and len(mesh['primitives']) == 1
    def offset(a):
        return j['bufferViews'][a['bufferView']].get('byteOffset', 0) + a.get('byteOffset', 0)
    pos = j['accessors'][primitive['attributes']['POSITION']]
    idx = j['accessors'][primitive['indices']]
    assert pos['componentType'] == 5122 and pos['normalized'] and idx['componentType'] == 5123
    stride = j['bufferViews'][pos['bufferView']].get('byteStride', 6)
    indices = struct.unpack_from('<' + 'H'*idx['count'], binary, offset(idx))
    def height(i):
        return node['translation'][1] + node['scale'][1] * max(-1, struct.unpack_from('<h', binary, offset(pos)+i*stride+2)[0]/32767)
    groups = [[], []]  # original pedestal, overhead
    for i in range(0, len(indices), 3):
        tri = indices[i:i+3]
        above = [height(v) > 2.5 for v in tri]
        assert len(set(above)) == 1, 'A triangle crosses fixture boundary'
        groups[int(above[0])].extend(tri)
    assert [len(g) for g in groups] == [108, 540], [len(g) for g in groups]
    material = copy.deepcopy(j['materials'][green])
    material['name'] = 'led_overhead'
    material['pbrMetallicRoughness']['baseColorFactor'] = [*COLOR, 1]
    material['emissiveFactor'] = list(COLOR)
    material['extensions']['KHR_materials_emissive_strength']['emissiveStrength'] = STRENGTH
    j['materials'].append(material)
    # Reorder the same existing index bytes in place; two accessors reference
    # disjoint ranges. No new vertex/index data or duplicate geometry is added.
    struct.pack_into('<' + 'H'*len(indices), binary, offset(idx), *(groups[0]+groups[1]))
    original_count = idx['count']
    idx['count'] = len(groups[0])
    idx['min'], idx['max'] = [min(groups[0])], [max(groups[0])]
    second = copy.deepcopy(idx)
    second['byteOffset'] = idx.get('byteOffset', 0) + len(groups[0])*2
    second['count'] = len(groups[1])
    second['min'], second['max'] = [min(groups[1])], [max(groups[1])]
    j['accessors'].append(second)
    overhead = copy.deepcopy(primitive)
    overhead['indices'], overhead['material'] = len(j['accessors'])-1, len(j['materials'])-1
    mesh['primitives'].append(overhead)
    assert j['nodes'] == baseline['nodes'] and j['animations'] == baseline['animations']
    assert j['bufferViews'] == baseline['bufferViews']
    start, end = offset(idx), offset(idx)+original_count*2
    original_binary = raw[28+size:]
    assert binary[:start] == original_binary[:start] and binary[end:] == original_binary[end:]
    assert sorted(tuple(indices[i:i+3]) for i in range(0,len(indices),3)) == sorted(tuple(g[i:i+3]) for g in groups for i in range(0,len(g),3))
    content = json.dumps(j, separators=(',', ':')).encode()
    content += b' ' * (-len(content)%4)
    result = struct.pack('<III', 0x46546c67, 2, 28+len(content)+len(binary)) + struct.pack('<I4s', len(content), b'JSON') + content + struct.pack('<I4s',len(binary),b'BIN\0') + binary
    path.write_bytes(result)
    report = dict(beforeBytes=len(raw), afterBytes=len(result), nodes=len(j['nodes']), meshes=len(j['meshes']), beforePrimitives=sum(len(m['primitives']) for m in baseline['meshes']), afterPrimitives=sum(len(m['primitives']) for m in j['meshes']), originalMaterial=baseline['materials'][green], overheadMaterial=material, trianglesUnchanged=True, vertexDataUnchanged=True, nodesUnchanged=True, animationsUnchanged=True, unaffectedMaterialsUnchanged=j['materials'][:-1] == baseline['materials'], binaryChanges='Only the existing 648 uint16 indices of B14 are reordered; triangle winding and values preserved', trianglesByFixture=[len(g)//3 for g in groups], sha256=hashlib.sha256(result).hexdigest())
    out = ROOT/'design/renders/ceiling-light'
    out.mkdir(parents=True, exist_ok=True)
    (out/'asset-validation.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2))
