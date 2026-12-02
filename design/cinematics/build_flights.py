"""Author the two editable Blender scenes or re-export their current animation."""

import json
import math
from pathlib import Path
import subprocess
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE.parent / "blender"))
from bl_common import COLLS, MATS, coll, empty, import_static_glb, interp, mat, reset
from shuttle_takes import import_takes, schedule_take

FPS = 24
DURATION = 22
OUT_DURATION = 24
STATION = (0, 40, -20.5)
LAB = (62, 60, -271.3)
SEAT = (-1.1, 1.92, 1.46)
SILL = (0, 2.37, 5.70)
FOOT = (0, 1.68, 8.50)
COCKPIT = (0, 2.37, -3.70)
# Front three-quarter exterior, far enough back to frame the full deployed span.
STATION_EYE = Vector((-14, 45, -39))
ROOFTOP = (62, 61.65, -290.6)
ROOFTOP_LOOK = (62, 61.65 + 20 * math.tan(.08), -310.6)
BASIS = Matrix.Rotation(-math.pi / 2, 3, "X")
TO_THREE = BASIS.to_quaternion()

# Time, opening-space position, and yaw/pitch/roll in degrees. Hover-turn on the
# far side of the lab pad so the nose looks down the landing approach.
INBOUND = [
    (0, STATION, (0,0,0)),
    (3.12, STATION, (0,0,0)),
    (3.50, (0,40.46,-20.62), (0,.6,0)),
    (3.86, (0,41.75,-21.20), (-1,2.8,-.5)),
    (4.50, (0,44.5,-28), (-2,6,-2)),
    (5.30, (1,52,-44), (-9,9,-8)),
    (6.30, (8,65,-65), (-24,13,-15)),
    (7.29, (19,92,-89), (-23,15,-4)),
    (8.29, (24,126,-112), (-4,14,12)),
    (9.29, (22,157,-139), (1,10,5)),
    (10.29, (20,185,-164), (-7,4,-3)),
    (11.29, (27,190,-191), (-19,0,-8)),
    (12.29, (43,179,-221), (-24,-4,-4)),
    (13.29, (56,145,-247), (-22,-7,3)),
    (14.25, (63,118,-269), (-19,-6,7)),
    (15.15, (64,97,-281.5), (-64,-4,9)),
    (16.16, (63,73,-282.4), (-145,-4,5)),
    (16.68, (62.45,64.6,-280.3), (-171,-5,2)),
    (17.17, (62,62.1,-277.6), (-178,-3,-1)),
    (17.88, (62,60.75,-272.8), (-180,-1.3,0)),
    (18.25, (62,60.32,-271.55), (-180,0,0)),
    (18.54, LAB, (-180,0,0)),
    (18.72, (62,60.05,-271.3), (-180,0,0)),
    (18.92, (62,60.003,-271.3), (-180,0,0)),
    (18.98, LAB, (-180,0,0)),
    (19.04, LAB, (-180,0,0)),
    (DURATION, LAB, (-180,0,0))
]


def pose_quat(angles):
    yaw, pitch, roll = map(math.radians, angles)
    return (Quaternion((0,1,0), yaw) @ Quaternion((1,0,0), pitch) @ Quaternion((0,0,-1), roll))


def from_three(v):
    x, y, z = v
    return Vector((x, -z, y))


def to_three(v):
    x, y, z = v
    return [round(n, 4) for n in (x, z, -y)]


def returning():
    span = 18.54 - 3.12
    path = [(0, LAB, (180,0,0))]
    for t, p, angles in reversed([row for row in INBOUND[1:] if row[0] <= 18.54]):
        time = 2.55 + (18.54-t)/span*(18.3-2.55)
        yaw, pitch, roll = angles
        if t >= 15.15:
            yaw, pitch, roll = (180 if t >= 17.17 else 160 if t >= 16.16 else 91, max(0, -pitch), -roll)
            ascent = {17.88: 61.9, 17.17: 68, 16.68: 74.2, 16.16: 81}
            p = (p[0], ascent.get(t, p[1]), p[2])
        elif t <= 5.30:
            yaw, pitch, roll = (yaw + 180 if t >= 4.50 else 100 if t >= 3.86 else 18 if t >= 3.50 else 0,
                                 -min(5, pitch), -roll)
            if t <= 3.50:
                pitch = 0
        else:
            yaw, pitch, roll = yaw + 180, -pitch, -roll
        path.append((round(time*FPS)/FPS, p, (yaw,pitch,roll)))
    path.extend([(18.49, (0,40.05,-20.5), (0,0,0)),
                 (18.71, (0,40.003,-20.5), (0,0,0)),
                 (18.75, STATION, (0,0,0)),
                 (18.79, STATION, (0,0,0)),
                 (21.42, STATION, (0,0,0)),
                 (21.75, (0,40.27,-20.56), (0,.15,0)),
                 (DURATION, (0,41.65,-21.08), (-1,1,0)),
                 (OUT_DURATION, (0,41.65,-21.08), (-1,1,0))])
    return path


