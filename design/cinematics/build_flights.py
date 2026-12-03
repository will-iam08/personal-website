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
DURATION = 52
OUT_DURATION = 54
FLIGHT_DELAY = 10.25
STATION = (0, 40, -20.5)
LAB = (62, 60, -271.3)
SEAT = (.62, 1.92, -3.55)
SILL = (0, 2.37, 5.70)
FOOT = (0, 1.68, 8.50)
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
    (22, LAB, (-180,0,0))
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
        _, pitch, roll = angles
        if t >= 15.15:
            pitch, roll = max(0, -pitch), -roll
            ascent = {17.88: 61.9, 17.17: 68, 16.68: 74.2, 16.16: 81}
            p = (p[0], ascent.get(t, p[1]), p[2])
        elif t <= 8.29:
            pitch, roll = -min(5, pitch), -roll
            if t <= 3.50:
                pitch = 0
        else:
            pitch, roll = -pitch, -roll
        path.append((round(time*FPS)/FPS, p, (0,pitch,roll)))
    path.extend([(18.49, (0,40.05,-20.5), (0,0,0)),
                 (18.71, (0,40.003,-20.5), (0,0,0)),
                 (18.75, STATION, (0,0,0)),
                 (18.79, STATION, (0,0,0)),
                 (22, STATION, (0,0,0))])
    return path


def camera_keys(inbound):
    # Root-relative eyes, behind the backrest and through the central doorway.
    boarding = [(0,SILL,0),(1.7,(0,2.37,3.7),0), (4,(0,2.37,1),0),
                (6.8,(0,2.37,-2.3),0),(7.45,(.62,2.37,-2.65),0),
                (8.3,(.62,2.37,-3.55),0),(8.8,SEAT,0)]
    if not inbound:
        boarding = [(0,FOOT,0),(1.9,(0,2.457,6.03),0)] + [
            (t+2.2,p,yaw) for t,p,yaw in boarding]
    rows = boarding + [(11.3,SEAT,0),(29.25,SEAT,0),
            (30.05,(.62,2.37,-3.55),0),
            (30.85,(.62,2.37,-2.65),-55),
            (31.65,(0,2.37,-2.3),-140),
            (32.3,(0,2.37,-1.65),-180),
            (34.35,(0,2.37,1),-180),
            (38,(0,2.37,5.7),-180),
            (38.35,(0,2.457,6.03),-180),
            (40.5,(0,1.833,8.46),-180),
            (40.8,FOOT,-180),(41.1,(0,1.65,8.8),-180)]
    if inbound:
        rows.append((DURATION,(0,1.65,19.3),-180))
    else:
        rows.extend([(42.5,(0,1.65,10.5),-180),(43.25,(0,1.65,10.5),-270),
                     (44,(0,1.65,10.5),-360)])
    rows = [(t+2 if 29.25 <= t < 50 else t,off,yaw) for t,off,yaw in rows]
    result = []
    for t, off, yaw in rows:
        seated = tuple(off) == SEAT
        if seated:
            yaw = 12
        direction = pose_quat((yaw,0,0)) @ Vector((0,0,-20))
        pitch = .22 if seated else .12 if t <= 31.25 else 0
        direction.y = 20*math.tan(.08) if t == DURATION else 20*math.tan(pitch)
        result.append((t,off,Vector(off)+direction,60))
    return result


def flight_path(inbound):
    rows = INBOUND if inbound else returning()
    rows = [(0,rows[0][1],rows[0][2])] + [(t+FLIGHT_DELAY,p,a) for t,p,a in rows[1:]]
    if inbound:
        rows.append((DURATION,LAB,(-180,0,0)))
    else:
        rows.extend([(47,STATION,(0,0,0)),(49,(0,44,-23),(0,3,0)),
                     (52,(-1,54,-36),(0,5,0)),
                     (OUT_DURATION,(-3,65,-52),(0,5,0))])
    return [(t,p,(yaw_at(t,inbound),a[1],a[2])) for t,p,a in rows]


def smoother(value):
    u = max(0,min(1,value))
    return u*u*u*(10-15*u+6*u*u)


