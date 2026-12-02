"""Editable service robots for the lab. Blender units are metres, +Y is forward."""
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bl_common import apply_modifiers, clip, coll, cube, cyl, empty, mat, mute_clips, reset, setparent, sphere
from bl_environment import area, camera, compositor, export, lighting, merge_live, render, save


def session(root_name):
    reset()
    grp=coll("Robot")
    root=empty(root_name,c=grp)
    return grp,root,{
        "frame":mat("Graphite insulated chassis",(.047,.061,.074),.53,.38),
        "armor":mat("Ceramic-coated alloy",(.345,.375,.401),.32,.39),
        "alloy":mat("Machined titanium",(.295,.318,.348),.73,.29),
        "gasket":mat("Carbon rubber isolators",(.029,.034,.041),.05,.63),
        "orange":mat("Oxide orange equipment paint",(.43,.145,.027),.25,.41),
        "blue":mat("Anodised navy blue",(.041,.111,.169),.47,.39),
        "lens":mat("Smoked optics",(.017,.057,.081),.29,.21),
        "cyan":mat("Ion cyan status light",(.02,.494,.64),0,.30,(.026,.58,.75),2.2),
        "amber":mat("Amber status light",(.53,.218,.019),0,.31,(.72,.277,.03),2.0),
    }


def box(g,name,where,size,material,parent,bevel=.012,rot=(0,0,0)):
    return cube(name,where,size,material,c=g,parent=parent,bevel=bevel,seg=2,rot=rot)


def disc(g,name,where,r,h,material,parent,axis="Z",sides=16,top=None):
    euler={"X":(0,math.pi/2,0),"Y":(math.pi/2,0,0),"Z":(0,0,0)}[axis]
    return cyl(name,where,r,h,material,c=g,parent=parent,verts=sides,rot=euler,r2=top,bevel=.007)


def strut(g,name,a,b,r,material,parent,sides=10):
    a,b=Vector(a),Vector(b)
    obj=cyl(name,(a+b)*.5,r,(b-a).length,material,c=g,verts=sides)
    obj.rotation_euler=(b-a).to_track_quat("Z","Y").to_euler()
    setparent(obj,parent)
    return obj


def animation(obj,name,property_,axis,keys):
    base=getattr(obj,property_)[axis]
    clip(obj,name,[(time,{(property_,axis):base+offset}) for time,offset in keys],loop=True)
    getattr(obj,property_)[axis]=base


def aria():
    g,root,m=session("Aria")
    body=empty("FlightBody",parent=root,c=g)
    sphere("Curved ceramic shroud",(0,-.034,1.48),(.346,.272,.216),m["armor"],c=g,parent=body,seg=28,rings=16)
    box(g,"Lower graphite cradle",(0,-.052,1.385),(.271,.198,.09),m["frame"],body,.052)
    box(g,"Broad recessed front visor",(0,.206,1.510),(.258,.049,.081),m["frame"],body,.035)
    box(g,"Polarised lens",(0,.246,1.507),(.211,.027,.052),m["lens"],body,.027)
    for x in (-.095,.095):
        box(g,"Optical aperture",(x,.274,1.51),(.036,.012,.018),m["cyan"],body,.012)
    box(g,"Intake underneath",(0,.002,1.312),(.16,.12,.021),m["gasket"],body,.014)
    for i in range(5):
        box(g,"Intake vent grille",((i-2)*.055,.002,1.287),(.012,.105,.01),m["alloy"],body,.002)
    for s in (-1,1):
        x=s*.54
        strut(g,"Suspended side mounting arm",(s*.24,-.06,1.42),(x,-.045,1.49),.055,m["frame"],body)
        disc(g,"Duct fan outer case",(x,-.04,1.52),.174,.118,m["armor"],body,sides=24)
        disc(g,"Duct fan dark throat",(x,-.04,1.584),.142,.016,m["gasket"],body,sides=24)
        disc(g,"Duct fan raised motor",(x,-.04,1.598),.038,.020,m["alloy"],body)
        for i in range(7):
            angle=i*math.tau/7
            box(g,"Duct fan blade",(x+.078*math.cos(angle),-.04+.078*math.sin(angle),1.594),
                (.064,.014,.005),m["alloy"],body,.004,(0,0,angle+.33))
        box(g,"Aft port identification",(s*.265,-.272,1.47),(.065,.011,.021),m["amber"],body,.008)
    rotors=empty("Rotors",(0,.238,1.51),parent=body,c=g)
    for i in range(3):
        angle=i*math.tau/3
        box(g,"Rotor optical shutter",(.11*math.cos(angle),.237,1.51+.099*math.sin(angle)),
            (.022,.016,.005),m["lens"],rotors,.004,(0,-angle,0))
    strut(g,"Rear sensor mast",(.035,-.20,1.60),(.075,-.26,1.751),.009,m["alloy"],body)
    sphere("Antenna pilot",(.075,-.26,1.753),(.018,)*3,m["amber"],c=g,parent=body,seg=12,rings=8)
    animation(body,"Hover","location",2,[(1,0),(15,.052),(29,0),(43,-.03),(57,0)])
    animation(body,"Idle","rotation_euler",2,[(1,0),(19,.066),(37,0),(55,-.066),(73,0)])
    return g,root,(-2.05,3.65,1.88),(0,0,1.47),55