def camera_keys(inbound):
    if inbound:
        return [
            (0,SILL,(0,1.95,-4.6),62),
            (.67,(0,2.33,3.95),(0,1.90,-4.7),61),
            (1.27,(0,2.31,2.60),(-.2,1.87,-4.85),60),
            (1.83,(-.61,2.14,1.27),(-.35,1.94,-4.62),58),
            (2.47,SEAT,(-.27,2.06,-4.42),56),
            (3.29,(-1.09,1.96,1.47),(-.10,2.13,-4.28),56),
            (4.0,(-1.10,1.92,1.47),(-.43,2.12,-4.45),59),
            (4.75,(-1.12,1.94,1.44),(-4.9,1.95,0.52),64),
            (5.65,(-1.15,1.97,1.46),(-9.0,2.25,-0.30),66),
            (7.0,(-1.18,1.94,1.42),(-9,1.35,0.19),67),
            (8.25,(-1.17,1.96,1.41),(-12,1.35,0.38),66),
            (9.33,(-1.19,1.98,1.39),(-14,1.73,0.40),62),
            (10.38,(-1.16,1.96,1.42),(-14,1.35,0.72),58),
            (11.64,(-1.14,1.95,1.44),(-12,1.35,0.35),56),
            (12.42,(-1.07,2.00,1.40),(-8,1.35,0.31),57),
            (13.1,(-.38,2.17,2.68),(-.41,2.15,-4.62),58),
            (13.62,(0,2.34,1.64),(.11,2.43,-7.31),60),
            (14.29,(.04,2.38,-1.35),(.37,2.36,-9.54),60),
            (15.2,(.24,2.43,-3.60),(.89,2.62,-22),63),
            (16.2,(.25,2.45,-3.83),(.90,2.15,-21),66),
            (17.15,(.38,2.62,-4.42),(3.73,-1.36,-12.74),66),
            (17.76,(.20,2.42,-3.76),(.65,1.16,-17),61),
            (18.12,(.15,2.39,-2.73),(2.45,2.16,-.5),63),
            (18.63,(.02,2.35,-1.3),(.18,2.12,8.30),64),
            (19.30,(0,2.37,3.68),(.04,2.14,13.72),62),
            (19.96,SILL,(0,1.70,19.0),62),
            (20.51,FOOT,(0,1.91,24.4),62),
            (21.30,(0,1.65,13.55),(0,2.88,32.0),61),
            (DURATION,(0,1.65,19.30),(0,1.65 + 20*math.tan(.08),39.30),56)
        ]
    return [
        (0,FOOT,(0,2.05,-4.4),62),
        (.57,SILL,(0,2.05,-4.4),61),
        (1.23,(0,2.35,3.48),(-.18,1.95,-4.7),60),
        (1.75,(-.49,2.17,2.68),(-.25,2.08,-5),59),
        (2.27,SEAT,(-.12,2.04,-4.58),58),
        (3.28,(-1.10,1.93,1.45),(-.24,2.03,-4.51),59),
        (4.5,(-1.11,1.95,1.44),(-8,1.52,0.30),63),
        (5.35,(-1.18,1.94,1.42),(-10,1.35,0.45),64),
        (6.7,(-1.12,1.97,1.53),(-12,1.67,1.20),61),
        (8.1,(-1.18,1.96,1.49),(-12,1.35,0.73),58),
        (9.6,(-1.16,1.96,1.42),(-14,1.35,0.35),56),
        (10.7,(-1.14,1.95,1.45),(-12,1.35,0.49),57),
        (12.32,(-1.16,1.96,1.47),(-8,1.60,1.21),62),
        (14.3,(-1.13,1.99,1.46),(-9,1.35,0.81),63),
        (15.5,(-1.10,1.94,1.49),(-4,1.35,2.50),61),
        (16.33,(-.43,2.11,1.40),(-.05,2.08,8.5),60),
        (17.1,(-.14,2.28,3.25),(0,1.93,8.7),59),
        (18.47,(0,2.37,4.22),(0,1.91,11.7),61),
        (19.65,SILL,(0,1.9,14.3),62),
        (20.18,FOOT,(0,1.85,18.2),62),
        (20.70,(-12,3.5,8),(0,2,0),60),
        (21.42,(-14,5,-18.5),(0,2,0),60),
    ]


