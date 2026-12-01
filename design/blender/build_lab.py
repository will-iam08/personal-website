"""Build the W.Li Lab in metres, Z up and +Y north.

Blender -b -t 6 -P design/blender/build_lab.py
"""
import math
from pathlib import Path
import random
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bl_common import coll, cube, cyl, empty, mat, prism, reset, sphere, to_coll
from bl_environment import area, bake, camera, compositor, export, lighting, merge_live, render, save

reset()
lighting(strength=.12)
compositor()
rng = random.Random(127)
shell = mat("Ceramic graphite", (.12, .145, .17), .18, .43)
panel = mat("Powder-coated titanium", (.27, .315, .33), .18, .48)
ivory = mat("Warm structural enamel", (.49, .48, .43), .10, .43)
black = mat("Recessed basalt", (.031, .039, .051), .12, .60)
slate = mat("Cast deck", (.102, .131, .155), .16, .36)
deck_inlay = mat("Deck interlocks", (.16, .20, .21), .11, .33)
brass = mat("Anodized brass", (.29, .16, .048), .25, .33)
fabric = mat("Lounge textile", (.105, .038, .064), .00, .76)
leaf = mat("Biophilic display", (.037, .23, .14), .08, .48)
teal = mat("Instrument display", (.01, .107, .13), .08, .31, (.012, .067, .082), .9)
wine = mat("Arcade lacquer", (.255, .021, .07), .12, .44)
glass = mat("Smoked guard glass", (.06, .24, .28), .16, .26, (.021, .073, .085), .6, .23)
cyan = mat("Cyan guide light", (.03, .63, .85), 0, .28, (.02, .61, .87), 3.4)
amber = mat("Amber guide light", (.95, .39, .06), 0, .33, (.95, .34, .04), 3)
pink = mat("Magenta guide light", (.79, .06, .28), 0, .34, (.82, .015, .23), 2.5)
white = mat("Frosted lamp", (.76, .83, .82), 0, .33, (.74, .88, 1), 3.2)
ink = mat("Wayfinding paint", (.49, .64, .65), 0, .64, (.30, .45, .47), .7)
sky = mat("Viewport standby", (.011, .028, .08), 0, .37, (.013, .027, .082), 1.3)
paint = (shell, panel, ivory, black, slate, deck_inlay, brass, fabric, leaf, wine)
section = coll("Architecture / atrium")
anchors = coll("GLB anchors and collision")
shots = coll("Render-only atmosphere")
runtime = []


def box(name, pos, half, m, bevel=0, angle=0):
    return cube(name, pos, half, m, c=section, bevel=bevel, seg=1, rot=(0, 0, angle))


def column(name, pos, radius, depth, m, sides=10, top=None):
    return cyl(name, pos, radius, depth, m, c=section, verts=sides, r2=top)


def rod(name, start, end, width, m, depth=None):
    direction = Vector(end) - Vector(start)
    part = box(name, (Vector(start) + Vector(end)) * .5, (width, depth or width, direction.length * .5), m)
    part.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    return part


def ring(name, center, radius, width, m, sides=24, phase=0):
    points = [(center[0] + radius * math.cos(a), center[1] + radius * math.sin(a), center[2])
              for a in [phase + i * math.tau / sides for i in range(sides)]]
    for i, point in enumerate(points):
        rod(name, point, points[(i+1) % sides], width, m)


def collision(label, position, half):
    obj = empty("COL_" + label, position, c=anchors, display="CUBE", size=1)
    obj.scale = half
    runtime.append(obj)


def marker(name, position, facing=None, **extras):
    obj = empty(name, position, c=anchors)
    if facing:
        dx, dy = facing[0] - position[0], facing[1] - position[1]
        obj.rotation_euler.z = math.atan2(-dx, dy)
    for key, value in extras.items():
        obj[key] = value
    runtime.append(obj)
    return obj


def station(name, stand, target, eye=None, radius=3.35):
    marker("Station_" + name, stand, target, radius=radius)
    marker("Focus_" + name, eye or (stand[0], stand[1], stand[2] + 2.45))
    marker("FocusLook_" + name, target)


def local(origin, angle, coords):
    x, y, z = coords
    return (origin[0]+x*math.cos(angle)-y*math.sin(angle),
            origin[1]+x*math.sin(angle)+y*math.cos(angle), origin[2]+z)


def label(text, pos, size, m=ink, angle=0):
    font = bpy.data.curves.new(text, "FONT")
    font.body, font.size, font.align_x = text, size, "CENTER"
    font.resolution_u = 2
    obj = bpy.data.objects.new(text, font)
    section.objects.link(obj)
    obj.location, obj.rotation_euler = pos, (math.pi / 2, 0, angle)
    font.materials.append(m)
    return obj


def quad(name, pos, width, height, m, angle=0, live=False, named=True):
    verts = [local(pos, angle, (u * width / 2, 0, v * height / 2))
             for u, v in [(-1,-1), (1,-1), (1,1), (-1,1)]]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], [(0, 1, 2, 3)])
    obj = bpy.data.objects.new(name, mesh)
    section.objects.link(obj)
    mesh.materials.append(m)
    uv = mesh.uv_layers.new()
    # The application's replacement CanvasTextures retain Three.js flipY.
    for item, coord in zip(uv.data, [(0,1), (1,1), (1,0), (0,0)] if live else
                                    [(0,0), (1,0), (1,1), (0,1)]):
        item.uv = coord
    if named:
        runtime.append(obj)
    return obj


def fascia(name, pos, width, height, m, angle=0):
    box(name, pos, (width / 2 + .17, .12, height / 2 + .15), black, .08, angle)
    box(name + " upper reveal", local(pos, angle, (0,-.145,height/2+.07)),
        (width/2 + .12, .031, .028), m, 0, angle)
    box(name + " lower reveal", local(pos, angle, (0,-.145,-height/2-.07)),
        (width/2 + .12, .031, .020), m, 0, angle)


