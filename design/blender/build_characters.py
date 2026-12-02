"""Build the editable Pilot and Researcher and their uncompressed glTF clips."""

import math
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bl_common import clip, coll, cube, cyl, empty, export_glb, finish, mat, mesh_obj, mute_clips, reset, sphere


def ball(name, at, size, material, parent, group):
    detail = max(size)
    return sphere(name, at, size, material, group, parent,
                  12 if detail > .06 else 8, 7 if detail > .06 else 5)


def segment(name, start, end, radii, material, parent, group, sides=12):
    a, b = Vector(start), Vector(end)
    axis = b - a
    return cyl(name, (a + b) * .5, radii[0], axis.length, material, group, parent, sides,
               axis.to_track_quat("Z", "Y").to_euler(), radii[1])


def profile(name, rows, material, parent, group, *, center=(0,0,0), axis=None, opening=False, sides=20):
    """Tailored elliptical cross sections. Open fronts keep a continuous draped coat."""
    bm = bmesh.new()
    basis = axis.to_track_quat("Z","Y") if axis is not None else None
    rings = []
    for z,width,depth,offset,gap in rows:
        row = []
        for j in range(sides+int(opening)):
            angle = math.pi/2+gap+(math.tau-2*gap)*j/sides
            fold = 1+(.042*math.sin(7*angle+z*28)+.017*math.sin(11*angle-z*13)) if opening else 1
            point = Vector((width*math.cos(angle)*fold,offset+depth*math.sin(angle)*fold,z))
            row.append(bm.verts.new(basis @ point if basis else point))
        rings.append(row)
    if not opening:
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1][::-1])
    for a,b in zip(rings,rings[1:]):
        for j in range(sides):
            k = (j+1)%len(a)
            bm.faces.new((a[j],a[k],b[k],b[j]))
    if not opening:
        bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    return finish(mesh_obj(name,bm,center),material,group,parent)


def limb(name, start, end, slices, material, parent, group):
    axis = Vector(end)-Vector(start)
    rows = [(f*axis.length,x,y,0,0) for f,x,y in slices]
    return profile(name,rows,material,parent,group,center=start,axis=axis,sides=14)


def outfit(is_pilot):
    return {
        "shell": mat("uniform_shell", (.055, .098, .125) if is_pilot else (.73, .79, .79), rough=.78),
        "trim": mat("uniform_trim", (.12, .18, .19) if is_pilot else (.36, .48, .47), rough=.76),
        "trousers": mat("uniform_trousers", (.035, .05, .065) if is_pilot else (.085, .11, .13), rough=.86),
        "shirt": mat("uniform_undershirt", (.018, .028, .034), rough=.86),
        "patch": mat("uniform_insignia", (.87, .29, .055) if is_pilot else (.035, .49, .45), rough=.62),
        "boot": mat("boot_leather", (.038, .044, .047), rough=.7),
        "skin": mat("skin", (.43, .255, .17) if is_pilot else (.34, .19, .125), rough=.62),
        "skin_shade": mat("skin_shade", (.22, .102, .062), rough=.68),
        "hair": mat("hair", (.039, .028, .023), rough=.86),
        "white": mat("eye_sclera", (.77, .76, .69), rough=.53),
        "iris": mat("eye_iris", (.052, .038, .032), rough=.45),
        "metal": mat("hardware", (.17, .25, .26), metal=.55, rough=.4),
        "led": mat("indicator", (.025, .38, .41), emit=(.05, .8, .7), strength=1.2),
    }