def events(inbound):
    def cue(t, event_type, **fields):
        return {"t": t, "type": event_type, **fields}

    lift, land = (3.25,18.54) if inbound else (2.65,18.3)
    close, open_at = (1.86,18.59) if inbound else (1.1,18.37)
    beats = [
        cue(close,"ramp",value="close"), cue(close,"sfx",name="ramp-close"),
        cue(lift-.9,"pilot",clip="TurnToCabin"),
        cue(lift,"shake",amp=.66,dur=.56), cue(lift,"sfx",name="shuttle-takeoff"),
        cue(lift,"sfx",name="scene:flight"),
        cue(lift+.48,"caption",speaker="PILOT // W.LI-01",en="Hold tight, we'll be there soon.",
            zh="坐稳了，我们马上就到。",kind="comms",hold=3.5),
        cue(lift+.8,"wings",value="deploy"), cue(lift+1.0,"gear",value="up"), cue(lift+1.15,"pilot",clip="TurnBack"),
        cue(lift+2.25,"pilot",clip="ThrottlePush"),
        cue(8.45 if inbound else 7.1,"light",cabin=.25),
        cue(13.1 if inbound else 12.1,"light",cabin=.78),
        cue(land-2.875,"wings",value="fold"), cue(land-2.07,"gear",value="down"),
        cue(land-.10,"shake",amp=.78,dur=.52), cue(land,"sfx",name="shuttle-land"),
        cue(land+.01,"sfx",name="scene:lab" if inbound else "scene:station"),
        cue(open_at,"ramp",value="open"), cue(open_at,"sfx",name="ramp-open"),
    ]
    if not inbound:
        beats.extend((cue(20.21,"ramp",value="close"), cue(20.21,"sfx",name="ramp-close"),
                      cue(21.45,"sfx",name="shuttle-takeoff"), cue(21.0,"wings",value="deploy")))
    return sorted(beats, key=lambda beat: beat["t"])


def import_model(name):
    import_static_glb(ROOT / "public" / "models" / (name.lower() + ".glb"))
    return bpy.data.objects[name]


def mark(scene, name, t):
    scene.timeline_markers.new(name, frame=round(t*FPS)+1)


def key_path(path, rows):
    path.rotation_mode = "QUATERNION"
    previous = None
    for t, pos, angles in rows:
        frame = round(t*FPS) + 1
        path.location = from_three(pos)
        q = TO_THREE.inverted() @ pose_quat(angles) @ TO_THREE
        if previous is not None and q.dot(previous) < 0:
            q.negate()
        path.rotation_quaternion = previous = q
        path.keyframe_insert("location", frame=frame)
        path.keyframe_insert("rotation_quaternion", frame=frame)
    interp(path.animation_data.action)
    for curve in path.animation_data.action.fcurves:
        if curve.data_path == "rotation_quaternion":
            for keyframe in curve.keyframe_points:
                keyframe.interpolation = "LINEAR"


def key_camera(eye, look, rows, original_seat):
    eye.data.sensor_fit, eye.data.sensor_height = "VERTICAL", 24
    for t, off, target, fov in rows:
        frame = round(t*FPS) + 1
        eye.location = from_three(off) - original_seat
        look.location = from_three(target)
        eye.data.lens = eye.data.sensor_height / (2*math.tan(math.radians(fov)/2))
        eye.keyframe_insert("location", frame=frame)
        look.keyframe_insert("location", frame=frame)
        eye.data.keyframe_insert("lens", frame=frame)
    for item in (eye, look, eye.data):
        interp(item.animation_data.action)


def sample_frames(scene, path, eye, look, beats):
    frames = set(range(1, scene.frame_end+1, 6)) | {scene.frame_end}
    for obj in (path, eye, look, eye.data):
        if obj.animation_data and obj.animation_data.action:
            frames.update(round(p.co.x) for c in obj.animation_data.action.fcurves for p in c.keyframe_points)
    for beat in beats:
        if beat.get("name") in ("shuttle-land", "shuttle-takeoff"):
            frame = round(beat["t"]*scene.render.fps)+1
            frames.update(range(max(1,frame-7), min(scene.frame_end,frame+7)+1))
    return sorted(frames)