# Main floor centred at the origin. The annex continues south of the atrium.
box("Atrium deck slab", (0, 0, -.26), (20,24,.26), slate)
box("Arrival deck slab", (0,-29,-.26), (20,5,.26), slate)
collision("Bounds", (0,-5,1.85), (19.55,28.67,1.85))
for x in (-19.65, 19.65):
    box("Side pressure shell", (x,-5,8.5), (.35,29,8.5), shell)
for y in (-33.65,23.65):
    box("End pressure shell", (0,y,9), (19.45,.35,9), shell)
box("Approach ceiling", (0,-24.65,9.05), (19.6,9.3,.12), black)
box("Roof plating", (0,3,24.65), (19.8,20.8,.2), black)
for x in (-16,16):
    box("Atrium clerestory cladding", (x,4.8,20.2), (3.5,18.6,4.4), shell)
for y in (-14.35,23.45):
    box("Atrium end wall", (0,y,20.6), (19.4,.32,4.06), shell)
for i in range(-3, 4):
    x = i*5.6
    for y in range(-29, 23, 5):
        box("Sandblasted floor plate", (x,y,.006), (2.77,2.465,.006), slate if (i+y)%4 else deck_inlay)
    for y in (-23.5, -20.0, -16.5, -13.0, -9.5):
        box("Runway stencil mark", (x,y,.016), (.058,.32,.006), ink)
for x in (-3.85,3.85,-16.8,16.8):
    for y in range(-30,21,3):
        box("Flush direction light", (x,y,.014), (.035,1.17,.012), amber if abs(x)<6 else cyan)
for s in (-1,1):
    collision(f"SideWall_{s}", (s*19.05,-5,2.2), (.63,28.65,2.2))
    for y in (-27,-16,-6.5,3,12,21.0):
        x = s*18.8
        box("Recessed wall cassette", (x,y,4.85), (.4,3.55,4.8), panel, .12)
        box("Kick plate", (s*18.34,y,.33), (.12,3.5,.33), shell, .04)
        box("Wall return sleeve", (s*18.36,y,8.5), (.13,3.5,.62), black)
        box("Wall wash", (s*18.19,y,8.02), (.061,3.43,.045), cyan)
        for offset in (-2.6,2.6):
            box("Cassette vent", (s*18.31,y+offset,6.97), (.05,.40,.48), shell)
            for row in range(4):
                box("Vent vane", (s*18.24,y+offset,6.68+row*.18), (.034,.35,.023), black)
    for y in (-16.4,-6,4.7,15.5):
        x = s*16.91
        rod("Load bearing raked spine", (x,y,0), (s*17.4,y,10.4), .64, ivory, .77)
        rod("Upper arch knee", (s*17.4,y,10.4),(s*13,y,21.9),.54, ivory, .70)
        rod("Arch shoulder member", (s*13,y,21.9),(s*8.3,y,24.35),.37, panel, .61)
        rod("Arch recessed photonics strip", (x-s*.69,y,.94),(s*17.4-s*.69,y,10.4),.047,cyan)
        rod("Upper strip", (s*16.73,y,10.4),(s*12.45,y,21.75),.040,cyan)
        box("Column shoe", (x,y,.24), (.89,.93,.24), black,.08)
        collision(f"Pillar_{s}_{y}", (x,y,2.25), (.91,.96,2.25))
    box("Observation mezzanine deck", (s*15.35,4.8,8.72), (3.3,18.65,.26), panel,.08)
    box("Observation edge band", (s*12.04,4.8,8.78), (.16,18.65,.22), black)
    box("Observation linear floor light", (s*11.86,4.8,8.82), (.035,18.65,.025), amber)
    for y in range(-13, 23, 4):
        box("Balustrade smoke glass", (s*12.07,y+1.87,9.48), (.026,1.87,.49), glass)
        box("Balustrade stanchion", (s*12.06,y,9.53), (.052,.056,.54), panel)
    box("Mezzanine rail cap", (s*12.06,4.69,10.07), (.06,18.55,.045), ivory)
    for y in (-20,-25.5,-31):
        box("Arrival transverse light", (s*8.9,y,8.82), (7.5,.07,.035), white)
for i in range(25):
    step_h=(i+1)*8.98/25
    box("Service stair tread", (16.0,-24+i*.41,step_h-.09), (1.13,.225,.09), panel)
    box("Tread nosing", (16.0,-24.22+i*.41,step_h+.004), (1.08,.021,.009), amber)
for x in (14.8,17.2):
    rod("Balcony stair stringer", (x,-24.43,.1),(x,-13.8,8.9), .15, shell)
    rod("Balcony stair handrail", (x,-24.43,1.18),(x,-13.8,10.1), .045, ivory)
    for i in (0, 6, 12, 18, 24):
        h=(i+1)*8.98/25
        rod("Balcony stair stanchion", (x,-24+i*.41,h), (x,-24+i*.41,h+1.05),.035,panel)
collision("ServiceStairs", (16,-18.95,2.3), (1.28,5.35,2.3))

for y in (-10, -2, 6, 14, 21):
    box("Roof spine", (0,y,23.96), (13.7,.23,.34), panel)
    box("Rib light", (0,y,23.60), (10.5,.057,.04), cyan)
for x in (-6.5, 6.5):
    for y in (-5.5, 6, 16.2):
        box("Louvered skylight", (x,y,23.42), (2.7,3.65,.12), shell)
        for k in range(7):
            box("Louver edge", (x,y+(k-3)*.91,23.26), (2.42,.043,.028), white)