def face(head, base, m, group, is_pilot):
    def at(x, y, z):
        return Vector(base) + Vector((x, y, z))

    profile("Contoured face",[(.007,.044,.051,.006,0),(.022,.062,.059,.029,0),
        (.061,.077,.074,.026,0),(.102,.087,.083,.016,0),(.132,.088,.084,.006,0),
        (.165,.091,.080,.005,0),(.200,.061,.059,.007,0),(.224,.021,.023,.006,0)],
        m["skin"],head,group,center=base)
    profile("Nasal ridge",[(.065,.014,.008,.105,0),(.079,.020,.021,.108,0),
        (.096,.015,.018,.108,0),(.122,.012,.015,.093,0),(.137,.012,.010,.085,0)],
        m["skin"],head,group,center=base,sides=12)
    jaw = empty("JawMotion", at(0, .07, .056), head, group, size=.02)
    ball("Lips", at(0, .104, .045), (.026, .006, .0038), m["skin_shade"], jaw, group)
    ball("LowerLip", at(0, .106, .039), (.023, .007, .0037), m["skin"], jaw, group)
    bm = bmesh.new()
    crown = bm.verts.new((0, .006, .242))
    rows = []
    for j in range(1, 7):
        row = []
        for i in range(24):
            a = 2*math.pi*i/24
            front = max(0, math.sin(a))
            hem = 1.82 - .91 * front + .14 * math.cos(2*a) * front
            polar = j / 6 * hem
            row.append(bm.verts.new((.111*math.sin(polar)*math.cos(a),
                                    .006+.111*math.sin(polar)*math.sin(a),
                                    .104+.138*math.cos(polar))))
        rows.append(row)
    for i in range(24):
        k = (i+1) % 24
        bm.faces.new((crown, rows[0][i], rows[0][k]))
        for a, b in zip(rows, rows[1:]):
            bm.faces.new((a[i], b[i], b[k], a[k]))
    finish(mesh_obj("Hair", bm, base), m["hair"], group, head)
    for s in (-1, 1):
        ball(f"Ear{s}", at(.089*s, .006, .098), (.014, .018, .026), m["skin"], head, group)
        ball(f"Eye{s}", at(.039*s, .086, .118), (.022, .007, .0075), m["white"], head, group)
        ball(f"Iris{s}", at(.039*s, .092, .118), (.007, .004, .007), m["iris"], head, group)
        ball(f"Brow{s}", at(.04*s, .091, .139), (.025, .005, .004), m["hair"], head, group)
        if is_pilot:
            segment(f"Headset{s}", at(.101*s, -.01, .098), at(.113*s, -.01, .098),
                    (.032, .027), m["trim"], head, group)
        else:
            for edge, (a, b) in enumerate((
                ((.011*s,.116,.131),(.069*s,.099,.133)),
                ((.069*s,.099,.133),(.071*s,.104,.108)),
                ((.071*s,.104,.108),(.016*s,.118,.106)),
                ((.016*s,.118,.106),(.011*s,.116,.131)),
                ((.069*s,.099,.132),(.098*s,.008,.131)),
            )):
                segment(f"OpticalFrame{s}_{edge}", at(*a), at(*b), (.0031,.0031), m["metal"], head, group, 6)
    if is_pilot:
        segment("Boom", at(.109, -.006, .084), at(.042, .122, .061), (.004,.004), m["metal"], head, group, 6)
        ball("Microphone", at(.038, .121, .062), (.015,.008,.009), m["trim"], head, group)
    else:
        segment("LensBridge", at(-.014,.116,.129), at(.014,.116,.129), (.003,.003), m["metal"], head, group, 6)
    return jaw