def at_seat(off):
    return (Vector(off)-Vector(SEAT)).length < .14 and 1.6 < off[1] < 2.06


def smoothstep(value):
    u = max(0,min(1,value))
    return u*u*(3-2*u)


def key_touchdown_eye(scene, path, eye, look, beats, inbound):
    # The seated approach is 0.50 m below the standing eye. Stand by the time the ramp opens.
    stand = 17.51 if inbound else 17.26
    approach = stand-2.65
    frames = sample_frames(scene,path,eye,look,beats)
    samples = []
    for frame in frames:
        t = round((frame-1)/scene.render.fps,5)
        drop = -.50*smoothstep((t-approach)/1.20)*(1-smoothstep((t-stand)/1.10))
        if not drop:
            samples.append((frame,0,0))
            continue
        scene.frame_set(frame)
        shuttle_local = path.matrix_world.inverted()
        off = shuttle_local @ eye.matrix_world.translation
        if at_seat(to_three(off)):
            samples.append((frame,0,0))
            continue
        target = shuttle_local @ look.matrix_world.translation
        eye_z,look_z = (round(round(z,4)+drop,4)-z for z in (off.z,target.z))
        samples.append((frame,eye_z,look_z))

    active = [i for i,(_,a,b) in enumerate(samples) if a or b]
    assert active, "Touchdown eye-height curve has no samples"
    window = samples[max(0,active[0]-1):active[-1]+2]
    for axis,obj in enumerate((eye,look),1):
        # Delta Location layers the stand-up over the editable position and gaze tracks.
        curve = obj.animation_data.action.fcurves.new("delta_location",index=2,action_group="Touchdown eye height")
        for row in window:
            point = curve.keyframe_points.insert(row[0],row[axis],options={"FAST"})
            point.interpolation = "BEZIER"
            point.handle_left_type = point.handle_right_type = "AUTO_CLAMPED"
        curve.update()
    mark(scene,"Stand from seat",stand)


def preview_environment(layout):
    scene = bpy.context.scene
    backdrop = coll("Skyline · opening-space reference")
    scene.world = bpy.data.worlds.new("Night above Skyline Station")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.075,.097,.2,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .32
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1024, 576
    vertices, faces = [], []
    for x0,y0,z0,x1,y1,z1 in layout["buildings"]:
        b = len(vertices)
        vertices.extend((x,-z,y) for y in (y0,y1)
                        for x,z in ((x0,z0),(x1,z0),(x1,z1),(x0,z1)))
        faces.extend(tuple(b+i for i in face) for face in
                     ((0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)))
    mesh = bpy.data.meshes.new("Seeded SkylineCity boxes")
    mesh.from_pydata(vertices,[],faces)
    towers = bpy.data.objects.new("SkylineCity building, trim and antenna bounds",mesh)
    backdrop.objects.link(towers)
    mesh.materials.append(mat("skyline_structure",(.047,.060,.092),rough=.68))
    mesh.materials.append(mat("skyline_marker",(.07,.35,.60),emit=(.11,.48,.90),strength=.65))
    for polygon in mesh.polygons:
        polygon.material_index = int(polygon.index >= 6*layout["bodies"])

    for anchor, energy, color in (("Light_Cabin",80,(1,.76,.56)),("Light_Cockpit",38,(.53,.76,1)),
                                   ("Light_Ramp",45,(1,.58,.27)),("Light_Landing",85,(.77,.85,1))):
        light = bpy.data.lights.new(anchor + " practical","POINT")
        light.energy, light.color, light.shadow_soft_size = energy,color,.45
        obj = bpy.data.objects.new(light.name,light)
        scene.collection.objects.link(obj)
        obj.parent = bpy.data.objects[anchor]

    cloud = bpy.data.materials.new("Cloud deck reference")
    cloud.use_nodes = True
    nodes, links = cloud.node_tree.nodes, cloud.node_tree.links
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 7
    noise.inputs["Detail"].default_value = 3
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = .38
    ramp.color_ramp.elements[1].position = .65
    mix = nodes.new("ShaderNodeMixShader")
    light = nodes.new("ShaderNodeEmission")
    light.inputs[0].default_value = (.09,.082,.18,1)
    light.inputs[1].default_value = .85
    links.new(noise.outputs["Fac"],ramp.inputs[0])
    links.new(ramp.outputs[0],mix.inputs[0])
    links.new(nodes.new("ShaderNodeBsdfTransparent").outputs[0],mix.inputs[1])
    links.new(light.outputs[0],mix.inputs[2])
    links.new(mix.outputs[0],nodes["Material Output"].inputs[0])
    for altitude in (107,115):
        name = f"Cloud crest {altitude} m"
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(-1000,-800,altitude),(1000,-800,altitude),
                          (1000,1400,altitude),(-1000,1400,altitude)],[],[(0,1,2,3)])
        mesh.materials.append(cloud)
        plane = bpy.data.objects.new(name,mesh)
        backdrop.objects.link(plane)
        plane.display_type = "WIRE"