# Entrance frames retain the clear walk-through in front of the exit sill.
for x in (-7.1,7.1):
    box("Compression arch foot", (x,-15,3.68), (.53,.82,3.68), panel,.09)
    rod("Shoulder chamfer", (x,-15,7.3), (x*.77,-15,8.64), .42, ivory,.78)
    box("Arrival reveal strip", (x*.926,-15.85,3.54), (.047,.028,3.45),amber)
    collision(f"EntryArch_{x}",(x,-15,2.2),(.58,.86,2.2))
box("Arrival lintel", (0,-15,8.65), (5.68,.81,.28), ivory,.05)
box("Arrival lintel light", (0,-15.84,8.46), (5.4,.058,.045), cyan)
label("W.LI LAB  /  RESEARCH ATRIUM", (0,-15.89,8.55), .36, ink)
label("01   RESEARCH FLOOR", (0,23.16,17.7), 1.35, ink)

section = coll("Arrival / exit, bench and awards")
exit_y = -33.23
box("Recessed exit bulkhead", (0,exit_y,2.45), (2.56,.34,2.45), black,.15)
for s in (-1,1):
    box("Exit split doors", (s*.91,exit_y+.36,2.24), (.895,.075,2.22), panel,.09)
    rod("Exit side of chamfer", (s*2.30,exit_y+.51,.08), (s*2.30,exit_y+.51,3.26),.06,amber)
    rod("Exit chamfer", (s*2.30,exit_y+.51,3.26),(s*1.35,exit_y+.51,4.44),.06,amber)
    box("Door lock fingers", (s*.22,exit_y+.46,2), (.07,.025,.34), amber)
rod("Exit lintel light", (-1.35,exit_y+.51,4.44),(1.35,exit_y+.51,4.44),.06,amber)
label("EXIT / ROOFTOP", (0,exit_y+.48,4.92), .47, ink, math.pi)
marker("Spawn_Entry", (0,-29.8,0),(0,3,0))
marker("Spawn_ExitDoor", (0,-32.67,0),(0,-34,0))
station("exit", (0,-31.2,0), (0,exit_y+.515,2.42), radius=2)

# Reception and the two direct-action desks.
box("Reception console pedestal", (-4.5,-25, .61), (1.93,.57,.61), black,.11)
box("Reception faceted worktop", (-4.5,-25,1.21), (2.15,.74,.16), ivory,.13)
box("Embedded reception glass", (-4.5,-25.05,1.384), (1.25,.50,.022), teal,.02)
box("Reception kick light", (-4.5,-25.59,.34), (1.75,.029,.035), cyan)
label("RECEPTION", (-4.5,-25.755,1.119), .21, ink)
collision("Reception", (-4.5,-25,.71), (2.15,.75,.71))
station("lectern", (-4.5,-27.55,0), (-4.5,-25.3,1.37), radius=2.7)
for s, id_, sign in [(-1,"resume-chest","RESUME LOCKER"),(1,"contact-desk","COMMS TERMINAL")]:
    x,y = s*11.7,-29
    box(sign, (x,y,1.28), (1.43,.62,1.28), shell,.12)
    box(sign+" inset", (x,y-.62,1.42), (1.14,.045,.88), black,.055)
    box(sign+" controls", (x,y-.674,1.63), (.71,.034,.24), teal)
    box(sign+" pilot light", (x,y-.683,1.93), (.93,.024,.025), amber if s<0 else cyan)
    label(sign, (x,y-.683,2.24), .22)
    for i in range(5):
        box("Contact pads", (x+(i-2)*.22,y-.676,1.16), (.068,.024,.04), ink)
    collision(id_, (x,y,1.3),(1.45,.66,1.3))
    station(id_, (x,y-2.15,0),(x,y-.68,1.63),radius=2.45)

# Electronics bench with a physical scope, board assemblies and soldering stand.
bx, by = 11.3,-11.6
box("ESD worktop", (bx,by,1.21), (3.35,1,.13), panel,.09)
for x in (bx-2.87,bx+2.87):
    box("Steel drawer stack", (x,by,.55), (.41,.88,.55), shell,.07)
    for q in range(4):
        box("Drawer pull", (x,by-.903,.23+q*.22), (.19,.03,.022), ink)
box("Perforated electronics backplane", (bx,by+.8,2.44), (3.25,.09,1.2), black,.045)
box("Illuminated task bar", (bx,by+.37,3.29), (3.13,.33,.065), white)
label("ELECTRONICS / ESD", (bx,by+.69,3.48), .33)
for i in range(16):
    for j in range(4):
        box("Pegboard hole", (bx+(i-7.5)*.36,by+.698,2.46+j*.16), (.022,.013,.022), panel)
sx, sy = bx+1.8,by+.22
box("Oscilloscope body", (sx,sy,1.85), (.86,.49,.50), ivory,.065)
box("Oscilloscope bezel", (sx-.16,sy-.50,1.87), (.60,.035,.35), black)
quad("Screen_scope", (sx-.16,sy-.545,1.87),1.14,.64,teal)
points=[(sx-.69+i*.044,sy-.548,1.87+.16*math.sin(i*.52)*(.7+.3*math.cos(i*.23))) for i in range(25)]
for a,b in zip(points,points[1:]):
    rod("Scope waveform",a,b,.012,cyan)
for i in range(3):
    column("Scope dial", (sx+.58,sy-.531,1.61+i*.22), .062,.081,brass,10).rotation_euler.x=math.pi/2
for offset, wide in [(-1.8,.55),(-.65,.46),(.38,.27)]:
    box("PCB" if offset!=-.65 else "Breadboard", (bx+offset,by-.39,1.38), (wide,.29,.035),leaf if offset!=-.65 else ivory)
    for i in range(7):
        for y in (-.50,-.29):
            box("Board pin", (bx+offset+(i-3)*wide*.24,by+y,1.426),(.022,.024,.012),brass)
    box("Controller package", (bx+offset,by-.40,1.444),(wide*.37,.13,.028),black)