def body(root, hip, m, group, is_pilot):
    x, y, z = hip
    torso = empty("Torso", hip, root, group, size=.1)
    ball("Pelvis", (x,y,z+.01), (.162,.104,.101), m["trousers"], root, group)
    profile("Flight suit" if is_pilot else "Tapered shirt",[
        (.012,.131,.088,-.008,0),(.088,.144,.084,-.008,0),(.166,.142,.082,0,0),
        (.257,.166,.091,0,0),(.334,.184,.091,0,0),(.380,.192,.084,-.002,0),
        (.414,.164,.078,-.003,0),(.449,.114,.065,0,0),(.470,.072,.059,0,0)],
        m["shell" if is_pilot else "shirt"],torso,group,center=hip)
    if not is_pilot:
        profile("Field coat · one-piece drape",[
            (-.230,.222,.158,-.007,.57),(-.199,.223,.155,-.007,.49),
            (-.120,.228,.168,.002,.31),(-.02,.204,.153,.010,.18),(.12,.169,.106,0,.13),
            (.244,.179,.106,0,.10),(.344,.203,.104,0,.20),(.397,.208,.095,0,.30),
            (.431,.155,.084,0,.43),(.464,.087,.067,0,.60)],
            m["shell"],torso,group,center=hip,opening=True,sides=32)
    profile("Standing collar",[(.432,.087,.071,0,0),(.452,.091,.070,0,0),
            (.475,.067,.059,0,0)],m["trim"],torso,group,center=hip,sides=16)
    segment("Neck", (x,y,z+.408), (x,y,z+.528), (.051,.046), m["skin"], torso, group, 12)
    panel_y = y + .105
    for s in (-1, 1):
        if is_pilot:
            cube(f"CollarFacing{s}", (x+s*.056,panel_y,z+.357),(.023,.008,.072),m["trim"],group,torso,
                 .008,1,(0,.35*s,0))
        cube(f"Pocket{s}", (x+s*.106,panel_y-.012,z+.244), (.036,.013,.031), m["trim"], group, torso, .006, 1)
    cube("FrontClosure", (x,panel_y,z+.204), (.006,.004,.143), m["shirt"], group, torso)
    cube("CrewPatch", (x-.11,panel_y+.002,z+.35), (.037,.006,.016), m["patch"], group, torso, .004, 1)
    cube("RFID", (x+.105,panel_y+.004,z+.31), (.022,.007,.03), m["metal"], group, torso, .003, 1)
    cube("RFID_Power", (x+.105,panel_y+.012,z+.319), (.012,.002,.004), m["led"], group, torso)
    head_at = (x, y, z+.527)
    head = empty("Head", head_at, torso, group, size=.06)
    jaw = face(head, head_at, m, group, is_pilot)
    return torso, head, jaw


def leg(label, hip, knee, ankle, parent, m, group):
    upper = empty("Leg" + label, hip, parent, group, size=.07)
    lower = empty("Knee" + label, knee, upper, group, size=.05)
    boot = empty("Ankle" + label, ankle, lower, group, size=.04)
    limb("Tailored thigh"+label,hip,knee,[(-.14,.079,.085),(.16,.095,.091),(.50,.081,.075),
         (.87,.066,.064),(1.01,.060,.058),(1.14,.053,.052)],m["trousers"],upper,group)
    limb("Tailored trouser leg"+label,knee,ankle,[(-.14,.049,.049),(-.015,.059,.054),
         (.25,.066,.057),(.57,.054,.051),(.94,.043,.044),(1.02,.039,.043)],m["trousers"],lower,group)
    x,y,z = ankle
    cube("Boot" + label, (x,y+.047,z-.022), (.066,.126,.052), m["boot"], group, boot, .033, 1)
    cube("BootSole" + label, (x,y+.05,z-.068), (.067,.13,.012), m["trim"], group, boot, .01, 1)
    return upper, lower, boot


