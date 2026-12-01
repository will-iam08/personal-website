"""Bake the original v4 opening clips with Blender 4.2.

Blender -b --factory-startup --python-exit-code 1 -P design/blender/anim/bake_anims.py -- design/v4/models public/models/anim
"""

import argparse
import json
from math import cos, radians, sin, tau
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory

import bpy
from mathutils import Euler


SAMPLE_RATE = 24
# Keep tenths of a second on whole Blender frames while sampling at about 24 Hz.
TIMELINE_FPS = 120


def ease_out(t):
    return 1 - (1 - t) ** 3


def smooth(t):
    return t * t * (3 - 2 * t)


def ramp_open(t):
    peak = 24 / 29
    if t <= peak:
        return 2.0 * ease_out(t / peak)
    return 2.0 - 0.05 * smooth((t - peak) / (1 - peak))


def ramp_close(t):
    impact, rebound = 20 / 24, 22 / 24
    if t <= impact:
        return 1.95 - 1.99 * smooth(t / impact)
    if t <= rebound:
        return -0.04 + 0.055 * smooth((t - impact) / (rebound - impact))
    return 0.015 * (1 - smooth((t - rebound) / (1 - rebound)))


def phase(t):
    # Evaluate the same pose at both ends of a repeating clip.
    return tau * (t % 1)


def wave(t):
    raised, lower = 7 / 38, 31 / 38
    if t < raised:
        return 150 * smooth(t / raised)
    if t > lower:
        return 150 * smooth((1 - t) / (1 - lower))
    return 150 + 20 * sin(3 * tau * (t - raised) / (lower - raised))


def shrug(t):
    return smooth(min(t * 3, (1 - t) * 3, 1))


def bake_clip(name, seconds, poses):
    """Store one action per pivot, with a shared NLA track name for glTF export."""
    steps = round(seconds * SAMPLE_RATE)
    end_frame = round(seconds * TIMELINE_FPS)
    for node, channels in poses.items():
        obj = bpy.data.objects[node]
        obj.rotation_mode = 'QUATERNION'
        rest_location = obj.location.copy()
        rest_rotation = obj.rotation_quaternion.copy()
        rest_scale = obj.scale.copy()
        action = bpy.data.actions.new(f'{name}.{node}')
        for channel, sample in channels.items():
            components = 4 if channel == 'rotation_quaternion' else 3
            curves = [action.fcurves.new(channel, index=i) for i in range(components)]
            for index in range(steps + 1):
                x, y, z = sample(index / steps)
                if channel == 'location':
                    value = (rest_location.x + x, rest_location.y + y, rest_location.z + z)
                elif channel == 'scale':
                    value = (rest_scale.x * x, rest_scale.y * y, rest_scale.z * z)
                else:
                    value = rest_rotation @ Euler((x, y, z), 'XYZ').to_quaternion()

                frame = end_frame * index / steps
                for curve, component in zip(curves, value):
                    key = curve.keyframe_points.insert(frame, component, options={'FAST'})
                    key.interpolation = 'LINEAR'

            for curve in curves:
                curve.update()

        track = obj.animation_data_create().nla_tracks.new()
        track.name = name
        track.strips.new(action.name, 0, action)
        track.mute = True


def shuttle():
    # +X drops the ramp toward the rear. Blender +Z becomes glTF +Y,
    # and bank about the ship's forward axis (Blender +Y) becomes glTF -Z.
    bake_clip('RampOpen', 1.2, {'Ramp': {'rotation_quaternion': lambda t: (ramp_open(t), 0, 0)}})
    bake_clip('RampClose', 1.0, {'Ramp': {'rotation_quaternion': lambda t: (ramp_close(t), 0, 0)}})
    bake_clip('GearDown', 0.8, {'Gear': {
        'location': lambda t: (0, 0, 0.9 * (1 - ease_out(t))),
        'scale': lambda t: (1, 1, 0.01 + 0.99 * ease_out(t)),
    }})
    bake_clip('GearUp', 0.6, {'Gear': {
        'location': lambda t: (0, 0, 0.9 * (1 - ease_out(1 - t))),
        'scale': lambda t: (1, 1, 0.01 + 0.99 * ease_out(1 - t)),
    }})
    bake_clip('Hover', 2.0, {'Shuttle': {
        'location': lambda t: (0, 0, 0.12 * sin(phase(t))),
        'rotation_quaternion': lambda t: (0, -radians(1.5) * sin(phase(t)), 0),
    }})