rod("Soldering iron stand",(bx-2.58,by+.02,1.38),(bx-2.36,by+.05,2.05),.035,brass)
rod("Soldering iron",(bx-2.76,by-.10,1.78),(bx-2.13,by-.10,2.03),.045,black)
collision("ElectronicsBench",(bx,by,1.66),(3.39,1.03,1.66))
station("bench",(bx,by-3.12,0),(bx+.55,by-.26,1.75),(bx-.5,by-5.2,2.73))

# Awards lounge.
ax,ay = -11.9,-10.75
box("Awards alcove back", (ax,ay,2.05),(3.15,.24,2.05),black,.10)
for k in range(3):
    x=ax+(k-1)*1.89
    box("Plaque recess", (x,ay-.25,2.15),( .84,.22,1.27),shell,.05)
    box("Display shelf", (x,ay-.63,1.22),(.86,.64,.065),ivory,.04)
    box("Brass plaque", (x,ay-.64,2.06),(.61,.057,.69),brass,.04)
    box("Plaque cut centre", (x,ay-.707,2.06),(.52,.019,.57),black,.03)
    label(("PRESIDENT'S","AP SCHOLAR","RAIDER")[k], (x,ay-.735,2.11),.142)
    label(("DISTINCTION","DISTINCTION","NATIONALS")[k], (x,ay-.735,1.91),.125)
    box("Showcase footlight", (x,ay-.83,1.302),(.67,.026,.016),amber)
label("SELECTED AWARDS", (ax,ay-.27,3.7), .38)
collision("AwardsShelf", (ax,ay-.26,2.1),(3.17,1.04,2.1))
for x, y in ((-14.95,-17.3),(-8.53,-16.5)):
    box("Lounge sofa base", (x,y,.25),(1.85,.68,.24),black,.11)
    box("Lounge sofa back", (x,y+.51,.83),(1.83,.25,.47),fabric,.14)
    for k in (-1,0,1):
        box("Modular lounge cushion", (x+k*1.14,y,.54),(.54,.58,.14),fabric,.10)
    for s in (-1,1):
        box("Lounge sofa armrest", (x+s*1.71,y,.76),(.15,.65,.20),shell,.09)
    collision(f"Lounge_{x}", (x,y,.66),(1.9,.8,.66))
box("Low lounge table pedestal", (-12.1,-18.4,.25),(1.04,.38,.25),shell,.08)
box("Low lounge table top", (-12.1,-18.4,.51),(1.22,.49,.09),brass,.08)
collision("LoungeTable",(-12.1,-18.4,.31),(1.23,.50,.31))
for x,y in ((-16,-11),(-7.65,-11.4),(13.7,-29.1),(7.85,-17.3)):
    column("Plant pot", (x,y,.38),.37,.75,shell,8,.56)
    for i in range(9):
        a=i*2.39996
        p=(x+.53*math.cos(a),y+.53*math.sin(a),1.48+rng.random()*.85)
        tip=sphere("Long leaves",p,(.12,.08,.42),leaf,c=section,seg=6,rings=4)
        tip.rotation_euler=(.55,0,a)
        rod("Leaf stem", (x,y,.74),p,.017,leaf)
    collision(f"Planter_{x}", (x,y,1.1),(.60,.60,1.1))
station("awards",(ax,ay-3.1,0),(ax,ay-.75,2.12),(ax+.6,ay-5.65,2.75))

section = coll("Atrium exhibits")
# The display itself stays blank for the live projects canvas.
for x,w,m in [(-13.15,6.7,cyan),(0,15.25,amber),(13.15,6.7,cyan)]:
    pos = (x,23.19,7.65)
    fascia("Mag-lev project display" if x==0 else "City observation port", pos, w,5.68,m)
    id_ = ("viewport_L" if x<0 else "viewport_R") if x else "project-screen"
    quad("Screen_"+id_, (x,23.05,7.65),w,5.68,sky if x else teal,live=True)
    for s in (-1,1):
        box("Display mounting plate",(x+s*w*.35,23.21,4.46),(.14,.13,.28),shell,.04)
    label("PROJECT INDEX" if x==0 else "CITY OBSERVATION", (x,23.018,11.03),.42)
station("project-screen",(0,13,0),(0,23.05,7.65),(0,11.2,4.9),radius=4.1)
# Original wireframe core, suspended rings and photon-emitter table.
hy=5
column("Hologram service base", (0,hy,.24),2.42,.48,black,12)
column("Hologram chamfered plinth", (0,hy,.65),1.66,.52,shell,12,2.22)
column("Hologram counter bevel", (0,hy,1.06),2.28,.32,ivory,12,2.43)
column("Smoked optical glass", (0,hy,1.23),2.18,.04,teal,12)
ring("Table status ring", (0,hy,1.26),2.19,.044,cyan,12)
for k in range(12):
    a=k*math.tau/12
    box("Emitter fin",(2.27*math.cos(a),hy+2.27*math.sin(a),.93),(.052,.134,.21),brass,angle=a)
for z,r,phase in [(1.45,1.86,0),(2.55,1.31,.14),(3.68,2.24,.31),(4.06,2.57,.31),
                   (5.22,1.60,.53),(6.15,.71,.83)]:
    ring("Projected orbital section", (0,hy,z),r,.023,cyan,12,phase)