def author(scene_name):
    inbound = scene_name == "flight_in"
    reset()
    scene = bpy.context.scene
    scene.name, scene.frame_start, scene.frame_end = scene_name, 1, (DURATION if inbound else OUT_DURATION)*FPS+1
    scene["events_json"] = json.dumps(events(inbound), ensure_ascii=False)
    scene["flight_space"] = "opening"
    shuttle_takes = import_takes(ROOT / "public/models/shuttle.glb")
    shuttle = bpy.data.objects["Shuttle"]
    pilot_takes = import_takes(ROOT / "public/models/pilot.glb")
    pilot = bpy.data.objects["Pilot"]
    pilot.parent = bpy.data.objects["PilotSeat"]
    pilot.location = (0,0,0)
    bpy.context.view_layer.update()
    station = import_model("Station")
    station.location = from_three((0,40,0))
    pad = import_model("LabPad")
    pad.location = from_three(LAB)
    pad.rotation_euler.z = math.pi
    path = empty("CIN_ShuttlePath", display="ARROWS", size=2)
    shuttle.parent = path
    shuttle.location = (0,0,0)
    shuttle.rotation_mode = "QUATERNION"
    shuttle.rotation_quaternion = (1,0,0,0)
    shuttle.scale = (1,1,1)
    seat = bpy.data.objects["CamSeat"]
    support = bpy.data.cameras.new("Passenger POV")
    eye = bpy.data.objects.new("CIN_Camera", support)
    scene.collection.objects.link(eye)
    eye.parent = seat
    eye.data.clip_start = .035
    scene.camera = eye
    look = empty("CIN_LookAt", parent=path, display="SPHERE", size=.35)
    bpy.context.view_layer.update()
    original_seat = path.matrix_world.inverted() @ seat.matrix_world.translation
    key_path(path, INBOUND if inbound else returning())
    rows = camera_keys(inbound)
    if not inbound:
        for t, pos, angles in returning()[-3:]:
            inverse = pose_quat(angles).inverted()
            off = inverse @ (STATION_EYE - Vector(pos))
            target = inverse @ (Vector((0,43,-21)) - Vector(pos))
            if t > rows[-1][0]:
                rows.append((t, off, target, 60))
    # Anticipate the exterior roll from the passenger's shoulder before the main bank.
    rows = [(t-.25 if 4.1 <= t <= 15.5 else t, off, target, fov) for t,off,target,fov in rows]
    # A short throttle breath, then hold the cinematic's wider window view.
    throttle = (3.25 if inbound else 2.65) + 2.25
    rows = [(t,off,target,max(fov, 56+10*max(0,1-abs(t-throttle-.18)/1.1)))
            for t,off,target,fov in rows]
    key_camera(eye, look, rows, original_seat)
    key_touchdown_eye(scene,path,eye,look,events(inbound),inbound)
    track = eye.constraints.new("TRACK_TO")
    track.target, track.track_axis, track.up_axis = look, "TRACK_NEGATIVE_Z", "UP_Y"
    track.use_target_z = True

    for index, cue in enumerate(events(inbound)):
        name = cue.get("name") or cue.get("clip") or " ".join(filter(None,(cue["type"], cue.get("value"))))
        mark(scene, f"{index+1:02d} {name}", cue["t"])
    for name, time in (("Cabin / arrival",0), ("Cloud tops",9.42 if inbound else 8.0), ("Threshold",17.1)):
        mark(scene, name, time)

    turn = next(cue["t"] for cue in events(inbound) if cue.get("clip") == "TurnToCabin")
    schedule_take(pilot_takes,"Idle",1,round(turn*FPS),hold=False)
    takes = {
        ("wings","deploy"): ("WingsDeploy",None), ("wings","fold"): ("WingsFold",None),
        ("ramp","open"): ("RampOpen",31), ("ramp","close"): ("RampClose",31),
        ("gear","down"): ("GearDown",FPS), ("gear","up"): ("GearUp",FPS),
    }
    for cue in events(inbound):
        f = round(cue["t"]*FPS)+1
        item = takes.get((cue["type"],cue.get("value")))
        if item:
            schedule_take(shuttle_takes,item[0],f,item[1])
        elif cue["type"] == "pilot":
            schedule_take(pilot_takes,cue["clip"],f)

    bpy.context.scene.frame_set(1)
    bpy.ops.object.select_all(action="DESELECT")
    path.select_set(True)
    bpy.context.view_layer.objects.active = path
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_perspective = "CAMERA"
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / (scene_name + ".blend")), compress=True)