def courier():
    g,root,m=session("Courier")
    torso=empty("Torso",(0,0,1.004),parent=root,c=g)
    box(g,"Pelvic chassis",(0,0,.90),(.180,.119,.121),m["frame"],root,.049)
    box(g,"Abdominal isolator",(0,0,1.075),(.153,.108,.092),m["gasket"],torso,.032)
    box(g,"Streamlined chest plate",(0,.038,1.305),(.218,.118,.201),m["orange"],torso,.068)
    box(g,"Chest insert",(0,.158,1.35),(.145,.023,.083),m["frame"],torso,.025)
    for i in range(4):
        box(g,"Cargo status register",((i-1.5)*.053,.185,1.35),(.014,.009,.023),m["cyan"] if i==3 else m["alloy"],torso,.004)
    box(g,"Dorsal cargo frame",(0,-.174,1.275),(.187,.127,.214),m["frame"],torso,.035)
    box(g,"Detachable cargo canister",(0,-.251,1.29),(.167,.068,.183),m["armor"],torso,.037)
    for s in (-1,1):
        box(g,"Cargo retention rail",(s*.152,-.324,1.29),(.017,.012,.154),m["alloy"],torso,.006)
    head=empty("Head",(0,0,1.55),parent=torso,c=g)
    disc(g,"Neck bearing",(0,0,1.524),.089,.080,m["alloy"],head)
    box(g,"Chamfered helmet",(0,.023,1.685),(.132,.112,.102),m["frame"],head,.036)
    box(g,"Brow shield",(0,.083,1.747),(.138,.066,.039),m["orange"],head,.024)
    box(g,"Face black glass",(0,.139,1.68),(.102,.016,.044),m["lens"],head,.012)
    box(g,"Courier optic band",(0,.157,1.686),(.071,.009,.013),m["cyan"],head,.006)
    for s,suffix in [(-1,"L"),(1,"R")]:
        x=s*.128
        hip=empty("Leg"+suffix,(x,0,.87),parent=root,c=g)
        knee=empty("Knee"+suffix,(x,.033,.47),parent=hip,c=g)
        disc(g,"Hip motor",(x,0,.866),.096,.121,m["frame"],hip,"X")
        box(g,"Thigh armour",(x,.005,.675),(.075,.075,.154),m["armor"],hip,.04)
        disc(g,"Knee motor",(x,.034,.469),.073,.107,m["alloy"],knee,"X")
        strut(g,"Shin piston",(x,-.017,.421),(x,-.053,.108),.039,m["alloy"],knee)
        box(g,"Shin kneepad",(x,.04,.312),(.058,.067,.143),m["frame"],knee,.023)
        box(g,"Boot with gripper sole",(x,.052,.062),(.082,.135,.060),m["gasket"],knee,.026)
        box(g,"Boot toe cap",(x,.130,.083),(.074,.061,.034),m["armor"],knee,.018)
        x=s*.249
        arm=empty("Arm"+suffix,(x,0,1.401),parent=torso,c=g)
        elbow=empty("Elbow"+suffix,(s*.282,.012,1.126),parent=arm,c=g)
        disc(g,"Shoulder motor",(x,0,1.39),.083,.125,m["alloy"],arm,"X")
        box(g,"Courier shoulder shell",(s*.278,.004,1.364),(.058,.088,.101),m["orange"],arm,.031)
        box(g,"Upper arm linkage",(s*.275,0,1.236),(.045,.058,.091),m["frame"],arm,.019)
        disc(g,"Elbow hinge",(s*.282,.012,1.126),.049,.081,m["alloy"],elbow,"X")
        box(g,"Forearm shell",(s*.282,.029,1.018),(.049,.056,.100),m["armor"],elbow,.022)
        box(g,"Glove palm",(s*.282,.05,.899),(.038,.044,.053),m["frame"],elbow,.014)
        for i in range(3):
            box(g,"Articulated finger",(s*.28+(i-1)*.023,.072,.855),(.008,.018,.037),m["gasket"],elbow,.004)
        animation(hip,"Walk","rotation_euler",0,[(1,s*.30),(9,0),(17,-s*.30),(25,0),(33,s*.30)])
        animation(knee,"Walk","rotation_euler",0,[(1,0),(9,max(0,s)*.34),(17,0),(25,max(0,-s)*.34),(33,0)])
        animation(arm,"Walk","rotation_euler",0,[(1,-s*.19),(9,0),(17,s*.19),(25,0),(33,-s*.19)])
    animation(torso,"Idle","rotation_euler",1,[(1,0),(25,.017),(49,0),(73,-.014),(97,0)])
    animation(head,"Idle","rotation_euler",2,[(1,0),(25,-.08),(49,0),(73,.065),(97,0)])
    return g,root,(-2.1,3.45,1.91),(0,0,.91),43


