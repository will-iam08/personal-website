"""Use glTF takes directly in the Blender flight scenes and shuttle stills."""
from pathlib import Path

import bpy


def import_takes(path: Path):
    bpy.ops.import_scene.gltf(filepath=str(path))
    takes = {}
    for obj in bpy.context.selected_objects:
        data = obj.animation_data
        if not data:
            continue
        data.action = None
        for track in tuple(data.nla_tracks):
            for strip in track.strips:
                action = strip.action
                action.use_fake_user = True
                takes.setdefault(track.name, {})[obj] = action
            data.nla_tracks.remove(track)
    return takes


def schedule_take(takes, name, first_frame, duration_frames=None, hold=True):
    for obj, action in takes[name].items():
        tracks = obj.animation_data.nla_tracks
        track = tracks.get("Cinematic takes") or tracks.new()
        track.name = "Cinematic takes"
        strip = track.strips.new(name, first_frame, action)
        if duration_frames is not None:
            start, end = action.frame_range
            strip.scale = duration_frames / (end - start)
        strip.extrapolation = "HOLD" if hold and len(track.strips) == 1 else "HOLD_FORWARD" if hold else "NOTHING"
        strip.blend_type = "REPLACE"