for i in range(12):
    a=i*math.tau/12
    points=[(1.86*math.cos(a),hy+1.86*math.sin(a),1.45),
            (1.31*math.cos(a+.14),hy+1.31*math.sin(a+.14),2.55),
            (2.24*math.cos(a+.31),hy+2.24*math.sin(a+.31),3.68),
            (1.60*math.cos(a+.53),hy+1.60*math.sin(a+.53),5.22),
            (.71*math.cos(a+.83),hy+.71*math.sin(a+.83),6.15)]
    for p,q in zip(points,points[1:]):
        rod("Projected geodesic",p,q,.018,cyan)
    for j,(x,y,z) in enumerate(points[1:4]):
        sphere("Tracking point",(x,y,z),(.062,)*3,white if (i+j)%3 else amber,c=section,seg=6,rings=3)
for r,z,m in [(3.54,13.0,cyan),(4.26,13.27,amber),(4.62,13.48,ivory)]:
    ring("Suspended atrium instrument", (0,hy,z),r,.038 if m!=ivory else .124,m,24)
for x in (-4.42,4.42):
    rod("Suspension cable",(x,hy,13.55),(x,hy,23.89),.036,panel)
marker("Holo_Center",(0,hy,4.25))
collision("HoloPlinth",(0,hy,.65),(2.44,2.44,.65))
station("skills",(0,1.0,0),(0,hy,3.67),(0,-.65,3.85),radius=3.3)

# Compact sidewall galleries, each oriented towards the player.
section = coll("Gallery / movie, exercise and hiking")
side = (-17.7,0,0)
angle = math.pi / 2


def gallery_box(name, center, offsets, half, m, bevel=0):
    return box(name,local(center,angle,offsets),half,m,bevel,angle)


movie = (side[0],12.2,0)
gym = (side[0],3.22,0)
hike = (side[0],-4.0,0)
for title,center,w,m in [("01 / FILM",movie,4.0,pink),("02 / TRAINING",gym,5.1,amber),
                         ("03 / TRAILS",hike,4.8,cyan)]:
    gallery_box(title,center,(0,.05,2.63),(w/2+.17,.22,2.62),black,.08)
    gallery_box("Gallery trim",center,(0,-.23,4.55),(w/2,.034,.035),m)
    label(title,local(center,angle,(0,-.253,4.72)),.37,ink,angle)
    collision(title.split()[-1] + "Wall", (center[0]-.035,center[1],2.6), (.32,w/2+.19,2.6))

# Original geometric fan art: a distant star, a ship silhouette and an anonymous astronaut.
movie_bg = mat("Poster ink / midnight", (.035,.021,.11),0,.65,(.019,.022,.104),.65)
movie_sun = mat("Poster ink / rust", (.66,.129,.028),0,.62,(.49,.067,.013),.7)
movie_suit = mat("Poster ink / bone", (.68,.60,.48),0,.67,(.40,.28,.18),.5)
gallery_box("Movie print mount", movie,(0,-.264,2.61),(1.34,.038,1.72),pink,.02)
gallery_box("Original geometric movie poster", movie,(0,-.307,2.61),(1.28,.026,1.66),movie_bg)
sun = column("Dimming star",local(movie,angle,(.31,-.339,2.89)),.79,.012,movie_sun,24)
sun.rotation_euler.y=math.pi/2
for i in range(32):
    u,v = rng.uniform(-1.22,1.22),rng.uniform(1.23,3.78)
    if (u-.31)**2+(v-2.89)**2>.79**2:
        gallery_box("Poster star",movie,(u,-.342,v),(.010,.008,.010),ink)
for label_, u,v,hw,hh in [("Anonymous astronaut body",-.53,1.86,.18,.35),("Ancillary pack",-.72,1.91,.11,.26),
                          ("Glove",-.28,1.87,.08,.21),("Boot",-.57,1.46,.15,.09)]:
    gallery_box(label_,movie,(u,-.345,v),(hw,.012,hh),movie_suit)
helmet=column("Anonymous astronaut helmet",local(movie,angle,(-.52,-.36,2.246)),.19,.018,movie_suit,12)
helmet.rotation_euler.y=math.pi/2
gallery_box("Visor",movie,(-.46,-.375,2.263),(.127,.015,.08),movie_bg)
for u,v,hw,hh in [( .83,2.84,.25,.026),(.86,2.88,.12,.047),( .77,2.79,.12,.02)]:
    gallery_box("Distant ship silhouette",movie,(u,-.362,v),(hw,.015,hh),movie_bg)
label("PROJECT HAIL MARY",local(movie,angle,(0,-.357,3.98)),.197,movie_suit,angle)
label("FAN ART / 2026",local(movie,angle,(0,-.354,1.09)),.121,ink,angle)
gpos=local(movie,angle,(1.51,-.65,0))
gallery_box("Popcorn stand",movie,(1.51,-.65,.39),(.31,.35,.39),shell,.035)
column("Popcorn carton", (gpos[0],gpos[1],.976),.12,.34,wine,8,.19)
for i in range(9):
    sphere("Popcorn kernel",(gpos[0]+rng.uniform(-.12,.12),gpos[1]+rng.uniform(-.12,.12),1.17+rng.random()*.06),
           (.048,)*3,movie_suit,c=section,seg=6,rings=3)
collision("PopcornStand",(gpos[0],gpos[1],.61),(.37,.33,.61))
station("hobbies",(-14.1,12.2,0),(-17.3,12.2,2.67),(-12.5,12.1,3.02))

gallery_box("Gym rack stand",gym,(0,-.78,.61),(2.11,.46,.61),shell,.07)
for side_ in (-1,1):
    gallery_box("Gym rack rail",gym,(0,-.82+side_*.31,1.08),(2.09,.063,.078),panel)
