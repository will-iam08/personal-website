"""Remodel the two v5 opening environments at their existing cinematic origins."""
import math
import json
from pathlib import Path
import random
import sys

import bpy
from mathutils import Quaternion, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bl_common import coll, cube, cyl, empty, mat, prism, reset, to_coll
from bl_environment import ROOT, area, bake, camera, compositor, export, lighting, merge_live, render, save


def return_camera():
    flight=json.loads((ROOT/"design/cinematics/flight_out.json").read_text())
    k=min(flight["keyframes"],key=lambda frame:abs(frame["t"]-18.5))
    axis=k["shuttle"]["quat"]
    rotation=Quaternion((axis[3],*axis[:3]))
    origin=Vector(k["shuttle"]["pos"])

    def station_local(offset):
        x,y,z=origin+rotation@Vector(offset)
        return (x,-z,y-40)

    lens=36/(2*math.tan(math.radians(k["camera"]["fov"])/2)*(1600/900))
    return camera("Flight out / 18.5 s",station_local(k["camera"]["offset"]),
                  station_local(k["camera"]["look"]),lens)


def build(is_station):
    reset()
    lighting((.16,.20,.27), .30)
    compositor()
    scene=bpy.context.scene
    scene.view_settings.exposure=-.68
    part=coll("Editable platform")
    stage=coll("Render-only city")
    stem="station" if is_station else "labpad"
    root=empty("Station" if is_station else "LabPad", c=part)
    deck=mat("Honed graphite deck", (.041,.053,.070), .25,.29)
    silver=mat("Brushed titanium casing",(.176,.193,.213),.55,.34)
    dark=mat("Casing / carbon",(.037,.052,.076),.18,.51)
    red=mat("Oxide pressure member",(.135,.067,.024),.44,.41)
    paint=mat("Apron markings",(.50,.32,.077),.09,.50,(.31,.18,.049),.20)
    ink=mat("Lettering",(.48,.61,.68),0,.55,(.33,.51,.62),.7)
    glass=mat("Laminated windscreen",(.083,.23,.29),.19,.23,(.031,.072,.10),.53,.23)
    cyan=mat("Cyan approach light",(.015,.56,.74),0,.28,(.02,.65,.92),3.1)
    amber=mat("Amber clearance light",(.74,.28,.046),0,.28,(.93,.43,.062),2.8)
    white=mat("Canopy task light",(.67,.78,.79),0,.29,(.68,.87,1),3.7)
    display=mat("Departure display",(.014,.037,.057),0,.41,(.009,.032,.059),.95)
    baked=[]
    precise=[]

    def box(name,pos,dim,material,bevel=0,rotation=(0,0,0),keep=False):
        obj=cube(name,pos,dim,material,c=part,parent=root,bevel=bevel,seg=1,rot=rotation)
        if keep:
            precise.append(obj)
        elif material==deck:
            baked.append(obj)
        return obj

    def form(name,pos,radius,depth,material,top=None,vertices=6,phase=math.pi/6):
        obj=cyl(name,pos,radius,depth,material,c=part,parent=root,verts=vertices,
                r2=top,rot=(0,0,phase))
        if material==deck:
            baked.append(obj)
        return obj

    def beam(name,start,end,w,d,material):
        v=Vector(end)-Vector(start)
        obj=box(name,(Vector(start)+Vector(end))*.5,(w,d,v.length*.5),material)
        obj.rotation_euler=v.to_track_quat("Z","Y").to_euler()
        return obj

    def label(name, text, pos, size, horizontal=False, reverse=False):
        font=bpy.data.curves.new(name,"FONT")
        font.body,font.size,font.align_x,font.resolution_u=text,size,"CENTER",2
        obj=bpy.data.objects.new(name,font)
        part.objects.link(obj)
        obj.location=pos
        obj.rotation_euler=(0 if horizontal else math.pi/2,0,math.pi if reverse else 0)
        obj.parent=root
        font.materials.append(ink)
        return obj

    def outline(y, r, z):
        perimeter=[(r*math.cos(i*math.tau/6+math.pi/6),
                    y+r*math.sin(i*math.tau/6+math.pi/6),z) for i in range(6)]
        for i,p in enumerate(perimeter):
            p,q=Vector(p),Vector(perimeter[(i+1)%6])
            beam("Painted landing perimeter",p.lerp(q,.075),p.lerp(q,.925),.054,.003,paint)

    def pad(y,r):
        form("Pad", (0,y,-.38),r,.76,deck)
        form("Pad tier", (0,y,-.91),r-.17,.31,silver,r-.03)
        form("PadCone" if not is_station else "PadUnder", (0,y,-2.34),
             r*.36,2.59,dark,r-.41)
        outline(y,r*.755,.018)
        for i in range(6):
            v=i*math.tau/6+math.pi/6
            x,yy=math.cos(v),math.sin(v)
            if yy<-.97:
                continue
            for k,phase in enumerate((v-.13,v,v+.13)):
                mx,my=(r-.56)*math.cos(phase),y+(r-.56)*math.sin(phase)
                box("Runway puck housing",(mx,my,.024),(.17,.091,.024),dark,.022,(0,0,phase))
                box(f"PadLight{i}_{k}",(mx,my,.052),(.107,.055,.012),cyan if k==1 else amber,0,(0,0,phase))
            outer=(x*(r-.25),y+yy*(r-.25),-.6)
            beam("Load collar", (x*2.1,y+yy*2.1,-3.57),outer,.18,.28,red)
        for x in (-1,1):
            box("Touchdown stripe",(x*2.9,y,.011),(.082,2.75,.011),paint)
            for k in range(3):
                box("Bearing stripe",(x*2.74,y+(k-1)*1.12,.01),(.34,.027,.01),paint)
        label("Pad number","07" if is_station else "01",(0,y+1.12,.023),1.65,True)
        label("Pad approach ID","SKYLINE" if is_station else "RESEARCH",(0,y-.038,.024),.48,True)
        scuff=mat("Carbonised coating",(.021,.027,.035),.15,.48)
        for s in (-1,1):
            for k in range(4):
                box("Aircraft heat stain",(s*(1.47+k*.19),y-.59+k*.41,.004),
                    (.16+.026*k,.33+.19*k,.004),scuff,.003,(0,0,s*.09))
        for yy in (y-5.2,y-4.45,y+4.5):
            for s in (-1,1):
                box("Approach grid chevron",(s*.42,yy,.016),(.47,.049,.016),paint,0,(0,0,s*.47))

    if is_station:
        box("Deck",(0,0,-.59),(26,7,.59),deck,.15)
        backplate=[(-24,-6.6),(24,-6.6),(25.8,-4.9),(25.8,5.5),(22,6.7),
                   (-22,6.7),(-25.8,5.5),(-25.8,-4.9)]
        prism("DeckUnder",backplate,-2.1,-1.04,dark,c=part,parent=root,bevel=.12)
        for x in range(-22,23,4):
            box("Deck seam",(x,0,.01),(.024,6.91,.01),dark)
            box("Deck longitudinal seam",(x+1.98,0,.01),(1.95,.029,.01),dark)
            box("Attachment rib",(x,0,-1.46),(.13,6.99,.4),silver)
        for s in (-1,1):
            for x in range(4,26,3):
                box("Segmented platform warning paint",(s*x,6.21,.012),(.71,.052,.010),paint)
                box("Station edge marker",(s*x,6.86,.036),(.115,.045,.018),amber)
            box("Pedestrian rail",(s*14.67,6.78,1.1),(11.18,.058,.048),silver,.018)
            box("Rail glazing",(s*14.67,6.78,.59),(11.18,.026,.45),glass)
            for x in (3.48,6,9,12,15,18,21,24,25.7):
                box("Balustrade post",(s*x,6.78,.55),(.078,.09,.55),silver)
            for x in (8.3,18.2):
                box("Seating block",(s*x,-3.62,.27),(1.65,.44,.27),dark,.074)
                box("Ceramic bench top",(s*x,-3.62,.56),(1.71,.45,.078),silver,.082)
                box("Seating accent",(s*x,-3.168,.45),(1.61,.025,.025),amber)
        for x in (-23,-15.5,-4.65,4.65,15.5,23):
            beam(f"Pillar{x}",(x,-5.65,0),(x*.967,-4.92,7.83),.33,.44,silver)
            beam("Forked canopy arm",(x*.977,-5.62,5.89),(x*.955,-2.14,7.82),.17,.27,red)
            box("Pillar base shoe",(x,-5.65,.27),(.54,.6,.27),dark,.055)
        for x in (-22,-11,0,11,22):
            box("Rear glazing header",(x,-6.68,7.53),(5.34,.094,.105),dark,.04)
            box("Rear glazing mullion",(x-5.13,-6.68,3.9),(.094,.094,3.69),dark,.04)
            box("BackGlass",(x,-6.58,4.43),(5.16,.031,3.05),glass)
            box("Back kickplate",(x,-6.52,.71),(5.14,.123,.66),silver,.05)
        canopy=[(-26.45,-6.9),(26.45,-6.9),(26.45,1.72),(24.4,4.72),(7.4,5.45),
                (-7.4,5.45),(-24.4,4.72),(-26.45,1.72)]
        prism("Canopy",canopy,7.75,8.2,silver,c=part,parent=root,bevel=.1)
        for x in (-22,-16,-10,-4,4,10,16,22):
            box("Canopy rib",(x,-.81,7.67),(.19,5.44,.12),dark)
            box("Canopy light strip",(x,-.81,7.535),(.055,4.22,.023),white)
            box("Wind-vane cover",(x,-.98,8.45),(.54,2.7,.23),dark,.17)
        for s in (-1,1):
            for x,y in ((24.4,4.65),(19.5,4.88),(14.20,5.14),(7.2,5.48)):
                box("Canopy approach marker",(s*x,y,7.91),(.12,.048,.031),cyan)
            box("Gatepost",(s*3.39,6.76,1.73),(.18,.20,1.73),dark,.09)
            box("Gatepost lamp",(s*3.41,6.53,1.88),(.054,.026,1.47),amber)
        box("GateBeam",(0,6.76,3.48),(3.55,.18,.15),dark,.042)
        for side in (-1,1):
            box("Gantry inset header",(0,6.76+side*.177,3.56),(2.76,.036,.202),dark,.016)
            label("Skyline gantry lettering","SKYLINE STATION / 07",(0,6.76+side*.220,3.42),
                  .328,reverse=side>0)
        box("Gangway",(0,10.19,-.22),(2.4,3.47,.22),deck,.052)
        box("Gangway docking tongue",(0,13.64,-.076),(2.39,1.10,.093),deck,.025)
        box("Gangway support",(0,10.19,-.62),(2.18,3.32,.19),red,.044)
        for s in (-1,1):
            for y in (7.6,8.9,10.2,11.5,12.8,13.7):
                box("Gangway guide pucks",(s*2.27,y,.029),(.065,.13,.026),amber,.011)
        pad(20.5,7.5)
        for x in (-22.6,-7.6,7.6,22.6):
            box("Deep station steel support core",(x,-3.10,-13.1),(.89,.72,11.9),dark,.10)
            for s in (-1,1):
                beam("Track bed strut",(x+s*2.9,-3.1,-1.98),(x,-3.1,-7.46),.185,.31,silver)
        box("Shuttle apron structural column",(0,20.5,-12.61),(1.3,.91,9.86),dark,.12)
        box("BoardFrame",(9,-6.43,4.42),(3.25,.18,1.28),dark,.09,keep=True)
        box("BoardTrim",(9,-6.22,5.72),(3.25,.035,.038),amber,keep=True)
        bpy.ops.mesh.primitive_plane_add(size=1,location=(9,-6.225,4.42),
                                         rotation=(-math.pi/2,0,0))
        screen=bpy.context.object
        screen.name="BoardScreen"
        screen.scale=(6,2.16,1)
        screen.data.materials.append(display)
        screen.parent=root
        to_coll(screen,part)
        precise.append(screen)
        for pos,text,size in [((9,-6.185,5.08),"W.LI LAB   /   01",.46),
                              ((9,-6.185,4.45),"DEPARTURES",.36),
                              ((9,-6.185,3.82),"ON CALL",.27)]:
            obj=label("Board preview",text,pos,size,reverse=True)
            to_coll(obj,stage)
        for x in (-16,0,16):
            area("Station overhead",(x,1.0,7.41),(x,1.0,0),4100,(.37,.68,1),6.8,2.7)
        area("Platform edge wash",(0,7.3,4.4),(0,2.5,0),2250,(1,.36,.16),5.5,1.6)
        area("Pad approach lights",(0,20.7,8.2),(0,20.7,0),4575,(.40,.59,1),6.1)
        main=camera("Station / exterior", (32,39.5,8.1), (0,7.5,-.8), 27)
        return_view=return_camera()
    else:
        pad(0,8)
        box("Walkway",(0,-12.50,-.20),(2.40,5.20,.2),deck,.078)
        box("Walkway docking tongue",(0,-7.32,-.076),(2.39,1.40,.093),deck,.025)
        box("Walkway truss",(0,-12.5,-.63),(2.24,5.21,.23),dark,.075)
        for s in (-1,1):
            box("WalkRail",(s*2.34,-12.65,1.04),(.031,4.96,.030),silver,.011)
            for i in range(6):
                y=-17.4+i*1.9
                box("WalkPost",(s*2.34,y,.52),(.047,.053,.52),silver,.014)
                box("Walkway guidance puck",(s*2.25,y,.04),(.063,.11,.030),amber,.015)
                box("Walkway shear brace",(s*2.17,y,-.6),(.27,.13,.30),red,0,(0,s*.24,0))
            beam("Pad reinforcing strut",(s*2.19,0,-3.64),(s*5.35,-3.24,-.74),.24,.29,red)
            beam("Walkway reinforcing strut",(s*2.19,-2.2,-3.64),(s*2.15,-10,-.68),.15,.27,silver)
        box("Apron support pier",(0,0,-14.26),(1.43,1.09,10.36),dark,.117)
        for x in (-1.8,1.8):
            beam("Tower bridge root", (x,-17.75,-.61),(x,-17.94,-11.9),.148,.32,silver)
        # The flight scene mounts its own tower at the bridge end.
        for x in (-7.8,7.8):
            cube("Lab tower flanking bulkhead",(x,-20.26,-5.02),(5.28,1.81,11.48),dark,c=stage,bevel=.22)
            for i in range(4):
                cube("Tower airlock facade pilaster",(x+(i-1.5)*2.2,-18.36,-4.85),(.12,.22,10.7),silver,c=stage)
        cube("Monolithic lab airlock portal",(0,-19.81,2.83),(2.72,1.02,2.83),silver,c=stage,bevel=.10)
        cube("Recessed lab airlock leaf",(0,-18.72,1.68),(1.72,.076,1.70),dark,c=stage,bevel=.085)
        for s in (-1,1):
            cube("Airlock pilot strips",(s*1.75,-18.64,1.72),(.042,.03,1.59),amber,c=stage)
        to_coll(label("Landing identification","W.LI LAB / PAD 01",(0,-18.60,3.59),.368,reverse=True),stage)
        area("Walkway wash",(0,-13.8,5),(0,-13.5,.2),2260,(.22,.62,1),4.6,2.4)
        area("Pad practical",(4.3,2.9,7.2),(0,0,0),4510,(.43,.63,1),6.3)
        area("Apron edge wash",(-5.7,-2.3,4),(1,-1,0),2100,(1,.35,.13),5.4,2)
        main=camera("Lab Pad / exterior", (19.2,15.5,7.6), (0,-7.9,-.67),28)

    area("City bounce",(-20,-12,-4),(0,1,0),3500,(.44,.61,.81),11)
    scene.camera=main
    rng=random.Random(315 if is_station else 426)
    windows=mat("Distant lit windows",(.04,.060,.085),0,.55,(.075,.107,.17),1.2)
    dusk=scene.world.node_tree
    coords=dusk.nodes.new("ShaderNodeTexCoord")
    axes=dusk.nodes.new("ShaderNodeSeparateXYZ")
    gradient=dusk.nodes.new("ShaderNodeMapRange")
    gradient.inputs["From Min"].default_value=-.60
    gradient.inputs["From Max"].default_value=.26
    tones=dusk.nodes.new("ShaderNodeValToRGB")
    tones.color_ramp.elements[0].color=(.018,.030,.052,1)
    tones.color_ramp.elements[1].color=(.275,.205,.175,1)
    dusk.links.new(coords.outputs["Normal"],axes.inputs[0])
    dusk.links.new(axes.outputs["Z"],gradient.inputs[0])
    dusk.links.new(gradient.outputs["Result"],tones.inputs[0])
    dusk.links.new(tones.outputs["Color"],dusk.nodes["Background"].inputs["Color"])
    for layer in range(3):
        shade=[(.016,.021,.035),(.040,.051,.067),(.078,.083,.098)][layer]
        skyline=mat(f"Night skyline depth {layer}",shade,0,.73,shade,.88)
        for i in range(11):
            x=(i-5)*13+rng.uniform(-4,4)
            y=-32-layer*23+rng.uniform(-4,4)
            h=rng.uniform(11,42)
            w=rng.uniform(1.32,4.1)
            top=-29+h*.91
            cube("Stepped skyline tower",(x,y,top-16),(w,3.1,16),skyline,c=stage)
            cube("Tower rooftop machinery",(x+w*.19,y,top+1),(w*.50,2.45,1),skyline,c=stage)
            if i%4==0:
                cube("Distant aviation beacon",(x,y,top+2.22),(.067,.07,.047),amber,c=stage)
            for k in range(8):
                for j in (-1,0,1):
                    if rng.random()>.45:
                        cube("Layered window row",(x+j*w*.45,y+3.105,top-1-k*1.34),
                             (w*.11,.009,.112),windows,c=stage)
    save(stem)

    if "--render-only" in sys.argv:
        render(main,stem,samples=18)
        if is_station:
            render(return_view,"station_flight_out",samples=16)
        return
    bpy.context.view_layer.layer_collection.children[stage.name].exclude=True
    for obj in baked:
        obj.modifiers.clear()
    decorative=[obj for obj in part.objects if obj not in baked and obj not in precise and obj!=root]
    lightmap=bake(baked,"SkylineStation_DeckAO" if is_station else "LabApron_DeckAO",ao=True)
    lightmap.parent=root
    groups={}
    for obj in decorative:
        if obj.type=="FONT":
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active=obj
            bpy.ops.object.convert(target="MESH")
            obj=bpy.context.object
        obj.modifiers.clear()
        groups.setdefault(obj.data.materials[0],[]).append(obj)
    static=[merge_live(items,m.name) for m,items in groups.items()]
    export(stem,[root,lightmap,*precise,*static])


for is_station in (True,False):
    build(is_station)