def yaw_at(t, inbound):
    t -= FLIGHT_DELAY
    if inbound:
        if t >= 8.29:
            return -4-176*smoother((t-8.29)/(16.68-8.29))
        stops = [(r[0],0 if r[0] <= 4.5 else r[2][0]) for r in INBOUND if r[0] <= 8.29]
    else:
        reverse_time = lambda old: 2.55+(18.54-old)/(18.54-3.12)*(18.3-2.55)
        first, middle, last = map(reverse_time,(16.68,11.29,4.50))
        if t < middle:
            return 180-20*smoother((t-first)/(middle-first))
        return 160*(1-smoother((t-middle)/(last-middle)))
    for (a,va),(b,vb) in zip(stops,stops[1:]):
        if t <= b:
            return va+(vb-va)*smoother((t-a)/(b-a))
    return stops[-1][1]


def events(inbound):
    def cue(t, event_type, **fields):
        return {"t": t, "type": event_type, **fields}

    lift, land = (3.25,18.54) if inbound else (2.65,18.3)
    close, open_at = 11.3, (29.05 if inbound else 28.8)
    lift, land = lift+FLIGHT_DELAY, land+FLIGHT_DELAY
    lift = max(lift,12.7)
    beats = [
        cue(close,"ramp",value="close"), cue(close,"sfx",name="ramp-close"),
        cue(lift-.9,"pilot",clip="TurnToCabin"),
        cue(lift,"shake",amp=.66,dur=.56), cue(lift,"sfx",name="shuttle-takeoff"),
        cue(lift,"sfx",name="scene:flight"),
        cue(lift+.48,"caption",speaker="PILOT // W.LI-01",en="Hold tight, we'll be there soon.",
            zh="坐稳了，我们马上就到。",kind="comms",hold=3.5),
        cue(lift+.8,"wings",value="deploy"), cue(lift+1.0,"gear",value="up"), cue(lift+1.15,"pilot",clip="TurnBack"),
        cue(lift+2.25,"pilot",clip="ThrottlePush"),
        cue(17.2 if inbound else 15.85,"light",cabin=.25),
        cue(21.85 if inbound else 20.85,"light",cabin=.78),
        cue(land-2.875,"wings",value="fold"), cue(land-2.07,"gear",value="down"),
        cue(land-.10,"shake",amp=.78,dur=.52), cue(land,"sfx",name="shuttle-land"),
        cue(land+.01,"sfx",name="scene:lab" if inbound else "scene:station"),
        cue(open_at,"ramp",value="open"), cue(open_at,"sfx",name="ramp-open"),
    ]
    if not inbound:
        beats.extend([cue(45,"ramp",value="close"),cue(45,"sfx",name="ramp-close"),
                      cue(47,"sfx",name="shuttle-takeoff"),cue(48,"wings",value="deploy"),
                      cue(48,"gear",value="up")])
    return sorted(beats, key=lambda beat: beat["t"])


def import_model(name):
    import_static_glb(ROOT / "public" / "models" / (name.lower() + ".glb"))
    return bpy.data.objects[name]


def mark(scene, name, t):
    scene.timeline_markers.new(name, frame=round(t*FPS)+1)


def key_path(path, rows, inbound):
    path.rotation_mode = "QUATERNION"
    previous = None
    for t, pos, angles in rows:
        frame = round(t*FPS) + 1
        path.location = from_three(pos)
        path.keyframe_insert("location", frame=frame)
    interp(path.animation_data.action)
    # Bake a C2-continuous scalar yaw at the scene frame rate. This avoids
    # quaternion sign flips and the late 180-degree dock spin in old data.
    for frame in range(1,bpy.context.scene.frame_end+1):
        t = (frame-1)/FPS
        i = next((i for i in range(len(rows)-1) if t <= rows[i+1][0]),len(rows)-2)
        a,b = rows[i],rows[i+1]
        u = smoother((t-a[0])/(b[0]-a[0]))
        pitch,roll = [a[2][axis]+(b[2][axis]-a[2][axis])*u for axis in (1,2)]
        q = TO_THREE.inverted() @ pose_quat((yaw_at(t,inbound),pitch,roll)) @ TO_THREE
        if previous is not None and q.dot(previous) < 0:
            q.negate()
        path.rotation_quaternion = previous = q
        path.keyframe_insert("rotation_quaternion", frame=frame)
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
    # Keep deck travel speed predictable; dense JSON samples and the runtime
    # Hermite sampler round these continuous corners without overshooting walls.
    for curve in eye.animation_data.action.fcurves:
        for point in curve.keyframe_points:
            point.interpolation = "LINEAR"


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