for i in range(5):
    u=(i-2)*.81
    p = local(gym,angle,(u,-.8,1.33))
    r = .20+i*.025
    for s in (-1,1):
        pos=(p[0],p[1]+s*.22,p[2])
        c = column("Hex dumbbell cast iron", pos,r,.14,black,6)
        c.rotation_euler.x=math.pi/2
    rod("Dumbbell knurled grip",(p[0],p[1]-.20,p[2]),(p[0],p[1]+.20,p[2]),.045,brass)
gallery_box("Exercise bench legs",gym,(0,-2.5,.32),(1.21,.22,.32),shell,.05)
gallery_box("Exercise bench pad",gym,(0,-2.5,.68),(1.36,.34,.092),fabric,.065)
label("FREE WEIGHTS",local(gym,angle,(0,-.252,2.7)),.42,ink,angle)
collision("GymRack",(-16.92,3.22,.80),(.49,2.14,.80))
collision("GymBench",(-15.2,3.22,.40),(.35,1.37,.40))
station("gym",(-13.75,3.12,0),(-16.92,3.22,1.27),(-12.3,2.75,2.95))

gallery_box("Hiking model plinth",hike,(0,-1.03,.56),(1.78,.76,.56),shell,.07)
gallery_box("Hiking model terrain tray",hike,(0,-1.03,1.17),(1.86,.87,.065),brass,.055)
mountain = [(-1.55,.05,.12),(-1.03,.24,1.08),(-.67,.25,.77),(-.17,.12,1.89),
            (.38,.25,1.31),(.81,.12,.96),(1.45,.04,.16)]
for i in range(len(mountain)-1):
    a,b=(local(hike,angle,(u,v-1.04,1.24+z)) for u,v,z in mountain[i:i+2])
    front=local(hike,angle,((mountain[i][0]+mountain[i+1][0])*.5,-1.76,1.24))
    back=local(hike,angle,((mountain[i][0]+mountain[i+1][0])*.5,-.33,1.24))
    for p,q in ((a,b),(a,front),(front,b),(a,back),(back,b)):
        rod("Relief model contour",p,q,.022,cyan if i%3 else amber)
label("TRAIL RELIEF",local(hike,angle,(0,-.253,3.68)),.36,ink,angle)
collision("HikingPlinth",(-16.67,-4,1.32),(.90,1.90,1.32))
station("hiking",(-13.8,-4.0,0),(-16.51,-4.0,2.19),(-12.1,-3.4,3.2))

section = coll("Gallery / signal wall, arcade and lift")
angle = -math.pi / 2
right = (17.8,0,0)
signal = (right[0],13.4,0)
fascia("Signal Wall", local(signal,angle,(0,0,3.25)),5.8,3.35,cyan,angle)
collision("SignalWall",(17.8,13.4,3.25),(.17,3.08,1.84))
quad("Screen_signal",local(signal,angle,(0,-.16,3.25)),5.75,3.24,teal,angle)
label("SIGNAL WALL",local(signal,angle,(0,-.163,4.34)),.57,ink,angle)
for j in range(4):
    for k in range(4):
        u=(k-1.5)*1.38
        gallery_box("Receiver tile",signal,(u,-.18,3.85-j*.57),(.62,.024,.22),black)
        gallery_box("Receiver status",signal,(u-.39,-.211,3.85-j*.57),(.071,.014,.017),cyan if (j+k)%3 else amber)
        gallery_box("Receiver spectrum",signal,(u+.09,-.209,3.85-j*.57),(.22,.011,.012),ink)
station("sign-wall",(13.9,13.4,0),(17.6,13.4,3.29),(11.9,13.4,3.55))

arc = (16.32,5.4,0)
gallery_box("Tennis arcade side shells",arc,(0,0,1.4),(1.09,.65,1.40),wine,.12)
gallery_box("Tennis arcade recessed CRT",arc,(0,-.67,1.87),(.87,.077,.63),black,.06)
quad("Screen_tennis",local(arc,angle,(0,-.753,1.88)),1.60,1.05,teal,angle)
for y in (-.43,.43):
    gallery_box("Court baseline",arc,(0,-.759,1.88+y),(.70,.008,.014),ink)
for x in (-.70,.70,0):
    gallery_box("Court sideline",arc,(x,-.761,1.88),(.014,.008,.44),ink)
for u,v in ((-.45,.17),(.53,-.14)):
    gallery_box("Arcade paddle",arc,(u,-.77,1.88+v),(.025,.008,.115),cyan)
gallery_box("Arcade ball",arc,(.12,-.77,1.91),(.035,.008,.035),amber)
gallery_box("Arcade marquee",arc,(0,-.66,2.68),(1.02,.065,.19),pink)
label("TENNIS  /  01",local(arc,angle,(0,-.742,2.59)),.243,ink,angle)
gallery_box("Tennis control panel",arc,(0,-.8,1.15),(1.04,.43,.085),panel,.06)
for x in (-.60,.55,.73):
    column("Arcade control",local(arc,angle,(x,-.9,1.275)),.076,.065,amber if x<0 else pink,12)
collision("TennisArcade",(16.04,5.4,1.43),(.94,1.12,1.43))
station("tennis",(12.94,5.4,0),(15.55,5.4,1.92),(11.65,5.2,2.44))

lx,ly=16.35,-3.4
lift=(lx,ly,0)
gallery_box("Elevator housing",lift,(0,0,2.73),(2.56,1.04,2.73),shell,.19)
gallery_box("Elevator entrance recess",lift,(0,-1.07,2.09),(1.99,.16,2.09),black,.12)
for s in (-1,1):
    gallery_box("Elevator sliding leaf",lift,(s*.85,-1.16,2.08),(.821,.14,2.07),panel,.068)
    gallery_box("Elevator guide",lift,(s*1.82,-1.285,2.08),(.061,.036,2.08),amber)
    gallery_box("Elevator grab rail",lift,(s*.12,-1.32,1.98),(.037,.032,.53),amber)