def researcher():
    # Arm lift and head tilt are about Blender -Y for glTF +Z.
    bake_clip('Idle', 3.0, {
        'Torso': {'scale': lambda t: (1, 1, 1 + 0.01 * sin(phase(t)))},
        'ArmL': {'rotation_quaternion': lambda t: (radians(3) * sin(phase(t)), 0, 0)},
        'ArmR': {'rotation_quaternion': lambda t: (-radians(3) * sin(phase(t)), 0, 0)},
        'Head': {'rotation_quaternion': lambda t: (0, 0, radians(6) * sin(phase(t)))},
    })
    bake_clip('Walk', 1.0, {
        'LegL': {'rotation_quaternion': lambda t: (radians(28) * sin(phase(t)), 0, 0)},
        'LegR': {'rotation_quaternion': lambda t: (-radians(28) * sin(phase(t)), 0, 0)},
        'ArmL': {'rotation_quaternion': lambda t: (-radians(20) * sin(phase(t)), 0, 0)},
        'ArmR': {'rotation_quaternion': lambda t: (radians(20) * sin(phase(t)), 0, 0)},
        'Torso': {'location': lambda t: (0, 0, 0.03 * sin(2 * phase(t)))},
        'Head': {'rotation_quaternion': lambda t: (-radians(3) * sin(2 * phase(t)), 0, 0)},
    })
    bake_clip('Wave', 1.6, {'ArmR': {'rotation_quaternion': lambda t: (0, -radians(wave(t)), 0)}})
    bake_clip('Talk', 2.0, {
        'ArmR': {'rotation_quaternion': lambda t: (
            radians(10) * sin(2 * phase(t)), -radians(5) * (1 - cos(phase(t))) / 2, 0
        )},
        'Head': {'rotation_quaternion': lambda t: (radians(4) * sin(2 * phase(t)), 0, 0)},
    })
    bake_clip('Shrug', 1.2, {
        'ArmL': {'rotation_quaternion': lambda t: tuple(radians(angle) * shrug(t) for angle in (17, 48, -12))},
        'ArmR': {'rotation_quaternion': lambda t: tuple(radians(angle) * shrug(t) for angle in (17, -48, 12))},
        'Head': {'rotation_quaternion': lambda t: (0, -radians(9) * shrug(t), 0)},
    })


def read_glb(path):
    data = path.read_bytes()
    assert struct.unpack_from('<4sII', data) == (b'glTF', 2, len(data)), path
    json_size, json_type = struct.unpack_from('<I4s', data, 12)
    bin_header = 20 + json_size
    bin_size, bin_type = struct.unpack_from('<I4s', data, bin_header)
    assert json_type == b'JSON' and bin_type == b'BIN\0' and bin_header + 8 + bin_size == len(data), path
    return json.loads(data[20:bin_header]), bytearray(data[bin_header + 8:])


def add_animations(source, exported, output):
    # Re-export can change static materials, rotations and mesh buffers. Keep the
    # original asset intact and append only Blender's animation data.
    model, binary = read_glb(source)
    baked, baked_binary = read_glb(exported)
    assert 'animations' not in model and len(model['buffers']) == len(baked['buffers']) == 1
    node_ids = {node['name']: i for i, node in enumerate(model['nodes'])}
    assert len(node_ids) == len(model['nodes'])
    accessors = {}
    views = {}
    animations = baked['animations']

    for animation in animations:
        for channel in animation['channels']:
            target = channel['target']
            name = baked['nodes'][target['node']]['name']
            target['node'] = node_ids[name]

        for sampler in animation['samplers']:
            for key in ('input', 'output'):
                accessor_id = sampler[key]
                if accessor_id not in accessors:
                    accessor = baked['accessors'][accessor_id]
                    view_id = accessor['bufferView']
                    if view_id not in views:
                        view = baked['bufferViews'][view_id]
                        start = view.get('byteOffset', 0)
                        views[view_id] = len(model['bufferViews'])
                        model['bufferViews'].append({**view, 'byteOffset': len(binary)})
                        binary.extend(baked_binary[start:start + view['byteLength']])
                        binary.extend(b'\0' * (-len(binary) % 4))

                    accessors[accessor_id] = len(model['accessors'])
                    model['accessors'].append({**accessor, 'bufferView': views[view_id]})

                sampler[key] = accessors[accessor_id]

    model['animations'] = animations
    model['buffers'][0]['byteLength'] = len(binary)
    encoded = json.dumps(model, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    encoded += b' ' * (-len(encoded) % 4)
    with output.open('wb') as file:
        file.write(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(encoded) + len(binary), len(encoded), b'JSON'))
        file.write(encoded)
        file.write(struct.pack('<I4s', len(binary), b'BIN\0'))
        file.write(binary)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    if args.source.resolve() == args.output.resolve():
        parser.error('Choose an output directory separate from the source GLBs.')
    args.output.mkdir(parents=True, exist_ok=True)

    with TemporaryDirectory() as temp:
        for model, animate in [('shuttle.glb', shuttle), ('researcher.glb', researcher)]:
            source = args.source / model
            exported = Path(temp) / model
            bpy.ops.wm.read_factory_settings(use_empty=True)
            result = bpy.ops.import_scene.gltf(filepath=str(source))
            assert result == {'FINISHED'}, f'Import failed for {model}'
            bpy.context.scene.render.fps = TIMELINE_FPS
            animate()
            result = bpy.ops.export_scene.gltf(
                filepath=str(exported),
                export_format='GLB',
                export_animation_mode='ACTIONS',
                export_force_sampling=False,
                export_optimize_animation_size=False,
            )
            assert result == {'FINISHED'}, f'Export failed for {model}'
            add_animations(source, exported, args.output / model)


if __name__ == '__main__':
    main()