def arm(label, shoulder, elbow, wrist, parent, m, group, is_pilot):
    upper = empty("Arm" + label, shoulder, parent, group, size=.055)
    lower = empty("Elbow" + label, elbow, upper, group, size=.042)
    hand = empty("Wrist" + label, wrist, lower, group, size=.027)
    limb("Shoulder sleeve"+label,shoulder,elbow,[(-.13,.055,.063),(.04,.073,.074),
         (.28,.066,.064),(.68,.051,.053),(1.07,.040,.043)],m["shell"],upper,group)
    limb("Forearm sleeve"+label,elbow,wrist,[(-.12,.038,.041),(.07,.046,.047),
         (.28,.049,.048),(.56,.039,.037),(.83,.032,.032),(1.01,.028,.028)],m["shell"],lower,group)
    axis = (Vector(wrist)-Vector(elbow)).normalized()
    cuff_start = Vector(wrist)-axis*.052
    cuff_end = Vector(wrist)+axis*.005
    limb("Seamed cuff"+label,cuff_start,cuff_end,[(0,.033,.032),(.38,.034,.031),(1,.029,.028)],
         m["trim"] if is_pilot else m["shell"],lower,group)
    direction = axis.to_track_quat("Z","Y")
    material = m["trim"] if is_pilot else m["skin"]
    at = Vector(wrist)
    limb("Palm"+label,at,at+axis*.071,[(0,.025,.017),(.32,.030,.019),(.74,.027,.016),(1,.023,.012)],
         material,hand,group)
    for j,length in enumerate((.041,.051,.046,.037)):
        x = (j-1.5)*.014
        curl = .025 if is_pilot else .014
        a,b,c = [at+direction @ Vector(p) for p in
                 ((x,0,.057),(x,-.006,.063+length*.55),(x*.92,-curl,.067+length))]
        segment("Proximal phalanx"+label,a,b,(.009,.008),material,hand,group,9)
        segment("Distal phalanx"+label,b,c,(.008,.006),material,hand,group,9)
    sign = -1 if label=="R" else 1
    a,b = [at+direction @ Vector(p) for p in ((sign*.025,-.007,.027),(sign*.036,-.018,.060))]
    segment("Opposed thumb"+label,a,b,(.013,.010),material,hand,group,10)
    return upper, lower, hand


def rotations(obj, name, keys, loop=False):
    clip(obj, name, [(frame, {("rotation_euler", None): value}) for frame, value in keys], loop)
    obj.rotation_euler = (0, 0, 0)


def translations(obj, name, keys, loop=False):
    base = obj.location.copy()
    clip(obj, name, [(frame, {("location", None): base + Vector(value)}) for frame, value in keys], loop)
    obj.location = base


def build_pilot(group, m):
    pilot = empty("Pilot", c=group, size=.2)
    torso, head, _ = body(pilot, (0,-.04,.095), m, group, True)
    for s, side in ((-1,"L"), (1,"R")):
        leg(side, (s*.111,-.012,.095), (s*.13,.391,.006), (s*.142,.623,-.352), pilot, m, group)
    left = arm("L", (-.185,-.017,.464), (-.27,.190,.269), (-.205,.581,.433), pilot, m, group, True)
    shoulder, elbow, wrist = map(Vector, ((.185,-.017,.464), (.27,.198,.277), (.205,.581,.433)))
    right = arm("R", shoulder, elbow, wrist, pilot, m, group, True)

    translations(torso,"Idle",[(1,(0,0,0)),(20,(0,-.002,.006)),(34,(.001,-.003,.010)),
                 (52,(0,0,.003)),(73,(0,0,0))],True)
    rotations(torso,"Idle",[(1,(0,0,0)),(30,(.010,-.008,.012)),(54,(-.006,.005,-.008)),(73,(0,0,0))],True)
    rotations(head,"Idle",[(1,(0,0,0)),(19,(.012,0,-.018)),(33,(-.007,.006,-.032)),
                 (52,(.017,-.012,.015)),(73,(0,0,0))],True)
    for joint, sign in ((left[2],-1),(right[2],1)):
        rotations(joint,"Idle",[(1,(0,0,0)),(24,(.012,sign*.039,.018)),(33,(0,sign*.017,0)),
                    (50,(-.013,-sign*.021,0)),(73,(0,0,0))],True)
    for obj, turn in ((torso, -.22), (head, -.39)):
        rotations(obj, "TurnToCabin", [(1,(0,0,0)),(5,(.009,0,-turn*.07)),(11,(.013,0,turn*.39)),
                                      (24,(-.020,0,turn*1.08)),(37,(-.017,0,turn))])
        rotations(obj, "TurnBack", [(1,(-.017,0,turn)), (10,(-.015,0,turn*.7)), (25,(0,0,0))])

    reach = []
    for f, wrist_target in ((1,wrist),(6,wrist),(12,Vector((.355,.46,.41))),
                            (19,Vector((.463,.115,.324))),(27,Vector((.467,.277,.301))),
                            (34,Vector((.455,.250,.302))),(40,Vector((.465,.269,.300))),
                            (46,Vector((.320,.411,.376))),(53,wrist)):
        a, b = (elbow-shoulder).length, (wrist-elbow).length
        reach_axis = (wrist_target-shoulder).normalized()
        dist = (wrist_target-shoulder).length
        along = (a*a-b*b+dist*dist)/(2*dist)
        pole = elbow-shoulder
        off_axis = (pole - reach_axis*reach_axis.dot(pole)).normalized()
        new_elbow = shoulder + reach_axis*along + off_axis*math.sqrt(max(0, a*a-along*along))
        upper = (elbow-shoulder).rotation_difference(new_elbow-shoulder)
        lower = (wrist-elbow).rotation_difference(upper.inverted() @ (wrist_target-new_elbow))
        reach.append((f, upper.to_euler(), lower.to_euler()))
    rotations(right[0], "ThrottlePush", [(f,r) for f,r,_ in reach])
    rotations(right[1], "ThrottlePush", [(f,r) for f,_,r in reach])
    rotations(right[2],"ThrottlePush",[(1,(0,0,0)),(15,(-.14,.12,.06)),(26,(.05,.18,-.09)),
                 (37,(-.04,.12,-.05)),(45,(.02,.08,0)),(53,(0,0,0))])
    rotations(head,"ThrottlePush",[(1,(0,0,0)),(9,(-.11,0,.10)),(23,(-.080,.02,.072)),
                 (37,(-.035,0,.030)),(53,(0,0,0))])
    return pilot