def export():
    scene = bpy.context.scene
    name = scene.name
    path, eye, look = (bpy.data.objects[n] for n in ("CIN_ShuttlePath", "CIN_Camera", "CIN_LookAt"))
    duration = (scene.frame_end-1) / scene.render.fps
    beat_list = json.loads(scene["events_json"])
    for index, beat in enumerate(beat_list):
        marker = next((m for m in scene.timeline_markers if m.name.startswith(f"{index+1:02d} ")), None)
        if marker is not None:
            beat["t"] = round((marker.frame-1) / scene.render.fps, 5)
    keyframes = []
    for f in sample_frames(scene,path,eye,look,beat_list):
        scene.frame_set(f)
        ship_local = path.matrix_world.inverted()
        q = TO_THREE @ path.matrix_world.to_quaternion() @ TO_THREE.inverted()
        fov = math.degrees(2*math.atan(eye.data.sensor_height / (2*eye.data.lens)))
        off = to_three(ship_local @ eye.matrix_world.translation)
        target = to_three(ship_local @ look.matrix_world.translation)
        offset = off
        if f == 1:
            offset = "CamRampTop" if name == "flight_in" else "CamRampBottom"
        elif at_seat(off):
            offset = {"anchor": "CamSeat", "add": [round(a-b,6) for a,b in zip(off,SEAT)]}
        keyframes.append({"t":round((f-1)/scene.render.fps,5),
            "shuttle":{"pos":to_three(path.matrix_world.translation),"quat":[round(v,8) for v in (q.x,q.y,q.z,q.w)]},
            "camera":{"offset":offset,"look":target,"fov":round(fov,3)}})
    end = {"pad": list(LAB if name == "flight_in" else STATION)}
    if name == "flight_in":
        end.update(spawn=ROOFTOP, look=ROOFTOP_LOOK)
    data = {"version":1,"name":name,"duration":duration,"space":scene["flight_space"],
            "keyframes":keyframes,"events":sorted(beat_list,key=lambda beat:beat["t"]),"end":end}
    assert keyframes[0]["shuttle"]["pos"] == list(STATION if name == "flight_in" else LAB)
    assert keyframes[-1]["t"] == duration and all(0 <= b["t"] <= duration for b in beat_list)
    destination = HERE / (name + ".json")

    def compact(value):
        return json.dumps(value,ensure_ascii=False,separators=(",",":"))

    encoded = json.dumps({**data,"keyframes":"__KEYS__","events":"__EVENTS__","end":"__END__"},
                         ensure_ascii=False,indent=2)
    for tag, records in (("__KEYS__",keyframes),("__EVENTS__",data["events"])):
        encoded = encoded.replace(compact(tag),"[\n    "+",\n    ".join(map(compact,records))+"\n  ]")
    destination.write_text(encoded.replace('"__END__"',compact(end))+"\n")


if __name__ == "__main__":
    if "--" in sys.argv and sys.argv[sys.argv.index("--")+1:] == ["--build"]:
        names = ("flight_in", "flight_out")
        for name in names:
            author(name)
            export()
        layout = json.loads(subprocess.check_output(
            ["node",str(HERE / "verify_flights.mjs"),"--layout"],cwd=ROOT))
        for name in names:
            source = HERE / (name + ".blend")
            bpy.ops.wm.open_mainfile(filepath=str(source))
            COLLS.clear()
            MATS.clear()
            preview_environment(layout)
            bpy.ops.wm.save_as_mainfile(filepath=str(source),compress=True)
    else:
        export()