label("LIFT  /  SERVER CORE",local(lift,angle,(0,-1.14,4.74)),.38,ink,angle)
collision("ElevatorHousing",(lx-.18,ly,2.47),(1.24,2.56,2.47))
station("trapdoor",(12.6,ly,0),(15.03,ly,2.08),radius=2.9)
marker("Spawn_Elevator",(12.1,ly,0),(0,0,0))

for npc,points in {
    "aria":[(-1.5,-26.5),(2.7,-22.2),(-1.5,-19.8)],
    "dr-volt":[(9.8,-6.1),(10.1,0.0),(9.2,9.4),(7.2,15.7)],
    "courier-7":[(4.9,-27),(6.0,-19),(4.93,-11),(5.1,2),(6.0,12.5)],
    "pong-bot":[(13.4,7.1),(12.7,5.5),(13.4,3.65)],
    "byte":[(-.95,-27.8)]
}.items():
    for i,(x,y) in enumerate(points,1):
        marker(f"NPC_{npc}_{i}",(x,y,0))
marker("Light_Hologram",(0,5,4.2), color="#50DCFF", intensity=24, distance=10)
marker("Light_Arrival",(0,-23.5,5.0), color="#FFD299", intensity=36, distance=16)
marker("Light_Gallery",(-13.5,6,5.0),color="#73CFFF",intensity=18,distance=11)

section = coll("Basement / server core")
box("Server core floor", (0,7.7,-60.24),(7.5,12.2,.24),slate)
box("Server core ceiling", (0,7.7,-54.77),(7.5,12.2,.21),black)
for x in (-7.33,7.33):
    box("Server core pressure shell", (x,7.7,-57.38),(.17,12.2,2.63),shell)
    collision(f"BasementSide_{x}",(x,7.7,-57.4),(.17,12.2,2.6))
box("Core entry wall", (0,-4.42,-57.45),(7.5,.15,2.55),shell)
collision("BasementSouth", (0,-4.42,-57.45),(7.5,.15,2.55))
box("Core vent corridor sealed", (0,19.75,-57.47),(7.5,.15,2.53),black)
collision("BasementNorth", (0,19.75,-57.47),(7.5,.15,2.53))
for x in (-3.55,3.55):
    box("Raised server aisle edge", (x,7.7,-59.983),(.032,11.8,.015),cyan)
for y in (-2,3.2,9,14.8,18):
    box("Server room light bar", (0,y,-55), (7.15,.06,.034),white)
    area("Server pool",(0,y,-55.1),(0,y,-60),1900,(.31,.51,1),6,1)
for i in range(6):
    s=(-1,1)[i%2]
    x,y=s*5.8,3.2+i//2*5.8
    angle=s*-math.pi/2
    rack=(x,y,-60)
    gallery_box("Server rack chassis",rack,(0,0,1.85),(1.43,1.07,1.85),shell,.09)
    gallery_box("Server rack fascia",rack,(0,-1.09,1.84),(1.26,.06,1.66),black,.055)
    for k in range(11):
        gallery_box("Hot-swappable network tray",rack,(0,-1.159,.48+k*.259),(1.14,.036,.092),panel,.02)
        for q in (-.82,-.52,.75):
            quad("Server status",local(rack,angle,(q,-1.202,.48+k*.259)),.138,.032,
                 amber if (i+k)%4==0 else cyan,angle,named=False)
    label(f"BAY   {i+1:02d}",local(rack,angle,(0,-1.12,3.96)),.355,ink,angle)
    collision(f"ServerRack_{i+1}",(x,y,-58.15),(1.08,1.44,1.85))
    station(f"bay_{i+1}",(s*1.8,y-.45,-60),(s*4.62,y,-58.1), (s*1.8,y-.45,-58.35))
label("SERVER CORE   /   B1", (0,19.57,-55.8),.51)
box("Service tunnel shutter", (0,19.48,-58.18),(1.9,.15,1.82),panel,.12)
for j in range(8):
    box("Tunnel shutter rib",(0,19.30,-59.74+j*.44),(1.83,.04,.038),black)
label("UNDER CONSTRUCTION", (0,19.22,-57.98),.268,amber)
collision("CoreTunnelShutter",(0,19.46,-58.18),(1.92,.18,1.82))
box("Auxiliary elevator bulkhead", (0,-4.19,-58.18),(1.73,.14,1.82),panel,.09)
label("LIFT / ATRIUM", (0,-4.00,-56.04),.298,ink,math.pi)
box("Lift threshold", (0,-4.0,-59.98),(1.62,.13,.015),amber)
marker("Spawn_Basement",(0,-1.8,-60),(0,5,-60))
station("tunnel",(0,17.1,-60),(0,19.22,-58.17),radius=2.6)
station("trapdoor_basement",(0,-2.5,-60),(0,-3.93,-58.1),radius=2.1)

# Broad keys and narrow practicals. Cycles lighting is baked into the runtime meshes.
for x in (-8.1,8.1):
    for y in (-8.8,5.7,17.8):
        area("Cool atrium downlight",(x,y,22.85),(x*.44,y-1,0),16700,(.37,.63,1),5.5,2.8)
for s in (-1,1):
    for y in (-12,-3,5.7,14,21):
        area("Mezzanine gallery wash",(s*12.7,y,8.68),(s*18.2,y,2),1975,(.33,.58,1),4.5,1.9)
    area("Approach amber wash",(s*6,-26,8.4),(s*4,-20,0),8500,(1,.62,.28),6.5,3)
    area("Arrival ceiling bounce",(s*11,-24.4,8.5),(s*15,-21,0),6200,(.45,.63,1),8,3.5)