def pong():
    g,root,m=session("PongBot")
    body=empty("ArcadeBody",parent=root,c=g)
    box(g,"Low hexagonal casing",(0,-.04,.41),(.369,.281,.222),m["blue"],body,.084)
    box(g,"Arcade processor deck",(0,-.07,.683),(.288,.23,.094),m["armor"],body,.056)
    box(g,"Angled display face",(0,.167,.751),(.272,.116,.190),m["frame"],body,.051,(.16,0,0))
    box(g,"Screen glass inset",(0,.276,.753),(.226,.021,.138),m["lens"],body,.023,(.16,0,0))
    for i in (-1,1):
        box(g,"Pixel eye",(i*.101,.301,.777),(.033,.010,.029),m["cyan"],body,.005)
    for i,j in [(-2,1),(-1,0),(0,0),(1,0),(2,1)]:
        box(g,"Arcade face pixel",(i*.035,.302,.712+j*.014),(.013,.008,.009),m["amber"],body,.002)
    for s,suffix in [(-1,"L"),(1,"R")]:
        x=s*.371
        axle=empty("Track"+suffix,(x,0,.181),c=g,parent=root)
        disc(g,"Rugged polyurethane tread",(x,0,.185),.178,.154,m["gasket"],axle,"X",24)
        disc(g,"Paddle axle cover",(x+s*.085,0,.185),.105,.018,m["alloy"],axle,"X")
        for i in range(12):
            a=i*math.tau/12
            box(g,"Grip lug",(x,.163*math.sin(a),.183+.163*math.cos(a)),(.062,.023,.013),m["frame"],
                axle,.004,(-a,0,0))
        animation(axle,"Walk","rotation_euler",0,[(1,0),(13,math.pi),(25,math.tau)])
    disc(g,"Free balancing roller",(0,-.285,.085),.078,.242,m["gasket"],root,"X")
    paddle=empty("Paddle",(0,.303,.437),c=g,parent=body)
    box(g,"Linear paddle guide",(0,.297,.445),(.284,.021,.032),m["alloy"],body,.006)
    box(g,"Servo-driven paddle",(0,.345,.44),(.14,.052,.052),m["orange"],paddle,.015)
    box(g,"Paddle impact insert",(0,.399,.440),(.103,.009,.031),m["gasket"],paddle,.009)
    strut(g,"Antenna arm",(.205,-.14,.751),(.261,-.20,1.062),.008,m["alloy"],body)
    sphere("Antenna telemetry",(.261,-.20,1.064),(.019,)*3,m["amber"],c=g,parent=body,seg=10,rings=7)
    animation(paddle,"Idle","location",0,[(1,0),(17,-.10),(33,0),(49,.10),(65,0)])
    return g,root,(1.70,2.47,1.25),(0,0,.48),52