def key_departure_camera(scene,path,eye,look):
    # Editable Blender preview follows the same fixed deck camera as JSON.
    for frame in range(46*FPS+1,scene.frame_end+1):
        scene.frame_set(frame)
        t = (frame-1)/FPS
        eye_world = Vector((0,41.65,-10))
        ship_world = Vector(to_three(path.matrix_world.translation))+Vector((0,1.65,0))
        target_world = (eye_world+Vector((0,0,-20))).lerp(ship_world,smoother(t-46))
        eye.location = eye.parent.matrix_world.inverted() @ from_three(eye_world)
        look.location = path.matrix_world.inverted() @ from_three(target_world)
        eye.keyframe_insert('location',frame=frame)
        look.keyframe_insert('location',frame=frame)
    for obj in (eye,look):
        for curve in obj.animation_data.action.fcurves:
            for key in curve.keyframe_points:
                if key.co.x >= 46*FPS+1:
                    key.interpolation = 'LINEAR'


def at_seat(off):
    return (Vector(off)-Vector(SEAT)).length < .14 and 1.6 < off[1] < 2.06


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
    pad.rotation_mode = "XYZ"
    pad.rotation_euler.z = math.pi
    path = empty("CIN_ShuttlePath", display="ARROWS", size=2)
    shuttle.parent = path
    shuttle.location = (0,0,0)
    shuttle.rotation_mode = "QUATERNION"
    shuttle.rotation_quaternion = (1,0,0,0)
    shuttle.scale = (1,1,1)
    seat = bpy.data.objects["CamCopilot"]
    support = bpy.data.cameras.new("Passenger POV")
    eye = bpy.data.objects.new("CIN_Camera", support)
    scene.collection.objects.link(eye)
    eye.parent = seat
    eye.data.clip_start = .035
    scene.camera = eye
    look = empty("CIN_LookAt", parent=path, display="SPHERE", size=.35)
    bpy.context.view_layer.update()
    original_seat = path.matrix_world.inverted() @ seat.matrix_world.translation
    key_path(path, flight_path(inbound), inbound)
    rows = camera_keys(inbound)
    key_camera(eye, look, rows, original_seat)
    if not inbound:
        key_departure_camera(scene,path,eye,look)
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
        ("ramp","open"): ("RampOpen",1.3*FPS), ("ramp","close"): ("RampClose",1.3*FPS),
        ("gear","down"): ("GearDown",FPS), ("gear","up"): ("GearUp",FPS),
    }
    schedule_take(shuttle_takes,"RampOpen",-42,42)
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
            offset = {"anchor": "CamCopilot", "add": [round(a-b,6) for a,b in zip(off,SEAT)]}
        t = round((f-1)/scene.render.fps,5)
        camera = {"offset":offset,"look":target,"fov":round(fov,3)}
        if name == "flight_out" and t > 46:
            eye_world = Vector((0,41.65,-10))
            initial_look = eye_world+Vector((0,0,-20))
            ship_look = Vector(to_three(path.matrix_world.translation))+Vector((0,1.65,0))
            target_world = initial_look.lerp(ship_look,smoother(t-46))
            camera.update(space="world",offset=list(eye_world),look=list(target_world))
        keyframes.append({"t":t,
            "shuttle":{"pos":to_three(path.matrix_world.translation),"quat":[round(v,8) for v in (q.x,q.y,q.z,q.w)]},
            "camera":camera})
        if name == "flight_out" and t == 46:
            keyframes.append({**keyframes[-1],"t":46.00001,
                              "camera":{"space":"world","offset":[0,41.65,-10],
                                        "look":[0,41.65,-30],"fov":60}})
    end = {"pad": list(LAB if name == "flight_in" else STATION)}
    terminal = keyframes[-1]
    q = Quaternion((terminal["shuttle"]["quat"][3],*terminal["shuttle"]["quat"][:3]))
    p = Vector(terminal["shuttle"]["pos"])
    if terminal["camera"].get("space") == "world":
        end.update(spawn=terminal["camera"]["offset"],look=terminal["camera"]["look"])
    else:
        end.update(spawn=list(p + q @ Vector(terminal["camera"]["offset"])),
                   look=list(p + q @ Vector(terminal["camera"]["look"])))
    if name == "flight_in":
        assert (Vector(end['spawn'])-Vector(ROOFTOP)).length < .0001
        assert (Vector(end['look'])-Vector(ROOFTOP_LOOK)).length < .0001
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