area("Entrance reveal",(0,-30.4,6.95),(0,-32.9,2.55),6240,(1,.34,.09),5,1.7)
area("Holo table pool",(0,4.5,11.7),(0,5,0),7700,(.16,.58,1),5.5,5.5)
area("Project wall wash",(0,18.8,16.0),(0,22.7,7),10700,(.32,.54,.98),12,2)
area("Awards shelf uplighting",(-11.9,-13.35,3.75),(-11.9,-11.2,2.1),1720,(1,.54,.23),3.9,.45)
area("Electronics task lamps",(11.3,-12.8,3.65),(11.3,-11.6,1.2),950,(.55,.77,1),5.0,.80)
area("Movie frame pool",(-14.5,12.0,5.47),(-17.5,12.2,2.6),755,(1,.24,.49),3,1.2)
area("Gym frame pool",(-14.6,3.22,5.2),(-17.5,3.22,2.1),1200,(1,.67,.34),3.8,1.5)
area("Trail frame pool",(-13.9,-5.1,5.25),(-17.2,-4.0,1.5),1300,(.20,.69,1),3.7,1.5)

# Narrow, render-only shafts use real volume scattering. Their GLB counterparts
# are transparent low-opacity shells, preserving the silhouettes without real-time lights.
section = coll("Architecture / sky beam shells")
beam_mat=mat("Skylight scattering proxy",(.08,.29,.45),0,1,(.053,.19,.31),.76,.028)
volume=bpy.data.materials.new("Skylight haze")
volume.use_nodes=True
tree=volume.node_tree
tree.nodes.clear()
scatter=tree.nodes.new("ShaderNodeVolumeScatter")
scatter.inputs["Color"].default_value=(.40,.68,1,1)
scatter.inputs["Density"].default_value=.026
scatter.inputs["Anisotropy"].default_value=.26
output=tree.nodes.new("ShaderNodeOutputMaterial")
tree.links.new(scatter.outputs["Volume"],output.inputs["Volume"])
for x,y in ((-7.4,-7.4),(4.5,6.2),(8.9,15.8)):
    a,b=Vector((x,y+.8,23.05)),Vector((x-2.7,y-4.2,1.0))
    for m,c in ((beam_mat,section),(volume,shots)):
        obj=cyl("Louver shaft",(a+b)/2,2.44,(a-b).length,m,c=c,verts=10,r2=.39)
        obj.rotation_euler=(a-b).to_track_quat("Z","Y").to_euler()
        obj.hide_render = m == beam_mat
        if m == beam_mat:
            runtime.append(obj)

atrium=camera("01 / Atrium", (1.2,-13.2,4.35), (0,6,9.25), 18)
hobbies=camera("02 / Hobbies",(-8.6,-8.7,3.53),(-17.6,5.9,2.74), 23)
basement=camera("03 / Server core",(0,-3.63,-57.56),(0,14.2,-57.1), 24)
arrival=camera("04 / Arrival",(0.2,-31.35,3.34),(0,-13.2,4.5),20)
scene=bpy.context.scene
scene.view_settings.exposure=-1.45
for light in bpy.data.lights:
    light.energy *= .62
scene.camera=atrium
save("lab")

if "--render-only" in sys.argv:
    render(atrium,"lab_atrium")
    render(hobbies,"lab_hobby_corner")
    render(basement,"lab_basement", size=(1280,720), samples=16)
    render(arrival,"lab_arrival", size=(1280,720), samples=16)
    sys.exit()

# Convert label outlines and batch the export by material. Separating B1 keeps
# the authored basement switchable in worlds that still use a procedural core.
bpy.context.view_layer.layer_collection.children[shots.name].exclude=True
editable=[obj for c in list(bpy.context.scene.collection.children)
          if c.name not in (shots.name,"Cameras","GLB anchors and collision","Studio lighting")
          for obj in c.objects if obj.type in {"MESH","FONT"} and obj not in runtime]
zones={True:[],False:[]}
for obj in editable:
    is_basement=any(c.name.startswith("Basement") for c in obj.users_collection)
    if obj.type=="FONT":
        obj.data.resolution_u=1
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active=obj
        bpy.ops.object.convert(target="MESH")
        obj=bpy.context.object
    zones[is_basement].append(obj)

for below,objects in zones.items():
    family="Basement" if below else "Atrium"
    bpy.context.view_layer.update()
    bake_parts=[obj for obj in objects if obj.data.materials[0] in paint
                and (sorted(obj.dimensions)[1] * max(obj.dimensions) > .69
                     or obj.name.startswith(("Hot-swappable", "Plaque")))]
    # Ignore extra geometry from bevel modifiers on the low-poly export copies.
    for obj in bake_parts:
        obj.modifiers.clear()
    baked=bake(bake_parts, family + "_BakedDiffuse")
    static=[obj for obj in objects if obj not in bake_parts]
    batches=[baked]
    by_material = {}
    for obj in static:
        obj.modifiers.clear()
        for uv in list(obj.data.uv_layers):
            obj.data.uv_layers.remove(uv)
        by_material.setdefault(obj.data.materials[0], []).append(obj)
    for m, parts in by_material.items():
        if m in paint:
            bsdf=m.node_tree.nodes["Principled BSDF"]
            bsdf.inputs["Emission Color"].default_value=bsdf.inputs["Base Color"].default_value
            bsdf.inputs["Emission Strength"].default_value=.18
        batch=merge_live(parts,family+" / "+m.name)
        batches.append(batch)
    if below:
        # Anchor transforms are left on the root. Only basement render meshes
        # sit below this identity group, so hiding it preserves metadata.
        root=empty("Basement")
        runtime.append(root)
        for obj in batches:
            obj.parent=root
    runtime.extend(batches)

export("lab",runtime)