def byte():
    g,root,m=session("Byte")
    body=empty("Body",parent=root,c=g)
    box(g,"Curved spine shield",(0,-.027,.445),(.161,.284,.095),m["armor"],body,.055)
    box(g,"Underside structural pack",(0,-.042,.381),(.138,.245,.062),m["frame"],body,.027)
    box(g,"Dorsal retention grip",(0,-.093,.558),(.087,.149,.023),m["blue"],body,.020)
    for s in (-1,1):
        box(g,"Brushed flank panel",(s*.151,-.029,.437),(.018,.165,.048),m["alloy"],body,.013)
        box(g,"Power indicator",(s*.172,-.088,.452),(.008,.058,.012),m["amber"],body,.004)
    head=empty("Head",(0,.26,.476),parent=body,c=g)
    strut(g,"Servo neck",(0,.217,.423),(0,.34,.502),.064,m["frame"],head,14)
    box(g,"Byte head shell",(0,.365,.513),(.107,.120,.079),m["blue"],head,.038)
    box(g,"Canine front sensor mask",(0,.471,.488),(.087,.078,.053),m["frame"],head,.026)
    box(g,"Visor slit",(0,.530,.510),(.075,.020,.024),m["lens"],head,.010)
    for s in (-1,1):
        box(g,"Infrared imager",(s*.035,.553,.511),(.019,.009,.012),m["cyan"],head,.006)
        box(g,"Ear receiver gate",(s*.075,.327,.606),(.031,.048,.059),m["alloy"],head,.017,(-.30,s*.24,0))
    tail=empty("Tail",(0,-.304,.444),c=g,parent=body)
    strut(g,"Tail signal boom",(0,-.305,.442),(0,-.464,.549),.021,m["blue"],tail)
    sphere("Tail status pilot",(0,-.464,.550),(.025,)*3,m["amber"],c=g,parent=tail,seg=12,rings=7)
    for i,(x,y) in enumerate(((-.142,.165),(.142,.165),(-.142,-.212),(.142,-.212))):
        s=1 if i in (0,3) else -1
        h=.395
        pivot=empty(f"Leg{i}",(x,y,h),c=g,parent=body)
        disc(g,"Hind gear housing",(x,y,h),.054,.067,m["alloy"],pivot,"X",12)
        knee=(x,y+(.051 if y>0 else -.06),.213)
        ankle=(x,y+(.005 if y>0 else -.021),.061)
        strut(g,"Armoured upper link",(x,y,h),knee,.039,m["blue"],pivot)
        disc(g,"Tooth collar",knee,.037,.060,m["frame"],pivot,"X",12)
        strut(g,"Angled lower actuator",knee,ankle,.025,m["alloy"],pivot)
        box(g,"Three-toe traction pad",(x,ankle[1]+.021,.034),(.048,.071,.032),m["gasket"],pivot,.015)
        for k in (-1,0,1):
            box(g,"Paw grip segment",(x+k*.025,ankle[1]+.076,.029),(.008,.014,.018),m["frame"],pivot,.004)
        animation(pivot,"Walk","rotation_euler",0,[(1,0),(8,s*.37),(15,0),(22,-s*.37),(29,0)])
    animation(tail,"Idle","rotation_euler",2,[(1,0),(15,.24),(29,0),(43,-.24),(57,0)])
    animation(head,"Idle","rotation_euler",0,[(1,0),(20,.06),(39,0),(58,-.04),(77,0)])
    animation(tail,"Walk","rotation_euler",2,[(1,0),(8,.22),(15,0),(22,-.22),(29,0)])
    return g,root,(-1.30,2.03,.85),(0,.035,.33),61


def build(stem, author):
    g,root,eye,look,lens=author()
    illumination=(.23,.29,.40)
    lighting(illumination,.25)
    compositor()
    stage=coll("Portrait studio")
    ground=mat("Portrait floor",(.040,.052,.067),.20,.45)
    cube("Character display floor",(0,0,-.065),(200,200,.06),ground,c=stage)
    area("Key",(-2.2,2.6,3.3),(0,0,1),255,(.85,.94,1),2.2,1.7)
    area("Warm bounce",(2.55,1.14,2.25),(0,0,.8),118,(1,.58,.34),2.0,1.2)
    area("High rim",(1.6,-2.4,3.1),(0,0,1),378,(.37,.70,1),2.1,1.9)
    shot=camera("Portrait",eye,look,lens)
    scene=bpy.context.scene
    scene.camera=shot
    scene.frame_start,scene.frame_end=1,97
    mute_clips()
    scene.frame_set(1)
    save(stem)
    if "--render-only" in sys.argv:
        render(shot,stem,samples=16)
        return
    pieces={}
    for obj in list(g.objects):
        if obj.type=="MESH":
            apply_modifiers(obj)
            pieces.setdefault((obj.parent,obj.data.materials[0]),[]).append(obj)
    for (parent,material),objects in pieces.items():
        merge_live(objects,f"{parent.name} / {material.name}")
    export(stem,list(g.objects),animation=True)


for filename, robot in [("npc-aria",aria),("npc-courier",courier),("npc-pongbot",pong),("npc-byte",byte)]:
    build(filename,robot)