def build_researcher(group, m):
    root = empty("Researcher", c=group, size=.2)
    hips = empty("Hips", parent=root, c=group, size=.15)
    torso, head, jaw = body(hips, (0,0,1.019), m, group, False)
    arms, legs = {}, {}
    for s, side in ((-1,"L"), (1,"R")):
        legs[side] = leg(side, (s*.096,0,1.015), (s*.102,.006,.555), (s*.108,0,.080), hips, m, group)
        arms[side] = arm(side, (s*.181,0,1.413), (s*.251,.014,1.159), (s*.262,.029,.93), torso, m, group, False)
    translations(torso, "Idle", [(1,(0,0,0)), (31,(0,0,.007)), (73,(0,0,0))], True)
    rotations(head, "Idle", [(1,(0,0,0)), (28,(.017,0,.065)), (56,(-.014,.01,-.043)), (73,(0,0,0))], True)
    for side, phase in (("L",0), ("R",4)):
        for obj, angles in zip(legs[side], (
            (.45,.28,0,-.27,-.42,-.22,.04,.4),
            (.13,.29,.20,.05,.11,.58,.76,.33),
            (-.37,-.36,-.17,.18,.25,-.20,-.51,-.61),
        )):
            rotations(obj, "Walk", [(1+i*3,(angles[(i+phase)%8],0,0)) for i in range(9)], True)
        rotations(arms[side][0], "Walk", [(1+i*3,(-.25*math.cos(math.pi*(i+phase)/4),0,0)) for i in range(9)], True)
    translations(hips, "Walk", [(1+i*3,(.018*math.sin(i*math.pi/4),0,-.04+.035*math.sin(i*math.pi/4)**2))
                                for i in range(9)], True)
    rotations(hips,"Walk",[(1+i*3,(.014,.105*math.sin(i*math.pi/4),-.052*math.cos(i*math.pi/4)))
                           for i in range(9)],True)
    rotations(torso,"Walk",[(1+i*3,(.052,-.064*math.sin(i*math.pi/4),.175*math.cos(i*math.pi/4)))
                            for i in range(9)],True)
    rotations(head,"Walk",[(1+i*3,(-.017,.036*math.sin(i*math.pi/4),-.080*math.cos(i*math.pi/4)))
                           for i in range(9)],True)

    right, left = arms["R"], arms["L"]
    rotations(right[0], "Wave", [(1,(0,0,0)),(8,(-.043,.06,.02)),(15,(.35,-.70,.14)),(23,(.46,-1.11,.13)),
                                 (59,(.43,-1.04,.14)), (73,(0,0,0))])
    rotations(right[1], "Wave", [(1,(0,0,0)), (13,(1.62,-.14,0)), (23,(1.82,-.22,0)),
                                 (59,(1.75,-.1,0)), (73,(0,0,0))])
    rotations(right[2], "Wave", [(1,(0,0,0)), (19,(0,0,-.37)), (27,(0,0,.35)), (35,(0,0,-.35)),
                                 (43,(0,0,.34)), (51,(0,0,-.29)), (60,(0,0,.18)), (73,(0,0,0))])
    rotations(head, "Wave", [(1,(0,0,0)),(8,(.073,-.023,-.071)),(23,(.025,-.08,-.08)),(60,(.035,-.07,-.054)),(73,(0,0,0))])

    rotations(head, "Talk", [(1,(0,0,0)),(8,(.085,.012,-.041)),(15,(-.059,0,-.073)), (25,(.085,-.032,.028)),
                             (43,(-.046,.02,.075)), (55,(.075,0,-.065)), (73,(0,0,0))], True)
    translations(jaw, "Talk", [(1+i*4,(0,0,-.009*(amount if i>1 else 0)))
                              for i,amount in enumerate((0,1,.13,.48,0,.73,.28,0,.91,.34,.17,.68,.29,.85,.20,.77,.12,.29,0))], True)
    for armside, shift in ((right,0), (left,10)):
        rotations(armside[1], "Talk", [(1,(0,0,0)), (13+shift,(.28,0,0)), (26+shift,(.74,0,0)),
                                      (40+shift,(.43,0,0)), (73,(0,0,0))], True)

    for s, parts in ((1,right),(-1,left)):
        rotations(parts[0], "Shrug", [(1,(0,0,0)), (14,(.12,-.37*s,0)), (28,(.18,-.47*s,.24*s)),
                                      (39,(.13,-.42*s,.19*s)), (55,(0,0,0))])
        rotations(parts[1], "Shrug", [(1,(0,0,0)), (15,(.76,-.12*s,-.15*s)), (29,(1.12,-.20*s,-.44*s)),
                                      (39,(.97,-.20*s,-.30*s)), (55,(0,0,0))])
    translations(torso, "Shrug", [(1,(0,0,0)),(8,(.007,0,-.013)),(17,(.009,0,.028)),(32,(.003,0,.035)),(55,(0,0,0))])
    rotations(head, "Shrug", [(1,(0,0,0)), (26,(-.12,.11,-.12)), (39,(-.035,.08,-.09)), (55,(0,0,0))])
    return root


def build(is_pilot, source, destination):
    reset()
    name = "Pilot" if is_pilot else "Researcher"
    group = coll(name)
    root = (build_pilot if is_pilot else build_researcher)(group, outfit(is_pilot))
    mute_clips()
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, 73
    scene.frame_set(1)
    if not is_pilot:
        # All pieces, including the coiffure, scale together from the soles.
        bpy.context.view_layer.update()
        height = max((obj.matrix_world @ Vector(corner)).z for obj in group.objects
                     if obj.type == "MESH" for corner in obj.bound_box)
        root.scale = (1.78/height,) * 3
    bpy.ops.wm.save_as_mainfile(filepath=str(source / (name.lower() + ".blend")), compress=True)

    # Merge rigid pieces at each individually editable joint for the runtime.
    from collections import defaultdict
    from bl_common import apply_modifiers, join
    pieces = defaultdict(list)
    for obj in list(group.objects):
        if obj.type == "MESH":
            apply_modifiers(obj)
            pieces[obj.parent].append(obj)
    for parent, parts in pieces.items():
        if len(parts) > 1:
            join(parts, parent.name + "_Geometry")
    export_glb(str(destination / (name.lower() + ".glb")))


if __name__ == "__main__":
    source, destination = [Path(x).resolve() for x in sys.argv[sys.argv.index("--") + 1:]]
    build(True, source, destination)
    build(False, source, destination)
